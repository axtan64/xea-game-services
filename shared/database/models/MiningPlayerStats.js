const { createPlayerStatsModel } = require('./typedStats');

const STAT_FIELDS = ['level', 'gold', 'gems', 'unobtanium', 'highestLevel', 'progress', 'progressLevel', 'totalBlocksMined', 'heroIndex', 'heroLevels', 'heroUpgrades', 'lifetimeDamage', 'timePlayed', 'achievementLevels', 'settings', 'objectivesCompleted', 'mealsEaten', 'lastMealEatenAt', 'pendingUnobtanium', 'lifetimeUnobtanium', 'lifeLength', 'ascensionCount', 'levelToken', 'boardUpgrades', 'ownedProducts', 'upgradeTree', 'unlockedAreas', 'hasVisitedMiningArea', 'seenTutorials', 'cube', 'lifetimeCube', 'megaCubesCollected'];
// Kept as a BigNumber's "Layer;Exponent" text (the game's NumberService)
const BIG_FIELDS = ['gold', 'gems', 'unobtanium', 'totalBlocksMined', 'lifetimeDamage', 'pendingUnobtanium', 'lifetimeUnobtanium', 'cube', 'lifetimeCube', 'megaCubesCollected'];
const MiningPlayerStats = createPlayerStatsModel('miningPlayerStats', STAT_FIELDS);

module.exports = { MiningPlayerStats, STAT_FIELDS, BIG_FIELDS };
