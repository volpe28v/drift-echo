import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { pageScripts } from '../test-support/page-scripts.mjs';
import { buildTargets } from '../scripts/build-targets.mjs';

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

test('no two scripts declare a function by one name, as the later one would take the place of the other without a word', () => {
  const homes = new Map();
  for (const name of listed) {
    for (const [, declared] of readFileSync(new URL(name, sourceDir), 'utf8').matchAll(/^(?:async )?function\*? ([\w$]+)/gm)) homes.set(declared, [...homes.get(declared) ?? [], name]);
  }
  assert.ok(homes.size > 300);
  assert.deepEqual([...homes].filter(([, names]) => names.length > 1), []);
});

test('a build writes the page that is tried, and the published page only when a release is asked for', () => {
  const tried = { pages: ['outputs/drift-dna.html'], covers: [], helps: ['outputs/garage-help.html'] };
  assert.deepEqual(buildTargets([], 'cover.jpg'), tried);
  // The flag of before, and one that is mistyped, publish nothing.
  assert.deepEqual(buildTargets(['--preview-only'], 'cover.jpg'), tried);
  assert.deepEqual(buildTargets(['--relase'], 'cover.jpg'), tried);
  assert.deepEqual(buildTargets(['--release'], 'cover.jpg'),
    { pages: ['outputs/drift-dna.html', 'docs/index.html'], covers: ['docs/cover.jpg'],
      helps: ['outputs/garage-help.html', 'docs/garage-help.html'] });
});
