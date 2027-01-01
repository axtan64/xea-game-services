const { Router } = require('express');
const { periods } = require('database');

const leaderboardsRouter = Router();

// How many places a board shows, unless fewer are asked for
const LEADERBOARD_SIZE = 25;
// How many players' places one request may ask for: each is an indexed count a board
const MAX_RANKED_USERS = 50;

// How many places were asked for, within what a board shows
function readLimit(value) {
    const asked = Number(value ?? LEADERBOARD_SIZE);
    return Number.isInteger(asked) ? Math.min(Math.max(asked, 1), LEADERBOARD_SIZE) : LEADERBOARD_SIZE;
}

// The user IDs in a comma-separated list, each once, or null if there are too many or they aren't IDs
function readUserIds(value) {
    const ids = String(value ?? '').split(',').filter((id) => id.length > 0);
    return ids.length <= MAX_RANKED_USERS && ids.every((id) => /^\d{1,18}$/.test(id)) ? [...new Set(ids.map((id) => String(BigInt(id))))] : null;
}

// The calling game's boards, { [board]: ranked stat }, from its stats model (MalPlayerStats.BOARDS). A game whose
// boards rank something else has routes of its own (Clean Up The City's are /slots/leaderboards)
function boardsOf(req, res) {
    const boards = req.stats.Model.BOARDS;
    if (!boards) {
        res.status(404).json({ error: `${req.gameSlug} has no player leaderboards` });
        return null;
    }
    return Object.entries(boards);
}

/**
 * @swagger
 * /leaderboards:
 *   get:
 *     summary: The calling game's player leaderboards
 *     description: For each board of the game (Merge and Launch has altitude, the highest a player's rockets have ever reached, and house, the same in its World 2; Troll Tower has wins and playtime), the players with the most of its stat, most first, ties to the lower user ID. Declared before /{userId}, which would take the path otherwise.
 *     tags: [Users]
 *     parameters:
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 25 }, description: Places on each board }
 *     responses:
 *       200:
 *         description: The boards, best first
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               additionalProperties: { type: array, items: { type: object, properties: { robloxId: { type: string } } } }
 *       404: { description: The game has no player leaderboards }
 */
leaderboardsRouter.get('/', async (req, res) => {
    const boards = boardsOf(req, res);
    if (!boards) return;

    const limit = readLimit(req.query.limit);
    const lists = await Promise.all(boards.map(async ([board, field]) => [board, await req.stats.Model.top(field, limit)]));
    res.json(Object.fromEntries(lists));
});

/**
 * @swagger
 * /leaderboards/ranks:
 *   get:
 *     summary: Where some players stand on the calling game's leaderboards
 *     description: For each player, their place on each board among every player (1 for the top), or null for a board they aren't on. Each place is one indexed count.
 *     tags: [Users]
 *     parameters:
 *       - { in: query, name: userIds, required: true, schema: { type: string }, description: "Roblox user IDs, comma separated, at most 50" }
 *     responses:
 *       200:
 *         description: Each player's places, by user ID
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ranks: { type: object, additionalProperties: { type: object, additionalProperties: { type: integer, nullable: true } } }
 *       400: { description: userIds is missing, too long, or not user IDs }
 *       404: { description: The game has no player leaderboards }
 */
leaderboardsRouter.get('/ranks', async (req, res) => {
    const boards = boardsOf(req, res);
    if (!boards) return;

    const ids = String(req.query.userIds ?? '').split(',').filter((id) => id.length > 0);
    if (ids.length === 0 || ids.length > MAX_RANKED_USERS || !ids.every((id) => /^\d{1,19}$/.test(id)))
        return res.status(400).json({ error: `userIds must be 1 to ${MAX_RANKED_USERS} comma-separated Roblox user IDs` });

    const unique = [...new Set(ids)];
    const places = await Promise.all(unique.map(async (id) => {
        const ranks = await Promise.all(boards.map(async ([board, field]) => [board, await req.stats.Model.rank(field, id)]));
        return [id, Object.fromEntries(ranks)];
    }));

    res.json({ ranks: Object.fromEntries(places) });
});

/**
 * @swagger
 * /leaderboards/{board}/{period}:
 *   get:
 *     summary: One of the calling game's leaderboards over a period
 *     description: >
 *       Troll Tower's, whose boards are `wins`, `playtime` (seconds), and `times` and `timesEasy` (the fastest climbs of its hard and of its easy tower, in milliseconds). The top places, and where the players given stand, in
 *       one answer. A day begins at midnight UTC, a week on Monday and a month on its first; those are worked out once a
 *       minute at most.
 *     tags: [Users]
 *     parameters:
 *       - { in: path, name: board, required: true, schema: { type: string, enum: [wins, playtime, times, timesEasy] } }
 *       - { in: path, name: period, required: true, schema: { type: string, enum: [day, week, month, all] } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 25 } }
 *       - { in: query, name: userIds, schema: { type: string }, description: "Roblox user IDs, comma separated, at most 50" }
 *     responses:
 *       200:
 *         description: The board
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 top: { type: array, items: { type: object, properties: { robloxId: { type: string }, amount: { type: integer }, streak: { type: integer }, streakDay: { type: integer } } } }
 *                 places: { type: object, description: "By user ID, those who have a place", additionalProperties: { type: object, properties: { rank: { type: integer }, amount: { type: integer } } } }
 *       400: { description: userIds is too long, or not user IDs }
 *       404: { description: The game has no such leaderboard }
 */
leaderboardsRouter.get('/:board/:period', async (req, res) => {
    const { board, period } = req.params;
    const { Model } = req.stats;
    if (!Model.hasBoard?.(board) || !periods.PERIODS.includes(period))
        return res.status(404).json({ error: `${req.gameSlug} has no leaderboard ${board} over ${period}` });

    const userIds = readUserIds(req.query.userIds);
    if (!userIds)
        return res.status(400).json({ error: `userIds must be at most ${MAX_RANKED_USERS} comma-separated Roblox user IDs` });

    res.json(await Model.readBoard(board, period, { limit: readLimit(req.query.limit), userIds }));
});

module.exports = leaderboardsRouter;