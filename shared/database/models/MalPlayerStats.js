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
// The game's leaderboards: the stat each ranks players by, which has an index of its own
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
}

module.exports = { MalPlayerStats, STAT_FIELDS, BIG_FIELDS };
