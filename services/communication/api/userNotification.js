const { Router } = require('express');
const { sendUserNotification } = require('../lib/userNotifications');

const userNotificationRouter = Router();

// A notification string's asset ID, or the GUID older ones have
const MESSAGE_ID_PATTERN = /^[0-9A-Za-z-]{1,64}$/;
const PARAMETER_NAME_PATTERN = /^[0-9A-Za-z_-]{1,64}$/;

/**
 * @swagger
 * /user-notification:
 *   post:
 *     summary: Send a player a Roblox notification from the game
 *     description: >
 *       Sends one of the game's notification strings (made on Creator Dashboard > Engagement > Notifications) through
 *       Open Cloud. Roblox delivers it only to a player who allowed the game's notifications, at most one a day each.
 *       The game's Open Cloud key needs the user notification write permission.
 *     tags: [UserNotification]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [userId, messageId]
 *             properties:
 *               userId: { type: string, description: Roblox user ID }
 *               messageId: { type: string, description: The notification string's asset ID }
 *               parameters:
 *                 type: object
 *                 additionalProperties: { type: string }
 *                 description: What the string's {parameters} say
 *               category: { type: string, description: What Roblox's notification analytics group it under }
 *     responses:
 *       204: { description: Roblox took it }
 *       400: { description: Invalid body, or the game has no Open Cloud config }
 *       502: { description: Roblox refused it or couldn't be reached, its status in robloxStatus }
 */
userNotificationRouter.post('/', async (req, res) => {
    const { userId, messageId, parameters, category } = req.body ?? {};
    const universeId = req.headers['x-roblox-universe-id'];
    const apiKey = req.headers['x-roblox-open-cloud-api-key'];

    if (!universeId || !apiKey)
        return res.status(400).json({ error: 'This game has no Open Cloud configuration - set robloxUniverseId/robloxOpenCloudApiKey on its Game row' });

    if (!/^\d{1,19}$/.test(String(userId ?? '')))
        return res.status(400).json({ error: 'userId must be a Roblox user ID' });

    if (!MESSAGE_ID_PATTERN.test(String(messageId ?? '')))
        return res.status(400).json({ error: 'messageId must be a notification string\'s ID' });

    if (parameters != null) {
        const isValid = typeof parameters === 'object' && !Array.isArray(parameters)
            && Object.entries(parameters).every(([name, value]) => PARAMETER_NAME_PATTERN.test(name) && typeof value === 'string');
        if (!isValid)
            return res.status(400).json({ error: 'parameters must be an object of strings' });
    }

    if (category != null && typeof category !== 'string')
        return res.status(400).json({ error: 'category must be a string' });

    try {
        await sendUserNotification(universeId, apiKey, { userId: String(userId), messageId: String(messageId), parameters, category });
        res.status(204).send();
    } catch (err) {
        // A player who never allowed them is the usual refusal, so the caller decides what is worth logging
        res.status(502).json({ error: 'Roblox did not take the notification', detail: err.message, robloxStatus: err.status ?? null });
    }
});

module.exports = userNotificationRouter;
