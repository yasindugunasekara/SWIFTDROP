import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

// Load the real helper source without a bundler.
const source = ts.transpileModule(readFileSync(new URL('../src/lib/partner-quickstart.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const { quickstartCommand, detectShell, sampleOrder } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const origin = 'https://swiftdrop-livid.vercel.app';
const apiKey = 'sw_live_0123456789abcdef';
const url = `${origin}/api/v1/merchant/partner/orders`;

// Undo each shell's quoting to get back the JSON the API would receive.
const unixBody = command => command.match(/-d '([\s\S]*)'$/)[1];
const cmdBody = command => command.match(/-d "(.*)"$/m)[1].replace(/\\"/g, '"');

test('macOS and Linux use curl with bash line continuations and a single-quoted JSON body', () => {
  const command = quickstartCommand('unix', origin, apiKey);
  assert.match(command, /^curl -X POST https:\/\/swiftdrop-livid\.vercel\.app\/api\/v1\/merchant\/partner\/orders \\$/m);
  assert.match(command, /-H "X-API-Key: sw_live_0123456789abcdef" \\$/m);
  assert.deepEqual(JSON.parse(unixBody(command)), sampleOrder);
});

test('Windows PowerShell builds the body as an object and posts it with Invoke-RestMethod', () => {
  const command = quickstartCommand('powershell', origin, apiKey);
  assert.match(command, /^\$body = @\{$/m);
  assert.match(command, /ConvertTo-Json/);
  assert.match(command, new RegExp(`Invoke-RestMethod -Method Post -Uri "${url.replace(/[.\/]/g, '\\$&')}"`));
  assert.match(command, /-Headers @\{ "X-API-Key" = "sw_live_0123456789abcdef" \}/);
  assert.match(command, /-ContentType "application\/json"/);
  // PowerShell has no backslash line continuation and treats curl as an alias.
  assert.doesNotMatch(command, /\\$/m);
  assert.doesNotMatch(command, /^curl /m);
  const lines = command.split('\n');
  for (const [key, value] of Object.entries(sampleOrder)) {
    assert.ok(lines.includes(`  ${key} = ${typeof value === 'number' ? value : `"${value}"`}`), key);
  }
});

test('Windows Command Prompt uses curl.exe with caret continuations and an escaped JSON body', () => {
  const command = quickstartCommand('cmd', origin, apiKey);
  assert.match(command, /^curl\.exe -X POST "https:\/\/swiftdrop-livid\.vercel\.app\/api\/v1\/merchant\/partner\/orders" \^$/m);
  assert.match(command, /-H "X-API-Key: sw_live_0123456789abcdef" \^$/m);
  assert.doesNotMatch(command, /'/, 'cmd does not understand single quotes');
  assert.deepEqual(JSON.parse(cmdBody(command)), sampleOrder);
});

test('a placeholder key and the current site are used when no key is revealed yet', () => {
  for (const shell of ['unix', 'powershell', 'cmd']) {
    const command = quickstartCommand(shell, origin);
    assert.match(command, /sw_live_YOUR_KEY/, shell);
    assert.match(command, /swiftdrop-livid\.vercel\.app\/api\/v1\/merchant\/partner\/orders/, shell);
  }
});

test('the default tab follows the visitor’s operating system', () => {
  assert.equal(detectShell('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36'), 'powershell');
  assert.equal(detectShell('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Safari/605.1.15'), 'unix');
  assert.equal(detectShell('Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0'), 'unix');
  assert.equal(detectShell(''), 'unix');
});
