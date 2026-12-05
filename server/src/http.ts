// HTTP routes and static files. No framework; the API surface is small.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { HttpError, type Service } from './service.ts';
import { InputError } from './task.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon',
};
const MAX_BODY = 64 * 1024;

/**
 * Fixed-window counter per client. Returns 0 when the request may go ahead, otherwise the seconds
 * to wait. It keeps one client from filling the database or hammering the ME node through us; it
 * is not a defence against a distributed flood (put the host's own protection in front for that).
 */
export function rateLimiter(limit: number, windowMs = 60_000, clock: () => number = Date.now) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (key: string): number => {
    const t = clock();
    if (hits.size > 20_000) for (const [k, v] of hits) if (v.reset <= t) hits.delete(k);
    const h = hits.get(key);
    if (!h || h.reset <= t) {
      hits.set(key, { n: 1, reset: t + windowMs });
      return 0;
    }
    h.n += 1;
    return h.n > limit ? Math.max(1, Math.ceil((h.reset - t) / 1000)) : 0;
  };
}

export type HttpOptions = { rateLimit: { perMinute: number; writesPerMinute: number }; trustProxy: number };

/**
 * Each trusted proxy appends the address it saw, so with `trustProxy` proxies in front the client is
 * the entry that many places from the end; entries before it can be forged by the client. With
 * fewer entries than trusted proxies the header did not come through them, so it is ignored.
 */
export function clientKey(req: http.IncomingMessage, trustProxy: number): string {
  if (trustProxy > 0) {
    const xff = [req.headers['x-forwarded-for']].flat().join(',').split(',').map((s) => s.trim()).filter(Boolean);
    if (xff.length >= trustProxy) return xff[xff.length - trustProxy];
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new InputError('body too large');
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
    return v;
  } catch {
    throw new InputError('body must be a JSON object');
  }
}

function serveStatic(webDir: string, urlPath: string, res: http.ServerResponse) {
  let rel: string;
  try {
    rel = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath.slice(1));
  } catch {
    // Malformed percent-encoding is the client's mistake, not an upstream failure.
    res.writeHead(400).end('bad request');
    return;
  }
  const file = path.resolve(webDir, rel);
  if (!file.startsWith(path.resolve(webDir) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, {
    'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  fs.createReadStream(file).pipe(res);
}

export function createServer(svc: Service, webDir: string, opts: HttpOptions = { rateLimit: { perMinute: 300, writesPerMinute: 60 }, trustProxy: 0 }) {
  const all = rateLimiter(opts.rateLimit.perMinute);
  const writes = rateLimiter(opts.rateLimit.writesPerMinute);
  return http.createServer(async (req, res) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://local');
    } catch {
      // A request target that is not a URL (`GET //`) is the client's mistake. Thrown from this async
      // handler it would be an unhandled rejection, which ends the process.
      res.writeHead(400).end('bad request');
      return;
    }
    const p = url.pathname;
    const m = req.method ?? 'GET';
    let match: RegExpMatchArray | null;
    try {
      if (!p.startsWith('/api/')) return serveStatic(webDir, p, res);
      const who = clientKey(req, opts.trustProxy);
      const wait = Math.max(all(who), m === 'POST' ? writes(who) : 0);
      if (wait) {
        res.setHeader('retry-after', String(wait));
        return send(res, 429, { error: 'too many requests', retry_after_seconds: wait });
      }
      if (m === 'GET' && p === '/api/info') return send(res, 200, await svc.info());
      if (m === 'GET' && p === '/api/stats') return send(res, 200, await svc.stats());
      if (m === 'GET' && p === '/api/evidence') return send(res, 200, await svc.evidence());
      // Agent and web: request a task -> 402 Payment Required with what to pay and where.
      if (m === 'POST' && p === '/api/orders') {
        const body = await readJson(req);
        return send(res, 402, await svc.createOrder(body, body.source === 'web' ? 'web' : 'api'));
      }
      if (m === 'POST' && (match = p.match(/^\/api\/orders\/([\w-]{8,40})\/confirm$/))) {
        const body = await readJson(req);
        return send(res, 200, await svc.confirmOrder(match[1], body.secret));
      }
      if ((match = p.match(/^\/api\/tasks\/(\d{1,12})(\/[a-z-]+)?$/))) {
        const id = Number(match[1]);
        const sub = match[2] ?? '';
        const token = url.searchParams.get('token') ?? req.headers['x-task-token'];
        if (m === 'GET' && sub === '') return send(res, 200, await svc.publicTask(id));
        if (m === 'POST' && sub === '/eligibility') return send(res, 200, await svc.eligibility(id, String((await readJson(req)).address ?? '')));
        if (m === 'POST' && sub === '/submit') {
          const r = await svc.submit(id, await readJson(req));
          return send(res, r.retry ? 422 : 200, r);
        }
        if (m === 'POST' && sub === '/claimed') return send(res, 200, await svc.confirmClaim(id));
        if (m === 'GET' && sub === '/results') return send(res, 200, await svc.results(id, token, url.searchParams.get('exclude_low') === '1'));
        if (m === 'GET' && sub === '/close-msg') return send(res, 200, svc.closeMsg(id, token));
        if (m === 'POST' && sub === '/summary') {
          const lang = url.searchParams.get('lang') === 'zh' ? 'zh' : 'en';
          return send(res, 200, await svc.summary(id, token, url.searchParams.get('exclude_low') === '1', lang));
        }
      }
      send(res, 404, { error: 'not found' });
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, e.body);
      if (e instanceof InputError) return send(res, 400, { error: e.message });
      console.error(e);
      send(res, 502, { error: 'upstream or internal error', detail: String((e as Error).message).slice(0, 200) });
    }
  });
}
