import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const [page, words] = ['index.html', 'i18n.js'].map(name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'));
// What each car is called on its tab in the garage, and in the list to choose from: in Japanese and in English.
const names = {
  sedan: [['AE86', 'AE86'], ['AE86風', 'AE86 style']],
  corvette: [['コルベット', 'Corvette'], ['コルベット風', 'Corvette style']],
  supra: [['スープラ', 'Supra'], ['スープラ風', 'Supra style']],
  silvia: [['シルビア', 'Silvia'], ['シルビア風', 'Silvia style']],
  yaris: [['ヤリス', 'Yaris'], ['ヤリス風', 'Yaris style']],
  '180sx': [['180SX', '180SX'], ['180SX風', '180SX style']],
  sileighty: [['シルエイティ', 'Sileighty'], ['シルエイティ風', 'Sileighty style']],
  r34: [['R34', 'R34'], ['R34風', 'R34 style']],
  gr86: [['GR86', 'GR86'], ['GR86風', 'GR86 style']],
  f430: [['F430', 'F430'], ['F430風', 'F430 style']],
  fd3s: [['FD3S', 'FD3S'], ['FD3S風', 'FD3S style']],
  evo6: [['エボVI', 'Evo VI'], ['エボVI風', 'Evo VI style']],
  dds28: [['DDS28', 'DDS28'], ['DDS28', 'DDS28']],
};

test('every car can be chosen on the page, and has its names in both languages', () => {
  const types = Object.keys(runInNewContext(readPageScripts('replay-car-model.js', 'replay-car-types.js') + '\nreplayCarTypes', { atob })).filter(type => !type.endsWith('Stock'));
  assert.deepEqual(types.sort(), Object.keys(names).sort());
  const list = page.match(/<select id="replayCarType">(.*?)<\/select>/s)[1];
  const offered = [...list.matchAll(/<option value="([^"]+)"(?: selected)? data-i18n="([^"]+)">([^<]+)<\/option>/g)].map(([, ...option]) => option);
  assert.deepEqual(offered.map(([type]) => type).sort(), types);
  for (const [type, key, label] of offered) {
    const [tab, style] = names[type];
    assert.equal(label, style[0], type);
    for (const [name, [japanese, english]] of [[`carTab_${type}`, tab], [key, style]]) assert.ok(words.includes(`\n  ${name}: ["${japanese}", "${english}"],`), `${type}: ${name}`);
  }
});
