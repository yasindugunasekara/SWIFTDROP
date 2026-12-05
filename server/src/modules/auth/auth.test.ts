import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';
import { createAuthRouter } from './auth.routes.js';
import { AuthServiceError, type AuthGateway, type AuthProfile } from './auth.service.js';
import { requireRoles } from '../../middleware/rbac.js';
import { createAuthenticationMiddleware } from '../../middleware/auth.js';
import { errorHandler } from '../../middleware/error-handler.js';
import { config } from '../../config/env.js';

const profile: AuthProfile = { id: '11111111-1111-4111-8111-111111111111', authUserId: '22222222-2222-4222-8222-222222222222',
  email: 'customer@example.com', fullName: 'Customer', phone: null, role: 'CUSTOMER' };
const input = { fullName: '  Customer Name  ', email: ' Customer@Example.com ', password: 'Customer password 123', confirmPassword: 'Customer password 123', role: 'CUSTOMER' };
const session = { user: profile, accessToken: 'supabase-access', refreshToken: 'supabase-refresh', expiresAt: 9999999999 };
const gateway: AuthGateway = {
  async register() { return { requiresEmailConfirmation: true }; },
  async login(email, password) {
    if (email !== profile.email || password !== input.password) throw new AuthServiceError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    return session;
  },
  async refresh(token) {
    if (token !== 'supabase-refresh') throw new AuthServiceError(401, 'SESSION_EXPIRED', 'Session expired.');
    return session;
  },
  async authenticate(token) {
    if (token !== 'supabase-access') throw new AuthServiceError(401, 'INVALID_TOKEN', 'Invalid or expired session.');
    return profile;
  },
  async logout() {}, async google() { return session; }, async updateProfile() { return profile; }, async requestPasswordReset() {},
};
const servers: Server[] = [];
let database: PGlite;

