// Regression: a request target that is not a valid URL (for example `GET //`) threw before the
// handler's try block. The handler is async, so that became an unhandled rejection, which ends the
// Node process: one request from any scanner took the whole backend down.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/http.ts';

/** Sends one raw request, because fetch() normalises or refuses some of these targets itself. */
function raw(port: number, target: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1', () => sock.write(`GET ${target} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`));
    let data = '';
    sock.setTimeout(2000, () => { sock.destroy(); reject(new Error(`no reply to GET ${target}`)); });
    sock.on('data', (c) => (data += c));
    sock.on('end', () => resolve(data));
    sock.on('error', reject);
  });
}

test('a request target that is not a URL is a client error (400), and the server keeps serving', async () => {
  const webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'beacon-web-'));
  fs.writeFileSync(path.join(webDir, 'index.html'), '<!doctype html>ok');
  const server = createServer({} as any, webDir).listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  try {
    const port = (server.address() as { port: number }).port;
    for (const target of ['//', '//?a=1', 'http://[']) {
      assert.match(await raw(port, target), /^HTTP\/1\.1 400 /, target);
    }
    const good = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(good.status, 200);
    assert.equal(await good.text(), '<!doctype html>ok');
  } finally {
    server.close();
  }
});
