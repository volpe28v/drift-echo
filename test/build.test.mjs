import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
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

// Builds a copy of the project, so that neither the page being tried nor src is touched. `change` alters the copy first.
function buildCopy(change = () => {}) {
  const copy = mkdtempSync(join(tmpdir(), 'drift-echo-build-'));
  try {
    for (const part of ['src', 'scripts']) cpSync(fileURLToPath(new URL(`../${part}`, import.meta.url)), join(copy, part), { recursive: true });
    const esbuild = fileURLToPath(import.meta.resolve('esbuild'));
    symlinkSync(esbuild.slice(0, esbuild.lastIndexOf('node_modules') + 'node_modules'.length), join(copy, 'node_modules'));
    change(copy);
    const { status, stderr } = spawnSync(process.execPath, [join(copy, 'scripts/build.mjs')], { encoding: 'utf8' });
    const page = name => readFileSync(join(copy, 'outputs', name), 'utf8');
    return { status, stderr, ...(status === 0 ? { app: page('drift-dna.html'), help: page('garage-help.html') } : {}) };
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

const built = buildCopy();
const policyTag = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/g;
const directives = page => Object.fromEntries([...page.matchAll(policyTag)][0][1].split('; ')
  .map(directive => [directive.split(' ')[0], directive.split(' ').slice(1).join(' ')]));
const hash = text => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
// The text of the page's inline scripts or styles, whatever is written in their tags.
const inlined = (page, tag) => Array.from(page.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}`, 'gi')), ([, text]) => text);

test('the built pages run and wear only what is in them, by the hashes in their policy', () => {
  assert.equal(built.status, 0, built.stderr);
  for (const [page, scripts] of [[built.app, 1], [built.help, 0]]) {
    assert.equal([...page.matchAll(policyTag)].length, 1);
    // It governs only what comes after it.
    assert.match(page, /<head>\s*<meta charset="utf-8">\s*<meta http-equiv="Content-Security-Policy"/);
    const policy = directives(page), [script, ...more] = inlined(page, 'script'), styles = inlined(page, 'style');
    assert.deepEqual([script === undefined ? 0 : 1, more.length, styles.length], [scripts, 0, 1]);
    assert.equal(policy['script-src'], scripts ? hash(script) : "'none'");
    assert.equal(policy['style-src'], hash(styles[0]));
    assert.equal(policy['default-src'], "'none'");
    assert.doesNotMatch(Object.values(policy).join(' '), /unsafe|\*|https?:/);
  }
});

test('the policy of the app lets in the pictures, media and workers it makes on the device', () => {
  const policy = directives(built.app);
  assert.equal(policy['img-src'], "'self' data: blob:");
  assert.equal(policy['media-src'], 'blob:');
  // Safari before 15.5 goes by child-src for its workers.
  assert.equal(policy['worker-src'], 'blob:');
  assert.equal(policy['child-src'], 'blob:');
});

test('the built pages hold nothing their policy would refuse', () => {
  for (const page of [built.app, built.help]) {
    const markup = page.replace(/<(script|style)>[\s\S]*?<\/\1>/g, '');
    for (const [tag] of markup.matchAll(/<[a-z][^>]*>/gi)) assert.doesNotMatch(tag, /\s(?:style|on[a-z]+)\s*=/i);
  }
  const [script] = inlined(built.app, 'script');
  // Styles as text, styles and scripts made on the way, code from text, and reading from the network.
  for (const refused of [/\.cssText\b/, /setAttribute\(\s*['"`]style['"`]/, /createElement\(\s*['"`](?:style|script|iframe)['"`]/, /\bnew Function\b/,
    /\beval\(/, /\bWebAssembly\b/, /\bfetch\(/, /\bXMLHttpRequest\b/]) assert.doesNotMatch(script, refused);
});

test('a source that would end its inline tag early is not built', () => {
  for (const [file, text, told] of [
    ['i18n.js', "\n// </script>\n", /src\/i18n\.js holds <\/script/],
    ['drift-dna.js', "\n// <!-- \n", /src\/drift-dna\.js holds <!--/],
    ['style.css', '\n/* </STYLE> */\n', /src\/style\.css holds <\/STYLE/],
    ['audio-mux.mjs', "\nexport const opened = '<!--';\n", /audio-mux\.mjs holds <!--/],
  ]) {
    const { status, stderr } = buildCopy(copy => appendFileSync(join(copy, 'src', file), text));
    assert.notEqual(status, 0, file);
    assert.match(stderr, told);
  }
});

test('a source written in letters a browser may compose before hashing is not built', () => {
  // \u304b\u3099 is \u304c in two parts, as a file named on a Mac may come.
  for (const file of ['i18n.js', 'style.css', 'garage-help.html']) {
    const { status, stderr } = buildCopy(copy => appendFileSync(join(copy, 'src', file), file.endsWith('.html') ? '<!-- \u304b\u3099 -->\n' : '\n/* \u304b\u3099 */\n'));
    assert.notEqual(status, 0, file);
    assert.match(stderr, /composed letters/);
  }
});
