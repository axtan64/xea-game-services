const { Router } = require('express');
const { CutcPlayerStats, CutcSaveSlot, Game, Purchase } = require('database');
const { canSeeGame, visibleGameIds, visibleGames } = require('../lib/access');
const { describePurchase, purchasePeople } = require('../lib/describe');
const { LIVE_WITHIN_MS, describeGame } = require('../lib/games');
const { getProfiles } = require('../lib/roblox');
const { totals } = require('./purchases');

const overviewRouter = Router();

const RECENT = 8;

// The home page, of the games the signed-in person may see: each game and whether it can publish messages, Clean Up
// The City's players and live cities (null to someone who can't see it), and sales across those games
overviewRouter.get('/', async (req, res) => {
    const allGames = await Game.findAll();
    const games = visibleGames(req.access, allGames);
    const gameIds = visibleGameIds(req.access, allGames);
    const seesCities = canSeeGame(req.access, 'cutc');

    const [players, live, sums, recent] = await Promise.all([
        seesCities ? CutcPlayerStats.count() : null,
        seesCities ? CutcSaveSlot.live(LIVE_WITHIN_MS) : [],
        totals(gameIds),
        Purchase.recent({ gameId: gameIds, take: RECENT }),
    ]);
    const people = await getProfiles(purchasePeople(recent));

    res.json({
        games: games.map(describeGame).sort((a, b) => a.name.localeCompare(b.name)),
        cutc: seesCities ? {
            players,
            liveCities: live.length,
            playersInCities: live.reduce((sum, slot) => sum + slot.playerCount, 0),
        } : null,
        totals: sums,
        recent: recent.map((purchase) => describePurchase(purchase, people)),
    });
});

module.exports = overviewRouter;