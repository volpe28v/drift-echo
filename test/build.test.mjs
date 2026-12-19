import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { pageScripts } from '../test-support/page-scripts.mjs';

const sourceDir = new URL('../src/', import.meta.url);
const listed = pageScripts;

test('every script in src is on the page once, so the build leaves none out', () => {
  assert.deepEqual([...listed].sort(), readdirSync(sourceDir).filter(name => name.endsWith('.js')).sort());
  assert.equal(new Set(listed).size, listed.length);
});

test('the scripts form one program when joined in the order of the page', () => {
  const joined = listed.map(name => readFileSync(new URL(name, sourceDir), 'utf8')).join('\n');
  // Joined into one inline script, a closing tag inside any of them would end it early.
  assert.equal(/<\/script/i.test(joined), false);
  assert.doesNotThrow(() => new Script(joined));
});
