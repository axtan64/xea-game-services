// The spans of time a leaderboard may cover, in days since 1970 (UTC). Pure functions of the time they are given
const { weekStart } = require('./reportRules');

const DAY_MS = 24 * 60 * 60 * 1000;

// From the shortest. `all` is everything ever
const PERIODS = ['day', 'week', 'month', 'all'];
// A day older than this many is in no period but `all`
const LONGEST = 31;

const dayOf = (now) => Math.floor(now / DAY_MS);

/**
 * The first day of the period that a moment is in: today, this Monday, or the first of the month
 * @param {'day' | 'week' | 'month'} period
 * @param {number} now In milliseconds
 */
function firstDayOf(period, now) {
    if (period === 'day') return dayOf(now);
    if (period === 'week') return dayOf(weekStart(now).getTime());

    const date = new Date(now);
    return dayOf(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

module.exports = { PERIODS, LONGEST, dayOf, firstDayOf };