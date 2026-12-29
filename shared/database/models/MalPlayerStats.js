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
    'powerLaunches',
    'timeRewards',
    'world',
    'house',
    'houseBest',
];
// Kept as a BigNumber's "Layer;Exponent" text (the game's Services/Core/Numbers). A game build still sending a
// plain number (its SAVE_BIG_NUMBERS flag off) has it kept as its text, which the game reads back as well. Those
// inside `house` are always sent as text
const BIG_FIELDS = ['coins', 'stardust'];
// The game's leaderboards, World 1's and World 2's: the stat each ranks players by, which has an index of its own
const BOARDS = { altitude: 'bestAltitude', house: 'houseBest' };
// What each place on World 1's carries: the figure it is ranked by, and what the game draws beside it
const BOARD_FIELDS = { robloxId: true, bestAltitude: true, bestRocket: true, rebirths: true };
// World 2's, whose rocket is in the save it keeps apart
const HOUSE_BOARD_FIELDS = { robloxId: true, houseBest: true, house: true };

// The save with each big field that came as a number turned into its text
function textBig(data = {}) {
    const out = { ...data };
    for (const field of BIG_FIELDS)
        if (typeof out[field] === 'number') out[field] = String(out[field]);
    return out;
}

const leaderboards = { boards: BOARDS, boardFields: BOARD_FIELDS };

class MalPlayerStats extends createPlayerStatsModel('malPlayerStats', STAT_FIELDS, leaderboards) {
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

    // World 2's places carry the best rocket owned there, taken out of the save rather than sending all of it
    static async top(field, limit) {
        if (field !== BOARDS.house) return super.top(field, limit);

        const rows = await super.top(field, limit, HOUSE_BOARD_FIELDS);
        return rows.map(({ house, ...place }) => ({ ...place, bestRocket: house.bestRocket }));
    }
}

module.exports = { MalPlayerStats, STAT_FIELDS, BIG_FIELDS };
