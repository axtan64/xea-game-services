const { createPlayerStatsModel } = require('./typedStats');

const STAT_FIELDS = ['timePlayed', 'wins', 'streak', 'streakDay', 'ownedProducts'];

const TrollPlayerStats = createPlayerStatsModel('trollPlayerStats', STAT_FIELDS);

module.exports = { TrollPlayerStats, STAT_FIELDS };