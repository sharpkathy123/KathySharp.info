// Checks that the IPA Course can work offline: everything the page loads is a
// local file the service worker saves, and the built stylesheet is current.
// Run: node tests/ipa-offline.test.mjs
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const read = (name) => readFileSync(new URL(`../misc/${name}`, import.meta.url), 'utf8');
const html = read('Interactive_IPA_Masterclass.html');
const worker = read('ipa-sw.js');
const failures = [];

const loaded = [...html.matchAll(/<(?:script|link|img|audio|source)\b[^>]*?\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
for (const url of loaded) {
    if (!worker.includes(`'./${url}'`)) failures.push(`${url} is loaded by the page but not saved by ipa-sw.js`);
}

const out = join(mkdtempSync(join(tmpdir(), 'ipa-css-')), 'out.css');
execFileSync('npx', ['-y', 'tailwindcss@3.4.17', '--content', 'misc/Interactive_IPA_Masterclass.html', '-o', out, '--minify'],
    { cwd: new URL('..', import.meta.url), stdio: 'pipe' });
if (readFileSync(out, 'utf8') !== read('ipa-course.css')) {
    failures.push('misc/ipa-course.css is out of date. Rebuild it with: npx tailwindcss@3.4.17 --content misc/Interactive_IPA_Masterclass.html -o misc/ipa-course.css --minify');
}

if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
}
console.log('IPA Course offline checks passed.');
