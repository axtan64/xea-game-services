const { getClient } = require('../client');
const { createPlayerStatsModel } = require('./typedStats');

const STAT_FIELDS = [
    'timePlayed',
    'settings',
    'seen',
    'ownedProducts',
    'coins',
    'hangar',
    'upgrades',
    'buildCount',
    'stardust',
    'rebirths',
    'runAltitude',
    'bestAltitude',
    'bestRocket',
    'bossDamage',
    'skyIndex',
    'indexClaimed',
    'quests',
    'giftAt',
    'potionUntil',
    'launches',
];
// The stats the game's leaderboards may rank players by, each with an index of its own
const RANKED_FIELDS = ['bestAltitude'];
// The game's boards, by the name the leaderboards routes answer under (services/users/api/leaderboards.js)
const BOARDS = { altitude: 'bestAltitude' };
// What each place on a board carries: the figure it is ranked by, and what the game draws beside it
const BOARD_FIELDS = { robloxId: true, bestAltitude: true, bestRocket: true, rebirths: true };

class MalPlayerStats extends createPlayerStatsModel('malPlayerStats', STAT_FIELDS) {
    // The players with the most of a ranked stat, most first: [{ robloxId, bestAltitude, bestRocket, rebirths }]
    static top(field, limit) {
        if (!RANKED_FIELDS.includes(field))
            throw new Error(`${field} is not a ranked stat`);

        return getClient().malPlayerStats.findMany({
            where: { [field]: { gt: 0 } },
            orderBy: [{ [field]: 'desc' }, { robloxId: 'asc' }],
            take: limit,
            select: BOARD_FIELDS,
        });
    }

    // Where a player stands on a ranked stat's board, 1 for the top (ties go to the lower id, as in top), or null
    // with none of it. One count over the stat's index of the players above them
    static async rank(field, robloxId) {
        if (!RANKED_FIELDS.includes(field))
            throw new Error(`${field} is not a ranked stat`);

        const client = getClient();
        const id = BigInt(robloxId);
        const row = await client.malPlayerStats.findUnique({ where: { robloxId: id }, select: { [field]: true } });
        const mine = row?.[field] ?? 0;
        if (!(mine > 0)) return null;

        const above = await client.malPlayerStats.count({
            where: { OR: [{ [field]: { gt: mine } }, { [field]: mine, robloxId: { lt: id } }] },
        });
        return above + 1;
    }
}

MalPlayerStats.BOARDS = BOARDS;

module.exports = { MalPlayerStats, STAT_FIELDS, RANKED_FIELDS };
