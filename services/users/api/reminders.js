const { Router } = require('express');
const { PlayerReminder } = require('database');

const remindersRouter = Router();

const isRobloxId = (value) => /^\d{1,19}$/.test(String(value ?? '')) && BigInt(value) > 0n;

const MESSAGE_ID_PATTERN = /^[0-9A-Za-z-]{1,64}$/;
const PARAMETER_NAME_PATTERN = /^[0-9A-Za-z_-]{1,64}$/;
const MAX_PARAMETERS = 8;
const MAX_PARAMETER_LENGTH = 64;
const MAX_CATEGORY_LENGTH = 64;
// From a minute to a month from now
const MIN_SECONDS = 60;
const MAX_SECONDS = 30 * 24 * 60 * 60;

const areParameters = (value) => typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length <= MAX_PARAMETERS
    && Object.entries(value).every(([name, text]) => PARAMETER_NAME_PATTERN.test(name)
        && typeof text === 'string' && text.length <= MAX_PARAMETER_LENGTH);

remindersRouter.param('userId', (req, res, next, userId) => {
    if (!isRobloxId(userId))
        return res.status(400).json({ error: 'userId must be a Roblox user ID' });

    next();
});

/**
 * @swagger
 * /reminders/{userId}:
 *   put:
 *     summary: Remind a player who has left to come back
 *     description: >
 *       Sends them one of the calling game's Roblox notification strings once `seconds` have passed, unless the
 *       reminder is deleted first. A player has one at a time: this replaces any they had. Roblox delivers it only
 *       to a player who allowed the game's notifications, at most one a day, and it is tried once.
 *     tags: [Reminders]
 *     parameters:
 *       - { in: path, name: userId, required: true, schema: { type: string } }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [messageId, seconds]
 *             properties:
 *               messageId: { type: string, description: The notification string's asset ID on Creator Dashboard }
 *               seconds: { type: integer, minimum: 60, maximum: 2592000, description: How long from now }
 *               parameters:
 *                 type: object
 *                 additionalProperties: { type: string }
 *                 description: What the string's {parameters} say
 *               category: { type: string, description: What Roblox's notification analytics group it under }
 *     responses:
 *       204: { description: Set }
 *       400: { description: Invalid body }
 */
remindersRouter.put('/:userId', async (req, res) => {
    const { messageId, seconds, parameters, category } = req.body ?? {};

    if (!MESSAGE_ID_PATTERN.test(String(messageId ?? '')))
        return res.status(400).json({ error: 'messageId must be a notification string\'s ID' });

    if (!Number.isInteger(seconds) || seconds < MIN_SECONDS || seconds > MAX_SECONDS)
        return res.status(400).json({ error: `seconds must be an integer from ${MIN_SECONDS} to ${MAX_SECONDS}` });

    if (parameters != null && !areParameters(parameters))
        return res.status(400).json({ error: `parameters must be at most ${MAX_PARAMETERS} strings of at most ${MAX_PARAMETER_LENGTH} characters` });

    if (category != null && (typeof category !== 'string' || category.length > MAX_CATEGORY_LENGTH))
        return res.status(400).json({ error: `category must be a string of at most ${MAX_CATEGORY_LENGTH} characters` });

    await PlayerReminder.set({
        gameId: req.gameId,
        userId: req.params.userId,
        messageId: String(messageId),
        parameters,
        category,
        sendAt: new Date(Date.now() + seconds * 1000),
    });
    res.status(204).send();
});

/**
 * @swagger
 * /reminders/{userId}:
 *   delete:
 *     summary: Take back a player's reminder
 *     description: For a player who has come back to the calling game. Safe to repeat, and for a player with none.
 *     tags: [Reminders]
 *     parameters:
 *       - { in: path, name: userId, required: true, schema: { type: string } }
 *     responses:
 *       204: { description: They have none now }
 */
remindersRouter.delete('/:userId', async (req, res) => {
    await PlayerReminder.cancel(req.gameId, req.params.userId);
    res.status(204).send();
});

module.exports = remindersRouter;
