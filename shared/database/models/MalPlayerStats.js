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
    'stellarifies',
    'starChart',
    'stellarAltitude',
    'supernovas',
    'supernovaAltitude',
    'stellarGain',
    'runAltitude',
    'bestAltitude',
    'bestRocket',
    'bossDamage',
    'bossesBeaten',
    'pickedSite',
    'skyIndex',
    'indexClaimed',
    'quests',
    'giftAt',
    'potionUntil',
    'timedBoosts',
    'launches',
    'dailySpin',
    'socialTasks',
    'megaPacks',
    'timeRewards',
];
// Kept as a BigNumber's "Layer;Exponent" text (the game's Services/Core/Numbers). A game build still sending a
// plain number (its SAVE_BIG_NUMBERS flag off) has it kept as its text, which the game reads back as well
const BIG_FIELDS = ['coins', 'stardust'];
// The stats the game's leaderboards may rank players by, each with an index of its own
const RANKED_FIELDS = ['bestAltitude'];
// The game's boards, by the name the leaderboards routes answer under (services/users/api/leaderboards.js)
const BOARDS = { altitude: 'bestAltitude' };
// What each place on a board carries: the figure it is ranked by, and what the game draws beside it
const BOARD_FIELDS = { robloxId: true, bestAltitude: true, bestRocket: true, rebirths: true };

// The save with each big field that came as a number turned into its text
function textBig(data = {}) {
    const out = { ...data };
    for (const field of BIG_FIELDS)
        if (typeof out[field] === 'number') out[field] = String(out[field]);
    return out;
}

class MalPlayerStats extends createPlayerStatsModel('malPlayerStats', STAT_FIELDS) {
    static create(robloxId, data) {
        return super.create(robloxId, textBig(data));
    }

    static upsert(robloxId, data) {
        return super.upsert(robloxId, textBig(data));
    }

    static update(robloxId, data) {
        return super.update(robloxId, textBig(data));
    }

    static updateQuietly(robloxId, data) {
        return super.updateQuietly(robloxId, textBig(data));
    }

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

module.exports = { MalPlayerStats, STAT_FIELDS, BIG_FIELDS, RANKED_FIELDS };
