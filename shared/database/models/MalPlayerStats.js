const { createPlayerStatsModel } = require('./typedStats');

const STAT_FIELDS = ['timePlayed', 'settings', 'seen', 'ownedProducts'];
const MalPlayerStats = createPlayerStatsModel('malPlayerStats', STAT_FIELDS);

module.exports = { MalPlayerStats, STAT_FIELDS };