/*
 * IPA Masterclass: sound-recognition quiz core.
 *
 * Pure logic only (no page or audio code), so the same rules run in the page
 * and in tests/ipa-recognition.test.mjs. The rules every question follows:
 *
 *  1. The prompt never shows the spelling of the word being tested, so the
 *     answer can only come from hearing it or knowing the symbol.
 *  2. Wrong options are the sounds most like the answer (shared place, manner,
 *     voicing or vowel quality), so each question trains a real contrast.
 *  3. Exactly one option is right: a wrong option never contains the target
 *     sound, and two options that the page treats as one sound (same NOAD
 *     respelling, e.g. ʌ and ə) are never offered together.
 *  4. Missed items come back within a few questions; known items come back
 *     less and less often (a simple Leitner schedule), and the schedule is
 *     kept between visits.
 */
(function (root) {
    'use strict';

    const DIRECTIONS = ['hear', 'see'];
    const OPTION_COUNT = 4;
    // Questions to wait before an item returns, by box. Box 0 = just missed.
    const INTERVALS = [2, 5, 10, 20, 40];
    const KNOWN_BOX = 2;
    // At most this many items are "learning" at once; new ones join as
    // others become known, so the quiz works through every sound.
    const WORKING_SET = 10;

    // The page teaches American English, and the quiz can only test a sound
    // the audio really makes. So a quiz sound must be a sound (diacritics are
    // marks) whose example is spoken in American English; reference sounds
    // from other accents or languages (like British "lot" /ɒ/, which an
    // American voice says as /ɑ/) stay in Lessons and the Chart.
    const QUIZ_LANG = 'en-US';

    function eligibleSounds(data) {
        return data.filter(s => s.cat !== 'diacritics' && s.langCode === QUIZ_LANG);
    }

    // Compare sounds, not spellings of the transcription: drop stress and
    // length marks and write every r-sound the same way, so "door /dɔːr/"
    // counts as containing the sound of /ɹ/ and "father" as containing /ɝ/.
    // Letters that are the same sound written two ways, one for one, so the
    // text keeps its length (IPA ɡ vs keyboard g, ɹ vs r).
    function foldLetters(text) {
        return String(text).replace(/ɡ/g, 'g').replace(/ɹ/g, 'r');
    }

    function normalizeIPA(ipa) {
        return foldLetters(ipa)
            .replace(/[\/ˈˌː]/g, '')
            .replace(/ɚ|ɝ/g, 'ər');
    }

    function containsSound(ipa, symbol) {
        return normalizeIPA(ipa).includes(normalizeIPA(symbol));
    }

    function noadKeys(sound) {
        return String(sound.noadSymbol)
            .split('/')
            .map(k => k.trim().toLowerCase())
            .filter(k => k && k !== '-');
    }

    // True when the page itself treats the two sounds as one.
    function sameSound(a, b) {
        if (a.id === b.id || a.symbol === b.symbol) return true;
        if (normalizeIPA(a.symbol) === normalizeIPA(b.symbol)) return true;
        const keys = noadKeys(a);
        return noadKeys(b).some(k => keys.includes(k));
    }

    function featureTokens(sound) {
        return new Set(
            `${sound.cat} ${sound.place} ${sound.manner} ${sound.name.replace(/\(.*\)/, '')}`
                .toLowerCase()
                .split(/[^a-z]+/)
                .filter(t => t.length > 2 && !['vowel', 'sound', 'and', 'the'].includes(t))
        );
    }

    // How alike two sounds are, from the features the page already lists.
    function similarity(a, b) {
        const ta = featureTokens(a);
        let score = 0;
        featureTokens(b).forEach(t => { if (ta.has(t)) score += 1; });
        if (a.cat === b.cat) score += 2;
        // A voicing pair (same name apart from "voiced"/"voiceless").
        const strip = n => n.toLowerCase().replace(/voiceless|voiced/g, '').trim();
        if (a.name !== b.name && strip(a.name) === strip(b.name)) score += 3;
        return score;
    }

    function shuffle(list, rand) {
        const out = list.slice();
        for (let i = out.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1));
            [out[i], out[j]] = [out[j], out[i]];
        }
        return out;
    }

    // The transcription of the example word with the target sound blanked.
    function blankedIPA(sound) {
        const folded = foldLetters(sound.nativeIPA);
        const target = foldLetters(sound.symbol);
        let out = '';
        let i = 0;
        while (i < folded.length) {
            if (target && folded.startsWith(target, i)) {
                out += '＿';
                i += target.length;
            } else {
                out += sound.nativeIPA[i];
                i += 1;
            }
        }
        return out;
    }

    function isValidOption(target, candidate, direction, chosen) {
        if (sameSound(target, candidate)) return false;
        if (chosen.some(c => sameSound(c, candidate))) return false;
        if (direction === 'see') {
            // The option is a word to listen to: it must not hold the target
            // sound, and no two options may be the same word.
            if (containsSound(candidate.nativeIPA, target.symbol)) return false;
            if (chosen.some(c => c.speechCarrier === candidate.speechCarrier)) return false;
        }
        return true;
    }

    // Build one question. direction "hear": hear the word, see its
    // transcription with a blank, pick the symbol. direction "see": see a
    // symbol, listen to four unlabeled words, pick the one with that sound.
    function buildQuestion(data, target, direction, rand) {
        rand = rand || Math.random;
        const pool = eligibleSounds(data);
        const ranked = shuffle(pool, rand)
            .filter(s => s.id !== target.id)
            .sort((a, b) => similarity(target, b) - similarity(target, a));

        // Take from the closest few at random, so contrasts vary between rounds.
        const distractors = [];
        const near = ranked.slice(0, 8);
        const rest = ranked.slice(8);
        for (const cand of shuffle(near, rand).concat(rest)) {
            if (distractors.length >= OPTION_COUNT - 1) break;
            if (isValidOption(target, cand, direction, [target, ...distractors])) {
                distractors.push(cand);
            }
        }

        return {
            direction,
            target,
            prompt: direction === 'hear' ? blankedIPA(target) : `/${target.symbol}/`,
            options: shuffle([target, ...distractors], rand)
        };
    }

    // ---- Schedule (Leitner boxes) ----
    function itemKey(sound, direction) {
        return `${direction}:${sound.id}`;
    }

    function newState() {
        return { version: 1, turn: 0, items: {} };
    }

    function loadState(raw) {
        try {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (parsed && parsed.version === 1 && parsed.items) {
                // Due times are per visit: weaker items come up first.
                parsed.turn = 0;
                Object.values(parsed.items).forEach(it => {
                    it.due = (it.box || 0) * 4;
                });
                return parsed;
            }
        } catch (e) { /* fall through */ }
        return newState();
    }

    function getItem(state, key) {
        if (!state.items[key]) {
            state.items[key] = { box: 0, seen: 0, correct: 0, missed: 0, due: 0, fresh: true };
        }
        return state.items[key];
    }

    // Pick the next item: a just-missed item that is due comes first; then a
    // new item while the learning set has room; then the most overdue item.
    function nextItem(state, data, directions, rand, lastKey) {
        rand = rand || Math.random;
        const pool = eligibleSounds(data);
        const choices = [];
        pool.forEach(s => directions.forEach(d => {
            const key = itemKey(s, d);
            const it = state.items[key];
            const seen = !!(it && it.seen);
            choices.push({ sound: s, direction: d, key, seen, box: seen ? it.box : 0, due: seen ? it.due : 0 });
        }));
        const learning = choices.filter(c => c.seen && c.box < KNOWN_BOX).length;
        const usable = choices.filter(c => c.key !== lastKey);
        const due = usable.filter(c => c.seen && c.due <= state.turn);
        const fresh = usable.filter(c => !c.seen);
        const earliest = list => {
            const min = Math.min(...list.map(c => c.due));
            return list.filter(c => c.due === min);
        };
        const missedDue = due.filter(c => c.box === 0);
        let bucket;
        if (missedDue.length) bucket = earliest(missedDue);
        else if (fresh.length && learning < WORKING_SET) bucket = fresh;
        else if (due.length) bucket = earliest(due);
        else if (fresh.length) bucket = fresh;
        else bucket = earliest(usable);
        return bucket[Math.floor(rand() * bucket.length)];
    }

    function recordAnswer(state, key, wasCorrect) {
        const it = getItem(state, key);
        state.turn += 1;
        it.fresh = false;
        it.seen += 1;
        if (wasCorrect) {
            it.correct += 1;
            it.box = Math.min(it.box + 1, INTERVALS.length - 1);
        } else {
            it.missed += 1;
            it.box = 0;
        }
        it.due = state.turn + INTERVALS[it.box];
        return it;
    }

    function summary(state, data, directions) {
        const pool = eligibleSounds(data);
        const out = { total: pool.length * directions.length, known: 0, learning: 0, unseen: 0, mostMissed: [] };
        const missesBySound = {};
        pool.forEach(s => directions.forEach(d => {
            const it = state.items[itemKey(s, d)];
            if (!it || !it.seen) { out.unseen += 1; return; }
            if (it.box >= KNOWN_BOX) out.known += 1; else out.learning += 1;
            if (it.missed) missesBySound[s.id] = (missesBySound[s.id] || 0) + it.missed;
        }));
        out.mostMissed = Object.entries(missesBySound)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([id, misses]) => ({ sound: pool.find(s => s.id === id), misses }));
        return out;
    }

    const api = {
        DIRECTIONS, OPTION_COUNT, INTERVALS, KNOWN_BOX, WORKING_SET, QUIZ_LANG,
        eligibleSounds, normalizeIPA, containsSound, sameSound, similarity,
        blankedIPA, buildQuestion, itemKey, newState, loadState, nextItem,
        recordAnswer, summary
    };

    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.IPARecognition = api;
})(typeof window !== 'undefined' ? window : globalThis);
