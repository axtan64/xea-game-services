const { test } = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../lib/reportRules');

// Wednesday 23 December 2026, noon UTC
const NOW = Date.UTC(2026, 11, 23, 12);
const SECONDS = NOW / 1000;
const DAY = 24 * 60 * 60;

const by = (reporterId, ...friendIds) => ({ reporterId: BigInt(reporterId), friendIds: friendIds.map(BigInt) });
const report = (reporterId, { crowd = 50, friendIds = [] } = {}) => ({ ...by(reporterId, ...friendIds), crowd });
const judge = (filed, known = {}, now = NOW) => rules.judge(filed, { filedToday: 0, counting: [], restriction: {}, ...known }, now);
const restriction = (strikes, until = 0, now = NOW) => ({ strikes, week: rules.weekOf(now), until });

test('a report is taken, and says how many are left', () => {
    assert.deepEqual(judge(report(1)), { accepted: true, reportsLeft: 2, strike: false, strikes: 0, until: null });
    assert.equal(judge(report(1), { filedToday: 2 }).reportsLeft, 0);
});

test('a player has three a day', () => {
    assert.deepEqual(judge(report(1), { filedToday: 3 }), { accepted: false, reportsLeft: 0, strike: false, strikes: 0, until: null });
});

test('a player\'s second of the same target isn\'t taken while the first counts, and uses none', () => {
    const verdict = judge(report(1), { filedToday: 1, counting: [by(1), by(2)] });
    assert.equal(verdict.accepted, false);
    assert.equal(verdict.reportsLeft, 2);
    assert.equal(verdict.strike, false);
});

test('three separate players make a strike in a small crowd', () => {
    assert.equal(judge(report(2), { counting: [by(1)] }).strike, false);
    assert.deepEqual(judge(report(3), { counting: [by(1), by(2)] }), {
        accepted: true, reportsLeft: 2, strike: true, strikes: 1, until: SECONDS + 5 * 60,
    });
});

test('a bigger crowd takes more', () => {
    const wanted = { 0: 3, 100: 3, 101: 4, 250: 4, 251: 5, 400: 5, 401: 6, 1000: 9 };
    for (const [crowd, voices] of Object.entries(wanted)) assert.equal(rules.voicesNeeded(Number(crowd)), voices, `crowd ${crowd}`);
    for (const [crowd, voices] of Object.entries(wanted)) assert.equal(rules.voicesNeeded(Number(crowd), true), voices * 5, `verified, crowd ${crowd}`);
    assert.equal(judge(report(3, { crowd: 101 }), { counting: [by(1), by(2)] }).strike, false);
    assert.equal(judge(report(4, { crowd: 101 }), { counting: [by(1), by(2), by(3)] }).strike, true);
});

test('friends count as one, whoever names whom, and by way of a third', () => {
    assert.equal(rules.countVoices([]), 0);
    assert.equal(rules.countVoices([by(1), by(2), by(3)]), 3);
    assert.equal(rules.countVoices([by(1, 2), by(2), by(3)]), 2);
    assert.equal(rules.countVoices([by(1), by(2, 1), by(3)]), 2);
    // 1 and 3 aren't friends, but both are 2's, who comes last
    assert.equal(rules.countVoices([by(1), by(3), by(4), by(2, 1, 3)]), 2);
    // A friend who hasn't reported joins nobody
    assert.equal(rules.countVoices([by(1, 9), by(2, 9)]), 2);
    assert.equal(judge(report(3, { friendIds: [1] }), { counting: [by(1), by(2)] }).strike, false);
});

test('each strike of a week lasts longer, up to a day', () => {
    const lengths = [5 * 60, 30 * 60, 2 * 60 * 60, 8 * 60 * 60, DAY, DAY, DAY];
    lengths.forEach((seconds, had) => {
        const verdict = judge(report(3), { counting: [by(1), by(2)], restriction: restriction(had, SECONDS - 1) });
        assert.equal(verdict.strikes, had + 1);
        assert.equal(verdict.until, SECONDS + seconds);
    });
});

test('strikes of an earlier week count as none', () => {
    const old = { strikes: 4, week: rules.weekOf(NOW) - 1, until: 0 };
    assert.equal(judge(report(1), { restriction: old }).strikes, 0);
    assert.equal(judge(report(3), { counting: [by(1), by(2)], restriction: old }).until, SECONDS + 5 * 60);
});

test('nobody restricted gets another strike, and the report is still taken', () => {
    const verdict = judge(report(5), { counting: [by(1), by(2), by(3), by(4)], restriction: restriction(1, SECONDS + 60) });
    assert.deepEqual(verdict, { accepted: true, reportsLeft: 2, strike: false, strikes: 1, until: SECONDS + 60 });
    // The moment it ends, the next can
    assert.equal(judge(report(5), { counting: [by(1), by(2)], restriction: restriction(1, SECONDS) }).strikes, 2);
});

test('a restriction outlasts its week', () => {
    const monday = Date.UTC(2026, 11, 28);
    const until = monday / 1000 + 60;
    assert.deepEqual(rules.readRestriction({ strikes: 5, week: rules.weekOf(monday) - 1, until }, monday), { strikes: 0, until });
});

test('the game\'s own entries never strike or run out, but only ten a day are kept about one player', () => {
    const own = report(0);
    assert.deepEqual(judge(own, { filedToday: 9, counting: [by(1), by(2), by(3)] }), {
        accepted: true, reportsLeft: 0, strike: false, strikes: 0, until: null,
    });
    assert.equal(judge(own, { filedToday: 10 }).accepted, false);
});

test('a week turns on Monday and a day at midnight, UTC', () => {
    const monday = Date.UTC(2026, 11, 21);
    assert.equal(rules.weekOf(monday), Math.floor((monday / 1000 / DAY + 3) / 7));
    assert.equal(rules.weekOf(monday - 1), rules.weekOf(monday) - 1);
    assert.equal(rules.weekOf(monday + 7 * DAY * 1000 - 1), rules.weekOf(monday));
    assert.equal(rules.weekStart(NOW).getTime(), monday);
    assert.equal(rules.dayStart(NOW).getTime(), Date.UTC(2026, 11, 23));
});

test('a report counts for an hour', () => {
    assert.equal(rules.countsSince(NOW).getTime(), NOW - 60 * 60 * 1000);
});
