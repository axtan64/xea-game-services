// The rules for players reporting one another, and for the strikes that reports lead to: 1,000 Player Troll Tower's, which
// counts by the same ones. Pure functions of what they are given: models/TrollReport.js reads that and keeps what they say

// What a report may be for
const REASONS = ['Cheating', 'Tools', 'Commands', 'Blocking'];
// How many reports of theirs are taken from one player in a UTC day
const REPORTS_A_DAY = 3;
// How long a report counts, unless it leads to a strike first
const COUNTS_FOR_MS = 60 * 60 * 1000;
// How many separate voices a strike takes in a crowd of up to CROWD, and how many more players ask for one more
const VOICES = 3;
const CROWD = 100;
const CROWD_STEP = 150;
// How many times as many it takes for somebody with Roblox's verified badge
const VERIFIED_TIMES = 5;
// How long each strike of a week restricts for, in seconds; the last goes for any after it
const STRIKE_SECONDS = [5 * 60, 30 * 60, 2 * 60 * 60, 8 * 60 * 60, 24 * 60 * 60];
// Who files an entry of the game's own (its movement checks). It counts towards nothing, and is only kept to be read
const GAME_REPORTER = 0n;
// How many entries of the game's own are kept about one player in a UTC day
const AUTOMATIC_A_DAY = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

const dayStart = (now) => new Date(Math.floor(now / DAY_MS) * DAY_MS);
// Weeks since 1970, which turn on Monday, UTC: 1 January 1970 was a Thursday
const weekOf = (now) => Math.floor((Math.floor(now / DAY_MS) + 3) / 7);
const weekStart = (now) => new Date((weekOf(now) * 7 - 3) * DAY_MS);
// A report made after this still counts
const countsSince = (now) => new Date(now - COUNTS_FOR_MS);

// How many separate voices a strike takes, for how many players could have reported them and whether Roblox has verified them
const voicesNeeded = (crowd, verified = false) => (VOICES + Math.max(0, Math.ceil((crowd - CROWD) / CROWD_STEP))) * (verified ? VERIFIED_TIMES : 1);

const areOne = (a, b) => a.reporterId === b.reporterId
    || a.friendIds.includes(b.reporterId) || b.friendIds.includes(a.reporterId);

/**
 * How many separate voices some reports are: two reporters are one if either names the other as a friend, also by way of
 * a third
 * @param {{ reporterId: BigInt, friendIds: BigInt[] }[]} reports
 */
function countVoices(reports) {
    let groups = [];
    for (const report of reports) {
        const joined = groups.filter((group) => group.some((other) => areOne(report, other)));
        groups = [...groups.filter((group) => !joined.includes(group)), [report, ...joined.flat()]];
    }
    return groups.length;
}

/**
 * What a player's restriction stat says now
 * @param {{ strikes?: number, week?: number, until?: number }} [restriction]
 * @returns {{ strikes: number, until: number | null }} This week's strikes, and when they stop being restricted (Unix
 *     seconds), or null if they aren't
 */
function readRestriction(restriction, now) {
    const { strikes = 0, week, until = 0 } = restriction ?? {};
    return { strikes: week === weekOf(now) ? strikes : 0, until: until * 1000 > now ? until : null };
}

/**
 * Judges a report as it is filed
 * @param {{ reporterId: BigInt, crowd: number, friendIds: BigInt[], verified?: boolean }} report Of a target who may be verified
 * @param {{ filedToday: number, counting: { reporterId: BigInt, friendIds: BigInt[] }[], restriction: Object }} known
 *     How many the reporter has filed since dayStart (for the game's own, about this target), the players' reports of
 *     this target that still count, and the target's restriction stat
 * @param {number} now In milliseconds
 * @returns {{ accepted: boolean, reportsLeft: number, strike: boolean, strikes: number, until: number | null }}
 *     Whether it is to be kept, how many the reporter has left today, whether it made a strike (which uses up every
 *     report that counts, this one too), and what the target's restriction then is, as readRestriction says it
 */
function judge(report, { filedToday, counting, restriction }, now) {
    const standing = readRestriction(restriction, now);

    if (report.reporterId === GAME_REPORTER)
        return { accepted: filedToday < AUTOMATIC_A_DAY, reportsLeft: 0, strike: false, ...standing };

    const reportsLeft = Math.max(0, REPORTS_A_DAY - filedToday);
    const isRepeat = counting.some((other) => other.reporterId === report.reporterId);
    if (isRepeat || reportsLeft === 0) return { accepted: false, reportsLeft, strike: false, ...standing };

    const strike = standing.until === null && countVoices([...counting, report]) >= voicesNeeded(report.crowd, report.verified);
    if (!strike) return { accepted: true, reportsLeft: reportsLeft - 1, strike, ...standing };

    const strikes = standing.strikes + 1;
    const seconds = STRIKE_SECONDS[Math.min(strikes, STRIKE_SECONDS.length) - 1];
    return { accepted: true, reportsLeft: reportsLeft - 1, strike, strikes, until: Math.floor(now / 1000) + seconds };
}

module.exports = {
    REASONS,
    REPORTS_A_DAY,
    GAME_REPORTER,
    AUTOMATIC_A_DAY,
    dayStart,
    weekOf,
    weekStart,
    countsSince,
    voicesNeeded,
    countVoices,
    readRestriction,
    judge,
};