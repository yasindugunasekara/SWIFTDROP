import assert from 'node:assert/strict';
import test from 'node:test';

// Run against a production Next server (npm start -- -p 3101).
const origin = process.env.SWIFTDROP_TEST_ORIGIN || 'http://localhost:3101';
const request = (path, options) => fetch(new URL(path, origin), {
  ...options, signal: AbortSignal.timeout(20000),
});
const post = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('Next serves the login page and backend health on the same origin', async () => {
  const page = await request('/login');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  const health = await request('/api/v1/health');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).service, 'SwiftDrop API');
});

test('public auth config is provided by the embedded backend', async () => {
  const response = await request('/api/v1/auth/config');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const config = await response.json();
  assert.ok(config.url.startsWith('https://'));
  assert.ok(config.anonKey);
  assert.equal(config.anonKey.startsWith('sb_secret_'), false);
});

test('login and signup validation use existing backend handlers', async () => {
  for (const endpoint of ['login', 'register']) {
    const response = await request('/api/v1/auth/' + endpoint, post({}));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'VALIDATION_ERROR');
  }
});

test('Express parses quote JSON through Next and returns persisted LKR pricing', async () => {
  const quote = await request('/api/v1/booking/quote', post({ pickupAddress:'Colombo', dropoffAddress:'Kandy', weightKg:4 }));
  assert.equal(quote.status, 200);
  const body = await quote.json();
  assert.equal(body.success, true);
  assert.equal(body.quote.currency, 'LKR');
  assert.equal(body.quote.chargeableKg, 4);
  assert.ok(body.quote.totalFee >= body.quote.weightFee);
});

test('Express retains private API auth guards through Next', async () => {
  for (const [path, options] of [
    ['/api/v1/auth/me', {}], ['/api/v1/booking/create', post({})],
  ]) {
    const response = await request(path, options);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'Access token required');
  }
});

test('malformed and oversized auth JSON retain the backend limits', async () => {
  const malformed = await request('/api/v1/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
  });
  assert.equal(malformed.status, 400);
  const oversized = await request('/api/v1/auth/login', post({ password: 'x'.repeat(17000) }));
  assert.equal(oversized.status, 413);
});

test('unknown API routes return JSON rather than the frontend HTML page', async () => {
  const response = await request('/api/v1/missing-endpoint');
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, 'API endpoint not found.');
});

test('merchant and courier modules remain mounted behind the same Next API', async () => {
  const merchant = await request('/api/v1/merchant/login', post({}));
  assert.equal(merchant.status, 400);
  for (const path of ['/api/v1/merchant/profile', '/api/v1/courier/jobs']) {
    const response = await request(path);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'Access token required');
  }
});

test('merged admin and dispatch pages render and their private APIs require authentication', async () => {
  for (const path of ['/admin', '/admin/applications', '/admin/profile', '/admin/analytics', '/dispatch', '/config']) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /text\/html/);
  }
  for (const path of ['/admin/users', '/auth/applications', '/dispatch/unassigned', '/dispatch/couriers', '/dispatch/config']) {
    assert.equal((await request('/api/v1' + path)).status, 401, path);
  }
});

test('notification endpoints reject unauthenticated requests', async () => {
  const checks = [
    ['GET', '/api/v1/notifications'],
    ['GET', '/api/v1/notifications/unread-count'],
    ['GET', '/api/v1/notifications/preferences'],
    ['PATCH', '/api/v1/notifications/read-all'],
    ['PATCH', '/api/v1/notifications/11111111-1111-4111-8111-111111111111/read'],
    ['PUT', '/api/v1/notifications/preferences'],
  ];

  for (const [method, path] of checks) {
    const response = await request(path, { method });
    assert.equal(response.status, 401, `${method} ${path} should require a token`);
    assert.equal((await response.json()).error, 'Access token required');
  }
});
