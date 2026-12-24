const { Router } = require('express');
const { REPORT_MODELS_BY_SLUG, reportRules } = require('database');
const { sendAccountChanged } = require('../lib/communication');

const reportsRouter = Router();

const { REASONS } = reportRules;
const GAME_REPORTER = String(reportRules.GAME_REPORTER);
const MAX_DETAIL_LENGTH = 200;
const MAX_JOB_ID_LENGTH = 64;
const MAX_CROWD = 1000000;
// The most friends Roblox lets anybody have
const MAX_FRIENDS = 1000;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

const isRobloxId = (value) => /^\d{1,19}$/.test(String(value ?? '')) && BigInt(value) > 0n;

// Player reports are kept per game (REPORT_MODELS_BY_SLUG); other games get a 404
reportsRouter.use((req, res, next) => {
    req.reports = REPORT_MODELS_BY_SLUG[req.gameSlug];
    if (!req.reports)
        return res.status(404).json({ error: 'Not found' });

    next();
});

// What is wrong with a report's body, or null
function findProblem({ reporterId, targetId, reason, automatic = false, detail, jobId, crowd, friendIds = [], verified = false }) {
    if (typeof verified !== 'boolean') return 'verified must be true or false';
    if (typeof automatic !== 'boolean') return 'automatic must be true or false';
    if (automatic ? String(reporterId) !== GAME_REPORTER : !isRobloxId(reporterId))
        return `reporterId must be a Roblox user ID, or "${GAME_REPORTER}" with automatic`;
    if (!isRobloxId(targetId)) return 'targetId must be a Roblox user ID';
    if (String(reporterId) === String(targetId)) return 'Nobody can report themselves';
    if (!REASONS.includes(reason)) return `reason must be one of ${REASONS.join(', ')}`;
    if (detail != null && (!automatic || typeof detail !== 'string' || detail.length > MAX_DETAIL_LENGTH))
        return `detail goes with automatic, and must be a string of at most ${MAX_DETAIL_LENGTH} characters`;
    if (typeof jobId !== 'string' || jobId.length > MAX_JOB_ID_LENGTH)
        return `jobId must be a string of at most ${MAX_JOB_ID_LENGTH} characters`;
    if (!Number.isInteger(crowd) || crowd < 0 || crowd > MAX_CROWD) return `crowd must be an integer from 0 to ${MAX_CROWD}`;
    if (!Array.isArray(friendIds) || friendIds.length > MAX_FRIENDS || !friendIds.every(isRobloxId))
        return `friendIds must be at most ${MAX_FRIENDS} Roblox user IDs`;
    return null;
}

// Tells the server a restricted player is in, which may not be the one that filed the report. In the background: the
// strike stands whether or not they hear, and any server reads it as the player next joins
function tellServers(req, targetId) {
    const robloxUniverseId = req.headers['x-roblox-universe-id'];
    const robloxOpenCloudApiKey = req.headers['x-roblox-open-cloud-api-key'];
    if (!robloxUniverseId || !robloxOpenCloudApiKey) return;

    sendAccountChanged({ robloxUniverseId, robloxOpenCloudApiKey }, targetId)
        .catch((err) => console.error(`[reports] Live servers weren't told of ${targetId}'s strike:`, err.message));
}

/**
 * @swagger
 * components:
 *   schemas:
 *     Report:
 *       type: object
 *       properties:
 *         id: { type: string }
 *         reporterId: { type: string, description: "Roblox user ID, or 0 for an entry of the game's own" }
 *         targetId: { type: string, description: Roblox user ID }
 *         reason: { type: string, enum: [Cheating, Tools, Commands, Blocking] }
 *         detail: { type: string, nullable: true, description: What the game's own entry says it saw }
 *         jobId: { type: string }
 *         crowd: { type: integer }
 *         createdAt: { type: string }
 *         countedAt: { type: string, nullable: true, description: "When it was used up, by a strike or by the dashboard clearing the restriction" }
 */

