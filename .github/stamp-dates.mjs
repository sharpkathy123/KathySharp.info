// Writes "last updated" dates into the copy of the site Cloudflare publishes,
// using the date of the last commit that changed each page. Nothing is
// committed. wrangler.jsonc runs this before every upload.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// Only in Cloudflare's build, so running the site locally changes no files.
if (!process.env.WORKERS_CI) process.exit(0);

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

// A shallow copy of the repository lacks the history needed to date each file.
if (git('rev-parse', '--is-shallow-repository') === 'true') {
    try {
        git('fetch', '--unshallow', '--quiet');
    } catch {
        console.warn('No full history: using the date of the latest commit.');
    }
}

const format = (options, date) =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', ...options }).format(date);

function stamp(page, label, files) {
    const committed = new Date(git('log', '-1', '--format=%cI', '--', ...files));
    const date = format({ dateStyle: 'long' }, committed);
    const time = format({ hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }, committed);
    const html = readFileSync(page, 'utf8');
    const marker = new RegExp(`${label}: [^<\\r\\n]*`);
    if (!marker.test(html)) throw new Error(`Could not find "${label}:" in ${page}`);
    writeFileSync(page, html.replace(marker, `${label}: ${date} at ${time}`));
    console.log(`${page}: ${label}: ${date} at ${time}`);
}

stamp('index.html', 'Updated', ['index.html']);
stamp('misc/index.html', 'Last updated', ['misc/index.html']);
stamp('misc/Interactive_IPA_Masterclass.html', 'Code Updated', [
    'misc/Interactive_IPA_Masterclass.html',
    'misc/ipa-recognition-core.js',
    'misc/ipa-course.css',
    'misc/ipa-sw.js',
    'misc/ipa-course.webmanifest',
    'misc/ipa-icon.svg',
]);
