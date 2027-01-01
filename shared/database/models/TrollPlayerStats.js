const { getClient } = require('../client');
const { createPlayerStatsModel } = require('./typedStats');
const TrollDay = require('./TrollDay');

const STAT_FIELDS = [
    'timePlayed',
    'wins',
    'streak',
    'streakDay',
    'ownedProducts',
    'settings',
    'tools',
    'toolbar',
    'boxes',
    'daily',
    'socialTasks',
    'friendDay',
    'trials',
    'restriction',
    'bestTime',
    'winDay',
    'dayRun',
    'bestTimeEasy',
    'dayRunEasy',
    'easyWins',
];
// The stats only this backend writes (models/TrollReport.js, and the dashboard): a save from the game leaves them as
// they are (services/users/api/user.js)
const BACKEND_FIELDS = ['restriction'];
// The leaderboards: the stat each ranks players by, which has an index of its own. The fastest climbs are only in TrollDay, for every
// period (TrollDay.RUNS)
const BOARDS = { wins: 'wins', playtime: 'timePlayed' };
// What each place carries beside what it is ranked by: the streak the game draws after a name
const BOARD_FIELDS = { robloxId: true, wins: true, timePlayed: true, streak: true, streakDay: true };

const leaderboards = { boards: BOARDS, boardFields: BOARD_FIELDS };

class TrollPlayerStats extends createPlayerStatsModel('trollPlayerStats', STAT_FIELDS, leaderboards) {
    // A save from the game, which also adds what is new in it to that player's day
    static async upsert(robloxId, data) {
        // Never worth losing the save itself
        await TrollDay.noteSave(robloxId, data)
            .catch((err) => console.error(`[troll] ${robloxId}'s day wasn't counted:`, err.message));
        for (const { stat, column } of Object.values(TrollDay.RUNS)) {
            await TrollDay.noteRun(robloxId, column, data[stat])
                .catch((err) => console.error(`[troll] ${robloxId}'s ${stat} wasn't counted:`, err.message));
        }
        return super.upsert(robloxId, data);
    }

    static async delete(robloxId) {
        await TrollDay.forget(robloxId);
        return super.delete(robloxId);
    }

    static hasBoard(board) {
        return Object.hasOwn(BOARDS, board) || Object.hasOwn(TrollDay.RUNS, board);
    }

    /**
     * One leaderboard over one period, and where some players stand on it
     * @param {string} board One that hasBoard has
     * @param {string} period One of lib/periods PERIODS
     * @param {{ limit: number, userIds: string[] }} wanted
     * @returns {Promise<{ top: Object[], places: Object<string, { rank: number, amount: number }> }>} The top places, best
     *     first: [{ robloxId, amount, streak, streakDay }], and by user ID the place of each who has one
     */
    static async readBoard(board, period, { limit, userIds }) {
        const field = BOARDS[board] ?? TrollDay.RUNS[board].column;
        if (period === 'all' && BOARDS[board]) return TrollPlayerStats.#readAllTime(field, limit, userIds);

        const { places, rankOf } = await TrollDay.readRanking(field, period);
        const top = places.slice(0, limit);
        const rows = await getClient().trollPlayerStats.findMany({
            where: { robloxId: { in: top.map((place) => place.robloxId) } },
            select: { robloxId: true, streak: true, streakDay: true },
        });
        const rowOf = new Map(rows.map((row) => [String(row.robloxId), row]));
        const standing = userIds.filter((id) => rankOf.has(id)).map((id) => [id, { rank: rankOf.get(id), amount: places[rankOf.get(id) - 1].amount }]);
        return {
            top: top.map(({ robloxId, amount }) => {
                const { streak = 0, streakDay = 0 } = rowOf.get(String(robloxId)) ?? {};
                return { robloxId, amount, streak, streakDay };
            }),
            places: Object.fromEntries(standing),
        };
    }

    static async #readAllTime(field, limit, userIds) {
        const [top, ranks, mine] = await Promise.all([
            super.top(field, limit),
            Promise.all(userIds.map((id) => super.rank(field, id))),
            getClient().trollPlayerStats.findMany({
                where: { robloxId: { in: userIds.map(BigInt) } },
                select: { robloxId: true, [field]: true },
            }),
        ]);
        const amountOf = new Map(mine.map((row) => [String(row.robloxId), row[field]]));
        const standing = userIds.map((id, index) => [id, { rank: ranks[index], amount: amountOf.get(id) }]);
        return {
            top: top.map((row) => ({ robloxId: row.robloxId, amount: row[field], streak: row.streak, streakDay: row.streakDay })),
            places: Object.fromEntries(standing.filter(([, place]) => place.rank !== null)),
        };
    }
}

module.exports = { TrollPlayerStats, STAT_FIELDS, BACKEND_FIELDS };