/**
 * @swagger
 * /reports:
 *   post:
 *     summary: Report a player to the calling game
 *     description: >
 *       Troll Tower's. Keeps the report, and gives its target a strike once enough separate players have reported them
 *       within the hour, by the rules in shared/database/lib/reportRules.js. A strike sets their `restriction` stat and
 *       tells every live server with ACCOUNT_CHANGED; the caller has it in the answer already. A report that isn't
 *       accepted (they have none left today, or their last of this player still counts) changes nothing. The game's own
 *       entries, with `automatic`, are kept to be read (10 a day about one player) and never count.
 *     tags: [Reports]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [reporterId, targetId, reason, jobId, crowd]
 *             properties:
 *               reporterId: { type: string, description: "Roblox user ID, or 0 with automatic" }
 *               targetId: { type: string }
 *               reason: { type: string, enum: [Cheating, Tools, Commands, Blocking] }
 *               jobId: { type: string, description: The server it is filed in (game.JobId) }
 *               crowd: { type: integer, description: How many players could have reported them }
 *               friendIds: { type: array, maxItems: 1000, items: { type: string }, description: "The reporter's friends who might report them too: friends count as one" }
 *               verified: { type: boolean, default: false, description: "Whether the target has Roblox's verified badge: a strike then takes 5 times as many" }
 *               automatic: { type: boolean, default: false, description: Whether the game itself files it }
 *               detail: { type: string, maxLength: 200, description: "With automatic, what the game saw" }
 *     responses:
 *       200:
 *         description: What became of it
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 accepted: { type: boolean, description: Whether it was kept }
 *                 reportsLeft: { type: integer, description: "How many the reporter has left today (UTC); 0 with automatic" }
 *                 strike: { type: boolean, description: Whether it gave its target a strike }
 *                 strikes: { type: integer, description: The target's strikes this week }
 *                 until: { type: integer, nullable: true, description: "Unix seconds when the target stops being restricted; null if they aren't" }
 *       400: { description: Invalid body }
 *       404: { description: The game has no player reports }
 */
reportsRouter.post('/', async (req, res) => {
    const body = req.body ?? {};
    const problem = findProblem(body);
    if (problem) return res.status(400).json({ error: problem });

    const { reporterId, targetId, reason, detail, jobId, crowd, friendIds, verified } = body;
    const verdict = await req.reports.file({ reporterId, targetId, reason, detail, jobId, crowd, friendIds, verified });
    res.json(verdict);

    if (verdict.strike) tellServers(req, String(targetId));
});

/**
 * @swagger
 * /reports:
 *   get:
 *     summary: The newest reports of the calling game's players
 *     tags: [Reports]
 *     parameters:
 *       - { in: query, name: targetId, schema: { type: string }, description: Only those of this player }
 *       - { in: query, name: reporterId, schema: { type: string }, description: "Only those by this player, or 0 for the game's own" }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 50 } }
 *     responses:
 *       200:
 *         description: The reports, newest first
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 reports: { type: array, items: { $ref: '#/components/schemas/Report' } }
 *                 reportsLeft: { type: integer, description: "With a player's reporterId, how many they have left today (UTC)" }
 *       400: { description: Invalid query }
 *       404: { description: The game has no player reports }
 */
reportsRouter.get('/', async (req, res) => {
    const { targetId, reporterId } = req.query;
    const limit = Number(req.query.limit ?? DEFAULT_LIMIT);

    if (targetId !== undefined && !isRobloxId(targetId))
        return res.status(400).json({ error: 'targetId must be a Roblox user ID' });

    if (reporterId !== undefined && reporterId !== GAME_REPORTER && !isRobloxId(reporterId))
        return res.status(400).json({ error: `reporterId must be a Roblox user ID, or ${GAME_REPORTER}` });

    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT)
        return res.status(400).json({ error: `limit must be an integer from 1 to ${MAX_LIMIT}` });

    const [reports, reportsLeft] = await Promise.all([
        req.reports.list({ targetId, reporterId, take: limit }),
        isRobloxId(reporterId) ? req.reports.reportsLeft(reporterId) : undefined,
    ]);
    res.json({ reports, reportsLeft });
});

module.exports = reportsRouter;
