// Writes the date of the latest commit into the IPA Course footer.
// Run by .github/workflows/ipa-date.yml.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const page = new URL('../misc/Interactive_IPA_Masterclass.html', import.meta.url);
const committed = new Date(execFileSync('git', ['log', '-1', '--format=%cI'], { encoding: 'utf8' }).trim());
const date = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Denver', dateStyle: 'long',
}).format(committed);
const time = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Denver', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
}).format(committed);

const html = readFileSync(page, 'utf8');
const marker = /Code Updated: [^<\r\n]*/;
if (!marker.test(html)) throw new Error('Could not find "Code Updated:" in the IPA Course page');
writeFileSync(page, html.replace(marker, `Code Updated: ${date} at ${time}`));
