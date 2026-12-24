// Checks that every sound-recognition question the IPA Masterclass can build
// follows the quiz's rules (see misc/ipa-recognition-core.js), for every sound,
// both directions and many random rounds. Run: node tests/ipa-recognition.test.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const R = require('../misc/ipa-recognition-core.js');

const html = readFileSync(new URL('../misc/Interactive_IPA_Masterclass.html', import.meta.url), 'utf8');
const match = html.match(/const ipaData = (\[[\s\S]*?\n\s*\]);/);
if (!match) throw new Error('Could not find ipaData in the page');
const data = vm.runInNewContext(match[1]);

// A seeded random source, so a failure can be reproduced.
function seeded(seed) {
    return () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
    };
}

const failures = [];
const fail = (msg) => { if (!failures.includes(msg)) failures.push(msg); };

const pool = R.eligibleSounds(data);
// Every sound the quizzes test is spoken in the page's accent, and the
// classic quiz uses the same rule rather than its own list.
pool.forEach(s => { if (s.langCode !== R.QUIZ_LANG) fail(`${s.id}: spoken in ${s.langCode}, not ${R.QUIZ_LANG}`); });
if (!/quizEligibleSounds = IPARecognition\.eligibleSounds\(ipaData\)/.test(html)) fail('Classic quiz does not use the shared quiz-sound rule');
if (pool.length < R.OPTION_COUNT) fail('Too few sounds for a question');

for (const target of pool) {
    const blank = R.blankedIPA(target);
    if (!blank.includes('＿')) fail(`${target.id}: symbol /${target.symbol}/ not found in its word's IPA ${target.nativeIPA}, so it cannot be blanked`);
    if (!R.containsSound(target.nativeIPA, target.symbol)) fail(`${target.id}: example word does not contain its own sound`);

    for (const direction of R.DIRECTIONS) {
        for (let round = 0; round < 60; round++) {
            const q = R.buildQuestion(data, target, direction, seeded(round * 7919 + target.id.length));
            const where = `${target.id} (${direction})`;
            if (q.options.length !== R.OPTION_COUNT) fail(`${where}: ${q.options.length} options instead of ${R.OPTION_COUNT}`);
            if (q.options.filter(o => o.id === target.id).length !== 1) fail(`${where}: answer missing or repeated`);
            if (direction === 'hear' && q.prompt.toLowerCase().includes(target.nativeWord.toLowerCase())) fail(`${where}: prompt shows the spelling`);
            q.options.forEach((a, i) => q.options.forEach((b, j) => {
                if (i < j && R.sameSound(a, b)) fail(`${where}: /${a.symbol}/ and /${b.symbol}/ are offered together but the page treats them as one sound`);
                if (direction === 'see' && i < j && a.speechCarrier === b.speechCarrier) fail(`${where}: the word "${a.speechCarrier}" is offered twice`);
            }));
            if (direction === 'see') {
                q.options.filter(o => o.id !== target.id).forEach(o => {
                    if (R.containsSound(o.nativeIPA, target.symbol)) fail(`${where}: wrong option "${o.nativeWord}" ${o.nativeIPA} also contains /${target.symbol}/`);
                });
            }
        }
    }
}

// Schedule: a missed item comes back within its short interval and before
// items answered right.
{
    const state = R.newState();
    const dirs = ['hear'];
    let last = null;
    const missedKey = R.itemKey(pool[0], 'hear');
    R.recordAnswer(state, missedKey, false);
    let cameBackAt = null;
    for (let t = 0; t < 10; t++) {
        const next = R.nextItem(state, data, dirs, seeded(t + 1), last);
        if (next.key === missedKey) { cameBackAt = t; break; }
        R.recordAnswer(state, next.key, true);
        last = next.key;
    }
    if (cameBackAt === null || cameBackAt > R.INTERVALS[0]) fail(`Schedule: a missed item did not come back within ${R.INTERVALS[0]} questions`);

    const restored = R.loadState(JSON.stringify(state));
    if (!restored.items[missedKey]) fail('Schedule: saved progress was not restored');
    if (R.loadState('not json').version !== 1) fail('Schedule: bad saved data should start fresh');
}

// Schedule: a learner who gets 9 in 10 right meets every item.
{
    const state = R.newState();
    const rng = seeded(42);
    let last = null;
    const total = pool.length * R.DIRECTIONS.length;
    for (let t = 0; t < total * 8; t++) {
        const next = R.nextItem(state, data, R.DIRECTIONS, rng, last);
        R.recordAnswer(state, next.key, rng() < 0.9);
        last = next.key;
    }
    const sum = R.summary(state, data, R.DIRECTIONS);
    if (sum.unseen > 0) fail(`Schedule: ${sum.unseen} of ${total} items never asked after ${total * 8} questions`);
}

if (failures.length) {
    console.error(`IPA recognition check failed (${failures.length}):\n- ` + failures.join('\n- '));
    process.exit(1);
}
console.log(`IPA recognition check passed: ${pool.length} sounds x ${R.DIRECTIONS.length} directions.`);
