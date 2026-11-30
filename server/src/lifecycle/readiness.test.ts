import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createReadinessHandler } from './readiness.js';

for (const [label, check, expected] of [
  ['healthy', async () => {}, 200],
  ['failed', async () => { throw new Error('private database password'); }, 503],
  ['hung', () => new Promise(() => {}), 503],
] as const) {
  test(`readiness returns bounded, private ${label} dependency status`, async () => {
    const app = express(); app.get('/ready', createReadinessHandler(check, 25));
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    try {
      const address = server.address() as { port: number };
      const response = await fetch(`http://127.0.0.1:${address.port}/ready`);
      assert.equal(response.status, expected);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await response.json(), { status: expected === 200 ? 'ready' : 'not_ready' });
    } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
  });
}
