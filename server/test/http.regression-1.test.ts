// Regression: ISSUE-001 — a static path with malformed percent-encoding answered 502 and logged a stack trace
// Found by /qa on 2026-11-27
// Report: .gstack/qa-reports/run-20261127T084754Z/qa-report-backend-api-2026-11-27.md
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/http.ts';

test('a malformed static path is a client error (400), and the server keeps serving', async () => {
  const webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'beacon-web-'));
  fs.writeFileSync(path.join(webDir, 'index.html'), '<!doctype html>ok');
  const server = createServer({} as any, webDir).listen(0);
  try {
    const base = `http://localhost:${(server.address() as { port: number }).port}`;
    const bad = await fetch(`${base}/%E0%A4%A`);
    assert.equal(bad.status, 400);
    const good = await fetch(`${base}/`);
    assert.equal(good.status, 200);
    assert.equal(await good.text(), '<!doctype html>ok');
  } finally {
    server.close();
  }
});
