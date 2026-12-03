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
const MalPlayerStats = createPlayerStatsModel('malPlayerStats', STAT_FIELDS);

module.exports = { MalPlayerStats, STAT_FIELDS };