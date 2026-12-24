const test = require('node:test');
const assert = require('node:assert/strict');

const { dayOf, firstDayOf, LONGEST } = require('../lib/periods');

const at = (text) => Date.parse(text);
const day = (text) => dayOf(at(`${text}T00:00:00Z`));

test('a day is today, in UTC', () => {
    assert.equal(firstDayOf('day', at('2026-12-24T23:59:59Z')), day('2026-12-24'));
    assert.equal(firstDayOf('day', at('2026-12-25T00:00:00Z')), day('2026-12-25'));
});

test('a week begins on Monday', () => {
    // 21 December 2026 is a Monday
    assert.equal(firstDayOf('week', at('2026-12-21T00:00:00Z')), day('2026-12-21'));
    assert.equal(firstDayOf('week', at('2026-12-27T23:59:59Z')), day('2026-12-21'));
    assert.equal(firstDayOf('week', at('2026-12-28T00:00:00Z')), day('2026-12-28'));
});

test('a month begins on its first, over the end of a year too', () => {
    assert.equal(firstDayOf('month', at('2026-12-31T23:59:59Z')), day('2026-12-01'));
    assert.equal(firstDayOf('month', at('2027-01-01T00:00:00Z')), day('2027-01-01'));
});

test('no period reaches back further than the days that are kept', () => {
    for (const text of ['2026-12-31T23:59:59Z', '2027-03-31T12:00:00Z', '2028-02-29T12:00:00Z'])
        for (const period of ['day', 'week', 'month'])
            assert.ok(dayOf(at(text)) - firstDayOf(period, at(text)) <= LONGEST);
});