before(async () => {
  database = new PGlite();
  await database.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id UUID PRIMARY KEY,email TEXT,raw_user_meta_data JSONB DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE SQL STABLE AS
      'SELECT nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
    CREATE FUNCTION auth.jwt() RETURNS JSONB LANGUAGE SQL STABLE AS
      'SELECT coalesce(nullif(current_setting(''request.jwt.claims'',true),''''),''{}'')::jsonb';
    CREATE TABLE auth.sessions(id UUID PRIMARY KEY,user_id UUID REFERENCES auth.users(id),not_after TIMESTAMPTZ,created_at TIMESTAMPTZ DEFAULT now());
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TYPE public.user_role AS ENUM ('CUSTOMER','COURIER','MERCHANT','DISPATCHER','ADMIN');
    CREATE TABLE public.users(id UUID PRIMARY KEY,email VARCHAR(255) UNIQUE NOT NULL,password_hash VARCHAR(255) NOT NULL,
      full_name VARCHAR(150) NOT NULL,phone VARCHAR(30),role user_role NOT NULL DEFAULT 'CUSTOMER',
      is_active BOOLEAN DEFAULT true,created_at TIMESTAMPTZ DEFAULT now(),updated_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE public.merchants(id UUID PRIMARY KEY,user_id UUID REFERENCES public.users(id),approval_status TEXT,company_name TEXT,registration_number TEXT);
    INSERT INTO public.users(id,email,password_hash,full_name,role)
      VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','legacy@example.com','legacy-hash','Legacy Courier','COURIER');`);
  const migration = await readFile(new URL('../../database/migrations/20261113164606_use_supabase_auth.sql', import.meta.url), 'utf8');
  await database.exec(migration);
  // Reapply each migration in runner order, including the later session grants.
  await database.exec(migration);
  const sessionMigration = await readFile(new URL('../../database/migrations/20261113174333_enforce_active_auth_sessions.sql', import.meta.url), 'utf8');
  await database.exec(sessionMigration);
  await database.exec(sessionMigration);
  const approvalMigration = await readFile(new URL('../../database/migrations/20261119095136_account_application_approvals.sql', import.meta.url), 'utf8');
  await database.exec(approvalMigration);
  await database.exec(approvalMigration);
  await database.exec(await readFile(new URL('../../database/migrations/20261122080440_absolute_session_lifetime.sql', import.meta.url), 'utf8'));
  await database.exec(await readFile(new URL('../../database/migrations/20261205120000_admin_only_application_review.sql', import.meta.url), 'utf8'));
});
after(async () => {
  await Promise.all(servers.map(server => new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve()); server.closeAllConnections();
  })));
  await database.close();
});

async function app(overrides: Partial<AuthGateway> = {}) {
  const provider = { ...gateway, ...overrides };
  const api = express(); api.use(express.json({ limit: '16kb' }));
  api.use('/api/v1/auth', createAuthRouter(provider));
  api.get('/staff', createAuthenticationMiddleware(provider), requireRoles(['DISPATCHER', 'ADMIN']), (_req, res) => res.json({ ok: true }));
  api.use(errorHandler);
  const server = api.listen(0, '127.0.0.1'); servers.push(server); await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return async (path: string, body?: unknown, token?: string, raw = false, method?: string) => {
    const response = await fetch(url + path, { method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: raw ? String(body) : JSON.stringify(body) }) });
    return { status: response.status, body: await response.json(), headers: response.headers };
  };
}

test('signup validates and forwards normalized credentials to Supabase, without returning credentials or fake sessions', async () => {
  let called = false;
  const request = await app({ async register(value) { called = true; assert.equal(value.fullName, 'Customer Name'); assert.equal(value.email, profile.email); return { requiresEmailConfirmation: true }; } });
  const result = await request('/api/v1/auth/register', input);
  assert.equal(result.status, 202); assert.equal(called, true);
  assert.equal(result.body.requiresEmailConfirmation, true);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal('password' in result.body, false); assert.equal('accessToken' in result.body, false);
});
test('handles projects without email confirmation', async () => {
  const request = await app({ async register() { return { requiresEmailConfirmation: false }; } });
  assert.equal((await request('/api/v1/auth/register', input)).status, 201);
});
test('invalid input and privileged roles are rejected before calling Supabase', async () => {
  let calls = 0;
  const request = await app({ async register() { calls++; return { requiresEmailConfirmation: true }; } });
  for (const change of [{ fullName: '' }, { email: 'invalid' }, { password: 'short' },
    { confirmPassword: 'different' }, { password: '🙂'.repeat(20), confirmPassword: '🙂'.repeat(20) },
    { role: 'ADMIN' }, { role: 'COURIER' }, { password_hash: 'injected' }, { fullName: 'bad\u0000name' }]) {
    assert.equal((await request('/api/v1/auth/register', { ...input, ...change })).status, 400);
  }
  assert.equal(calls, 0);
});
test('login succeeds only for valid credentials; selected role cannot be submitted', async () => {
  const request = await app();
  assert.equal((await request('/api/v1/auth/login', { email: profile.email, password: input.password })).status, 200);
  assert.equal((await request('/api/v1/auth/login', { email: profile.email, password: 'wrong' })).status, 401);
  assert.equal((await request('/api/v1/auth/login', { email: profile.email, password: input.password, role: 'ADMIN' })).status, 400);
});
test('token verification, current profile, refresh and role checks are enforced', async () => {
  const request = await app();
  assert.equal((await request('/api/v1/auth/me')).status, 401);
  assert.equal((await request('/api/v1/auth/me', undefined, 'expired')).status, 401);
  const me = await request('/api/v1/auth/me', undefined, 'supabase-access');
  assert.equal(me.status, 200); assert.equal(me.body.user.role, 'CUSTOMER');
  assert.equal((await request('/staff', undefined, 'supabase-access')).status, 403);
  assert.equal((await request('/api/v1/auth/refresh', { refreshToken: 'supabase-refresh' })).status, 200);
  assert.equal((await request('/api/v1/auth/refresh', { refreshToken: 'expired' })).status, 401);
});
test('logout calls Supabase with a verified access token', async () => {
  let loggedOut = false;
  const request = await app({ async logout(token) { assert.equal(token, 'supabase-access'); loggedOut = true; } });
  assert.equal((await request('/api/v1/auth/logout', {}, 'supabase-access')).status, 200);
  assert.equal(loggedOut, true);
});
test('provider errors never leak submitted passwords or internal error details', async () => {
  const request = await app({ async register() { throw new Error('private database details'); } });
  const result = await request('/api/v1/auth/register', input);
  assert.equal(result.status, 503); assert.equal(JSON.stringify(result.body).includes('private'), false);
  assert.equal(JSON.stringify(result.body).includes(input.password), false);
});
test('malformed bodies, large bodies, and signup abuse are handled', async () => {
  const request = await app();
  assert.equal((await request('/api/v1/auth/register', '{broken', undefined, true)).status, 400);
  assert.equal((await request('/api/v1/auth/register', { value: 'x'.repeat(17000) })).status, 413);
  for (let index = 0; index < 10; index++) assert.equal((await request('/api/v1/auth/register', {})).status, 400);
  assert.equal((await request('/api/v1/auth/register', {})).status, 429);
});

const firstId = '33333333-3333-4333-8333-333333333333';
const secondId = '44444444-4444-4444-8444-444444444444';
test('Auth migration creates customer profiles, ignores user-editable roles, and does not copy passwords', async () => {
  await database.query(`INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1::uuid,$2,$3::jsonb)`,
    [firstId, 'first@example.com', JSON.stringify({ full_name: 'First Customer', role: 'ADMIN' })]);
  await database.query(`INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1::uuid,$2,$3::jsonb)`,
    [secondId, 'second@example.com', JSON.stringify({ full_name: 'Second Customer' })]);
  const { rows: [saved] } = await database.query<{ id: string; auth_user_id: string; password_hash: string | null; role: string }>(
    'SELECT id,auth_user_id,password_hash,role FROM public.users WHERE id=$1::uuid', [firstId]);
  assert.equal(saved.id, firstId); assert.equal(saved.auth_user_id, firstId);
  assert.equal(saved.role, 'CUSTOMER'); assert.equal(saved.password_hash, null);
});
test('legacy profile IDs and roles remain intact; matching emails cannot claim a legacy courier', async () => {
  await assert.rejects(database.query('INSERT INTO auth.users(id,email) VALUES ($1::uuid,$2)',
    ['55555555-5555-4555-8555-555555555555', 'LEGACY@example.com']));
  const { rows: [legacy] } = await database.query<{ role: string; auth_user_id: string | null }>("SELECT role,auth_user_id FROM public.users WHERE email='legacy@example.com'");
  assert.equal(legacy.role, 'COURIER'); assert.equal(legacy.auth_user_id, null);
});
test('RLS allows only own profile reads and safe updates; role escalation and password reads fail', async () => {
  await database.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [firstId]);
  await database.exec('SET ROLE authenticated');
  try {
    const { rows } = await database.query<{ id: string }>('SELECT id FROM public.users');
    assert.deepEqual(rows.map(row => row.id), [firstId]);
    await database.query('UPDATE public.users SET full_name=$1 WHERE id=$2::uuid', ['Updated Customer', firstId]);
    await assert.rejects(database.query("UPDATE public.users SET role='ADMIN' WHERE id=$1::uuid", [firstId]));
    await assert.rejects(database.query('SELECT password_hash FROM public.users'));
    await assert.rejects(database.query('UPDATE public.users SET auth_user_id=$1::uuid WHERE id=$2::uuid', [secondId, firstId]));
  } finally { await database.exec('RESET ROLE'); }
});

test('session check rejects missing, expired, revoked and another user session without exposing session records', async () => {
  const own = '66666666-6666-4666-8666-666666666666';
  const other = '77777777-7777-4777-8777-777777777777';
  await database.query('INSERT INTO auth.sessions(id,user_id) VALUES ($1::uuid,$2::uuid),($3::uuid,$4::uuid)', [own, firstId, other, secondId]);
  await database.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [firstId]);
  const check = async (id: string | null) => {
    await database.query("SELECT set_config('request.jwt.claims',$1,false)", [JSON.stringify(id ? { session_id: id } : {})]);
    await database.exec('SET ROLE authenticated');
    try {
      await assert.rejects(database.query('SELECT * FROM auth.sessions'));
      const { rows: [value] } = await database.query<{ active: boolean }>('SELECT public.is_current_session_active() AS active');
      return value.active;
    } finally { await database.exec('RESET ROLE'); }
  };
  assert.equal(await check(own), true);
  assert.equal(await check(other), false);
  assert.equal(await check(null), false);
  await database.query("UPDATE auth.sessions SET created_at=now()-interval '61 minutes' WHERE id=$1", [own]);
  assert.equal(await check(own), false, 'refresh cannot extend the absolute lifetime');
  await database.query('UPDATE auth.sessions SET created_at=now() WHERE id=$1', [own]);
  assert.equal(await check(own), true);
  await database.query("UPDATE auth.sessions SET not_after=now()-interval '1 minute' WHERE id=$1::uuid", [own]);
  assert.equal(await check(own), false);
  await database.query('DELETE FROM auth.sessions WHERE id=$1::uuid', [own]);
  assert.equal(await check(own), false);
  await database.exec('SET ROLE anon');
  try { await assert.rejects(database.query('SELECT public.is_current_session_active()')); }
  finally { await database.exec('RESET ROLE'); }
});


test('courier and business signup requests preserve details without granting an operational role', async () => {
  for (const application of [
    { role: 'COURIER', phone: '0771234567', address: 'Colombo', vehicleType: 'Motorcycle', vehicleNumber: 'ABC-1234' },
    { role: 'MERCHANT', phone: '0771234567', address: 'Colombo business address', companyName: 'Test Business', registrationNumber: 'BR-1234' },
  ]) {
    let saved: Parameters<AuthGateway['register']>[0] | undefined;
    const request = await app({ async register(value) { saved = value; return { requiresEmailConfirmation: false }; } });
    const { role: ignored, ...credentials } = input;
    const result = await request('/api/v1/auth/register-application', { ...credentials, application });
    assert.equal(result.status, 202);
    assert.equal(result.body.requiresApproval, true);
    assert.equal(result.body.requiresEmailConfirmation, false);
    assert.match(result.body.message, /within 3 working days/);
    assert.match(result.body.message, /sign in once an administrator approves/);
    assert.equal(saved?.application?.requestedRole, application.role);
    assert.equal(saved?.application?.phone, application.phone);
    assert.equal(result.body.accessToken, undefined);
    assert.equal((saved as unknown as Record<string, unknown>).role, undefined);
  }
});

test('applications reject missing role details and privileged role requests before signup', async () => {
  let called = false;
  const request = await app({ async register() { called = true; return { requiresEmailConfirmation: true }; } });
  const { role: ignored, ...credentials } = input;
  for (const application of [
    { role: 'ADMIN' }, { role: 'COURIER', phone: '0771234567', address: 'Colombo', vehicleType: 'Motorcycle' },
    { role: 'MERCHANT', phone: '0771234567', address: 'Colombo' },
  ]) assert.equal((await request('/api/v1/auth/register-application', { ...credentials, application })).status, 400);
  assert.equal(called, false);
});

test('password reset normalizes email, returns a generic response, and rejects redirect injection', async () => {
  let email = '';
  const request = await app({ async requestPasswordReset(value) { email = value; } });
  const result = await request('/api/v1/auth/forgot-password', { email: ' Customer@Example.com ' });
  assert.equal(result.status, 200); assert.equal(email, 'customer@example.com');
  assert.match(result.body.message, /If an account exists/);
  assert.equal((await request('/api/v1/auth/forgot-password', { email: 'bad' })).status, 400);
  assert.equal((await request('/api/v1/auth/forgot-password', { email: profile.email, redirectTo: 'https://evil.test' })).status, 400);
});

test('signup alias follows the same validation and customer-only rules', async () => {
  const request = await app();
  assert.equal((await request('/api/v1/auth/signup', input)).status, 202);
  assert.equal((await request('/api/v1/auth/signup', { ...input, role: 'ADMIN' })).status, 400);
});

test('demo login is explicitly gated and authenticates the actual provisioned role', async () => {
  const enabled = config.authDemoEnabled;
  try {
    config.authDemoEnabled = false;
    const disabled = await app();
    assert.deepEqual((await disabled('/api/v1/auth/demo')).body.roles, []);
    assert.equal((await disabled('/api/v1/auth/demo', { role: 'CUSTOMER' })).status, 404);
    config.authDemoEnabled = true;
    let submitted = '';
    const request = await app({ async login(email) { submitted = email; return session; } });
    assert.equal((await request('/api/v1/auth/demo', { role: 'CUSTOMER' })).status, 200);
    assert.equal(submitted, 'customer@swiftdrop.com');
    assert.equal((await request('/api/v1/auth/demo', { role: 'ADMIN' })).status, 400);
    assert.equal((await request('/api/v1/auth/demo', { role: 'COURIER' })).status, 403);
  } finally { config.authDemoEnabled = enabled; }
});

test('application review APIs reject missing tokens and non-staff roles before data access', async () => {
  const request = await app();
  assert.equal((await request('/api/v1/auth/applications')).status, 401);
  assert.equal((await request('/api/v1/auth/applications', undefined, 'supabase-access')).status, 403);
  const dispatcher = await app({ async authenticate() { return { ...profile, role: 'DISPATCHER' }; } });
  assert.equal((await dispatcher('/api/v1/auth/applications', undefined, 'verified-token')).status, 403, 'dispatchers cannot list applications');
  const review = await dispatcher('/api/v1/auth/applications/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    { decision: 'APPROVED', note: 'Dispatcher review' }, 'verified-token', false, 'PATCH');
  assert.equal(review.status, 403, 'dispatchers cannot review applications');
});

test('all five verified roles respect the staff API boundary', async () => {
  for (const role of ['CUSTOMER', 'COURIER', 'MERCHANT', 'DISPATCHER', 'ADMIN'] as const) {
    const request = await app({ async authenticate() { return { ...profile, role, merchantId: role === 'MERCHANT' ? 'merchant-id' : undefined, approvalStatus: 'APPROVED' }; } });
    assert.equal((await request('/staff', undefined, 'verified-token')).status, ['DISPATCHER','ADMIN'].includes(role) ? 200 : 403, role);
  }
});

const courierApplicant = '88888888-8888-4888-8888-888888888888';
const merchantApplicant = '99999999-9999-4999-8999-999999999999';
const staffId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const courierSession = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const staffSession = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
async function asActor<T>(id: string, sessionId: string, work: () => Promise<T>): Promise<T> {
  await database.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [id, JSON.stringify({ session_id: sessionId })]);
  await database.exec('SET ROLE authenticated');
  try { return await work(); } finally { await database.exec('RESET ROLE'); }
}
test('application snapshots ignore editable metadata changes and never auto-grant roles', async () => {
  const applications = [
    [courierApplicant, { requestedRole: 'COURIER', phone: '0771234567', address: 'Colombo', vehicleType: 'Bicycle' }],
    [merchantApplicant, { requestedRole: 'MERCHANT', phone: '0771234567', address: 'Colombo', companyName: 'Test Store', registrationNumber: 'BR-123' }],
  ] as const;
  for (const [id, application] of applications) await database.query('INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3::jsonb)',
    [id, `${id}@example.test`, JSON.stringify({ full_name: 'Applicant', registration_application: { ...application, status: 'APPROVED' } })]);
  await database.query('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [staffId, 'staff@example.test']);
  await database.query("UPDATE public.users SET role='ADMIN' WHERE auth_user_id=$1", [staffId]);
  await database.query('INSERT INTO auth.sessions(id,user_id) VALUES ($1,$2),($3,$4)', [courierSession,courierApplicant,staffSession,staffId]);
  await database.query("UPDATE auth.users SET raw_user_meta_data='{}' WHERE id=$1", [courierApplicant]);
  const { rows: [snapshot] } = await database.query<{ status: string; requested_role: string; role: string }>(
    'SELECT a.status,a.requested_role,u.role FROM public.account_applications a JOIN public.users u ON a.auth_user_id=u.auth_user_id WHERE a.auth_user_id=$1', [courierApplicant]);
  assert.equal(snapshot.status, 'PENDING'); assert.equal(snapshot.requested_role, 'COURIER'); assert.equal(snapshot.role, 'CUSTOMER');
});
test('applicant RLS hides other applications and blocks direct status changes and self-approval', async () => {
  await asActor(courierApplicant, courierSession, async () => {
    const { rows } = await database.query<{ id: string; auth_user_id: string }>('SELECT id,auth_user_id FROM public.account_applications');
    assert.equal(rows.length, 1); assert.equal(rows[0].auth_user_id, courierApplicant);
    await assert.rejects(database.query("UPDATE public.account_applications SET status='APPROVED'"));
    await assert.rejects(database.query("SELECT public.review_account_application($1,'APPROVED','self approval')", [rows[0].id]));
  });
});
test('dispatchers can neither read nor review courier and business applications', async () => {
  const dispatcherId = 'abababab-abab-4bab-8bab-abababababab';
  const dispatcherSession = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd';
  await database.query('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [dispatcherId, 'dispatcher@example.test']);
  await database.query("UPDATE public.users SET role='DISPATCHER' WHERE auth_user_id=$1", [dispatcherId]);
  await database.query('INSERT INTO auth.sessions(id,user_id) VALUES ($1,$2)', [dispatcherSession, dispatcherId]);
  const { rows: [pending] } = await database.query<{ id: string }>("SELECT id FROM public.account_applications WHERE status='PENDING' LIMIT 1");
  await asActor(dispatcherId, dispatcherSession, async () => {
    const { rows } = await database.query('SELECT id FROM public.account_applications');
    assert.equal(rows.length, 0, 'RLS hides applications from dispatchers');
    await assert.rejects(database.query("SELECT public.review_account_application($1,'APPROVED','Dispatcher approval')", [pending.id]),
      /Administrator access required/);
  });
  const { rows: [still] } = await database.query<{ status: string }>('SELECT status FROM public.account_applications WHERE id=$1', [pending.id]);
  assert.equal(still.status, 'PENDING');
});
test('admin approval atomically grants courier/merchant roles, creates the merchant and records the reviewer', async () => {
  await asActor(staffId, staffSession, async () => {
    const { rows } = await database.query<{ id: string }>("SELECT id FROM public.account_applications WHERE status='PENDING'");
    assert.equal(rows.length, 2);
    for (const row of rows) {
      await database.query("SELECT public.review_account_application($1,'APPROVED','Documents verified')", [row.id]);
      await assert.rejects(database.query("SELECT public.review_account_application($1,'REJECTED','second decision')", [row.id]));
    }
  });
  const { rows } = await database.query<{ role: string }>('SELECT role FROM public.users WHERE auth_user_id IN ($1,$2) ORDER BY role::text', [courierApplicant,merchantApplicant]);
  assert.deepEqual(rows.map(row => row.role), ['COURIER','MERCHANT']);
  const { rows: merchants } = await database.query<{ approval_status: string }>('SELECT approval_status FROM public.merchants WHERE user_id=$1', [merchantApplicant]);
  assert.equal(merchants.length, 1); assert.equal(merchants[0].approval_status, 'APPROVED');
  const { rows: audit } = await database.query<{ reviewed_by: string; review_note: string }>('SELECT reviewed_by,review_note FROM public.account_applications');
  assert.ok(audit.every(row => row.reviewed_by === staffId && row.review_note === 'Documents verified'));
});
test('rejection preserves customer role and revoked staff sessions cannot approve', async () => {
  const rejectedId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  await database.query('INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3::jsonb)', [rejectedId,'rejected@example.test',JSON.stringify({ registration_application: { requestedRole: 'COURIER',phone: '0771234567',address: 'Colombo',vehicleType: 'Bicycle' } })]);
  const { rows: [application] } = await database.query<{ id: string }>('SELECT id FROM public.account_applications WHERE auth_user_id=$1', [rejectedId]);
  await asActor(staffId, staffSession, async () => { await database.query("SELECT public.review_account_application($1,'REJECTED','Missing documents')", [application.id]); });
  const { rows: [profile] } = await database.query<{ role: string }>('SELECT role FROM public.users WHERE auth_user_id=$1', [rejectedId]);
  assert.equal(profile.role, 'CUSTOMER');
  await database.query('DELETE FROM auth.sessions WHERE id=$1', [staffSession]);
  await asActor(staffId, staffSession, async () => { await assert.rejects(database.query("SELECT public.review_account_application($1,'APPROVED','Invalid session')", [application.id])); });
});

test('admin directory denies other roles and revoked sessions, bounds results and never exposes credentials', async () => {
  await database.exec(await readFile(new URL('../../database/migrations/20261122020616_admin_user_directory.sql', import.meta.url), 'utf8'));
  await database.query('INSERT INTO auth.sessions(id,user_id) VALUES ($1,$2)', [staffSession,staffId]);
  // The reviewer is an admin since applications became admin-only; check a non-admin first.
  await database.query("UPDATE public.users SET role='DISPATCHER' WHERE auth_user_id=$1",[staffId]);
  await asActor(staffId,staffSession,async () => {
    await assert.rejects(database.query('SELECT public.admin_user_directory()'));
  });
  await database.query("UPDATE public.users SET role='ADMIN' WHERE auth_user_id=$1",[staffId]);
  await asActor(staffId,staffSession,async () => {
    const {rows:[row]} = await database.query<{data:{users:Record<string,unknown>[];total:number}}>("SELECT public.admin_user_directory(1,'ADMIN') AS data");
    assert.equal(row.data.total,1);
    assert.equal(row.data.users[0].role,'ADMIN');
    assert.ok(!('password_hash' in row.data.users[0]));
    const {rows:[empty]} = await database.query<{data:{users:unknown[];total:number}}>("SELECT public.admin_user_directory(9999,'ADMIN') AS data");
    assert.equal(empty.data.total,1); assert.equal(empty.data.users.length,0);
    await assert.rejects(database.query('SELECT public.admin_user_directory(0)'));
    await assert.rejects(database.query("SELECT public.admin_user_directory(1,'SUPERADMIN')"));
  });
  await database.query('DELETE FROM auth.sessions WHERE id=$1',[staffSession]);
  await asActor(staffId,staffSession,async () => { await assert.rejects(database.query('SELECT public.admin_user_directory()')); });
});

test('admin delete removes a non-admin person with their parcels and records, and refuses admins and non-admins', async () => {
  await database.exec(`
    CREATE TABLE public.parcels(id UUID PRIMARY KEY,customer_id UUID REFERENCES public.users(id),merchant_id UUID REFERENCES public.merchants(id));
    CREATE TABLE public.parcel_status_history(id SERIAL PRIMARY KEY,parcel_id UUID REFERENCES public.parcels(id) ON DELETE CASCADE,courier_id UUID REFERENCES public.users(id));
    CREATE TABLE public.courier_assignments(id SERIAL PRIMARY KEY,parcel_id UUID REFERENCES public.parcels(id) ON DELETE CASCADE,courier_id UUID NOT NULL REFERENCES public.users(id),dispatcher_id UUID REFERENCES public.users(id));
    CREATE TABLE public.courier_delivery_proofs(id SERIAL PRIMARY KEY,parcel_id UUID REFERENCES public.parcels(id) ON DELETE CASCADE,courier_id UUID NOT NULL REFERENCES public.users(id));
    CREATE TABLE public.parcel_exceptions(id SERIAL PRIMARY KEY,parcel_id UUID REFERENCES public.parcels(id) ON DELETE CASCADE,raised_by_id UUID REFERENCES public.users(id),resolved_by_id UUID REFERENCES public.users(id));
    CREATE TABLE public.notifications(id SERIAL PRIMARY KEY,user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,parcel_id UUID REFERENCES public.parcels(id));
    CREATE TABLE public.webhook_delivery_attempts(id SERIAL PRIMARY KEY,parcel_id UUID REFERENCES public.parcels(id));
    CREATE TABLE public.parcel_event_outbox(id SERIAL PRIMARY KEY,parcel_id UUID REFERENCES public.parcels(id));
    CREATE TABLE public.support_audit_logs(id SERIAL PRIMARY KEY,changed_by_id UUID NOT NULL REFERENCES public.users(id));
    CREATE TABLE public.mock_sms_messages(id SERIAL PRIMARY KEY,user_id UUID NOT NULL REFERENCES public.users(id));`);
  await database.exec(await readFile(new URL('../../database/migrations/20261205140000_admin_delete_user.sql', import.meta.url), 'utf8'));
  await database.query('INSERT INTO auth.sessions(id,user_id) VALUES ($1,$2)', [staffSession, staffId]);
  const profileId = async (authId: string) => (await database.query<{ id: string }>('SELECT id FROM public.users WHERE auth_user_id=$1', [authId])).rows[0]?.id;
  // The approved business from the approval tests owns a parcel that an approved courier delivers.
  const business = await profileId(merchantApplicant), courier = await profileId(courierApplicant), admin = await profileId(staffId);
  const { rows: [merchant] } = await database.query<{ id: string }>('SELECT id FROM public.merchants WHERE user_id=$1', [business]);
  const parcel = '12121212-1212-4212-8212-121212121212', otherParcel = '34343434-3434-4434-8434-343434343434';
  await database.query('INSERT INTO public.parcels(id,merchant_id) VALUES ($1,$2),($3,NULL)', [parcel, merchant.id, otherParcel]);
  await database.query('INSERT INTO public.parcel_status_history(parcel_id,courier_id) VALUES ($1,$2),($3,$2)', [parcel, courier, otherParcel]);
  await database.query('INSERT INTO public.courier_assignments(parcel_id,courier_id) VALUES ($1,$2),($3,$2)', [parcel, courier, otherParcel]);
  await database.query('INSERT INTO public.notifications(user_id,parcel_id) VALUES ($1,$2),($3,$2)', [admin, parcel, business]);
  await database.query('INSERT INTO public.parcel_event_outbox(parcel_id) VALUES ($1)', [parcel]);
  await database.query('INSERT INTO public.mock_sms_messages(user_id) VALUES ($1)', [courier]);

  await asActor(courierApplicant, courierSession, async () => {
    await assert.rejects(database.query('SELECT public.admin_delete_user($1)', [business]), /Administrator access required/);
  });
  await asActor(staffId, staffSession, async () => {
    await assert.rejects(database.query('SELECT public.admin_delete_user($1)', [admin]), /cannot delete your own account/);
    await assert.rejects(database.query('SELECT public.admin_delete_user($1)', ['00000000-0000-4000-8000-000000000000']), /Account not found/);
    const { rows: [deleted] } = await database.query<{ result: { parcels: number } }>('SELECT public.admin_delete_user($1) AS result', [business]);
    assert.equal(deleted.result.parcels, 1);
    await database.query('SELECT public.admin_delete_user($1)', [courier]);
  });
  const count = async (sql: string, params: unknown[] = []) => Number((await database.query<{ n: string }>(`SELECT count(*) AS n FROM ${sql}`, params)).rows[0].n);
  assert.equal(await count('public.users WHERE id IN ($1,$2)', [business, courier]), 0, 'profiles removed');
  assert.equal(await count('auth.users WHERE id IN ($1,$2)', [merchantApplicant, courierApplicant]), 0, 'login accounts removed');
  assert.equal(await count('public.merchants WHERE id=$1', [merchant.id]), 0, 'business removed');
  assert.equal(await count('public.account_applications WHERE auth_user_id IN ($1,$2)', [merchantApplicant, courierApplicant]), 0, 'applications removed');
  assert.equal(await count('public.parcels WHERE id=$1', [parcel]), 0, 'owned parcel removed');
  assert.equal(await count('public.parcels WHERE id=$1', [otherParcel]), 1, 'someone else’s parcel kept');
  assert.equal(await count('public.parcel_status_history WHERE courier_id IS NOT NULL'), 0, 'courier history removed');
  assert.equal(await count('public.courier_assignments'), 0);
  assert.equal(await count('public.notifications'), 0);
  assert.equal(await count('public.mock_sms_messages'), 0);
  assert.equal(await count('public.users WHERE id=$1', [admin]), 1, 'admin untouched');
});

test('admin delete refuses other administrator accounts', async () => {
  const otherAdmin = 'efefefef-efef-4fef-8fef-efefefefefef';
  await database.query('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [otherAdmin, 'second-admin@example.test']);
  await database.query("UPDATE public.users SET role='ADMIN' WHERE auth_user_id=$1", [otherAdmin]);
  const { rows: [target] } = await database.query<{ id: string }>('SELECT id FROM public.users WHERE auth_user_id=$1', [otherAdmin]);
  await asActor(staffId, staffSession, async () => {
    await assert.rejects(database.query('SELECT public.admin_delete_user($1)', [target.id]), /Administrator accounts cannot be deleted/);
  });
});
