// AST-Logs logo is integrated here: these checks cover the cache rules for the offline shell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import vm from 'node:vm';

const root = new URL('..', import.meta.url);
const policy = readFileSync(new URL('../src/sw-policy.js', import.meta.url), 'utf8');
const sandbox = { URL };
vm.createContext(sandbox);
vm.runInContext(policy, sandbox);
const { shouldStore, cacheKey, shellFallback } = sandbox;

test('only a complete same-origin 200 is stored', () => {
  assert.equal(shouldStore({ type: 'basic', status: 200 }), true);
  assert.equal(shouldStore({ type: 'basic', status: 206 }), false);
  assert.equal(shouldStore({ type: 'basic', status: 404 }), false);
  assert.equal(shouldStore({ type: 'opaque', status: 0 }), false);
  assert.equal(shouldStore(null), false);
});

test('navigation and query strings share one shell entry', () => {
  const scope = 'https://tajoor621.github.io/AST-Logs/';
  assert.equal(cacheKey(`${scope}?view=reports`, { navigate: true, scope }), `${scope}index.html`);
  assert.equal(cacheKey(`${scope}taxi.mjs?v=2`, { navigate: false, scope }), `${scope}taxi.mjs`);
});

test('the HTML shell is not used in place of a script', () => {
  assert.equal(shellFallback('navigate'), true);
  assert.equal(shellFallback('same-origin'), false);
  assert.equal(shellFallback('cors'), false);
});

function localImports(file) {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/(?:from\s+|importScripts\(\s*)'(\.[^']+)'/g)].map((match) => match[1]);
}

function walk(file, seen = new Set()) {
  const abs = file;
  if (seen.has(abs)) return seen;
  seen.add(abs);
  for (const spec of localImports(abs)) walk(join(dirname(abs), spec), seen);
  return seen;
}

test('the precache list covers the app modules and every listed file exists', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const listed = [...sw.matchAll(/'\.\/[^']+'/g)].map((match) => match[0].slice(3, -1));
  const needed = new Set();
  for (const start of ['index.html', 'sw.js']) {
    for (const file of walk(join(root.pathname, start))) {
      if (file.endsWith('sw.js')) continue;
      needed.add(relative(root.pathname, file));
    }
  }
  for (const file of needed) assert.ok(listed.includes(file), `missing from the service worker cache: ${file}`);
  for (const file of listed) assert.ok(existsSync(join(root.pathname, file)), `listed cache file is missing: ${file}`);
});
