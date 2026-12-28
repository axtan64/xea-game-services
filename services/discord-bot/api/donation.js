const { Router } = require('express');
const { sendChannelEmbed } = require('../lib/channelSend');
const { buildDonationEmbed } = require('../lib/embeds');

const isUserId = (id) => /^[1-9]\d{0,18}$/.test(String(id));
// Roblox's own rule for usernames, so that nothing in one can be read as Discord's markdown
const isUsername = (name) => typeof name === 'string' && /^\w{1,20}$/.test(name);

/**
 * @param {import('../model/Bot.js')} bot
 */
module.exports = (bot) => {
    const donationRouter = Router();
    const CHANNEL_ID = process.env.DONATION_CHANNEL_ID;

    /**
     * @swagger
     * /donation:
     *   post:
     *     summary: Log Robux that one player sent to another
     *     description: Posts an embed to the donations Discord channel when a player has sent another Robux in a game (Roblox's Robux transfers). For any game - which one it was is read from the gateway's X-Game-Slug header.
     *     tags:
     *       - Donation
     *     requestBody:
     *       required: true
     *       content:
     *         application/json:
     *           schema:
     *             type: object
     *             required:
     *               - donatorId
     *               - donatorName
     *               - recipientId
     *               - recipientName
     *               - robux
     *             properties:
     *               donatorId:
     *                 type: string
     *               donatorName:
     *                 type: string
     *                 description: Their username, not their display name
     *               recipientId:
     *                 type: string
     *               recipientName:
     *                 type: string
     *                 description: Their username, not their display name
     *               robux:
     *                 type: integer
     *                 description: What was sent, before the game's share
     *     responses:
     *       200:
     *         description: Embed sent successfully
     *       400:
     *         description: Missing or invalid fields
     *       500:
     *         description: DONATION_CHANNEL_ID is not configured
     *       502:
     *         description: Failed to deliver the Discord embed
     */
    donationRouter.post('/', async (req, res) => {
        const { donatorId, donatorName, recipientId, recipientName, robux } = req.body ?? {};

        if (!CHANNEL_ID)
            return res.status(500).json({ error: 'DONATION_CHANNEL_ID is not configured' });

        if (!isUserId(donatorId) || !isUsername(donatorName) || !isUserId(recipientId) || !isUsername(recipientName) || !Number.isInteger(robux) || robux < 1)
            return res.status(400).json({ error: 'donatorId, donatorName, recipientId, recipientName (user ids and usernames), and robux (a whole number over 0) are required' });

        try {
            const gameSlug = req.headers['x-game-slug'];
            const embed = await buildDonationEmbed({ donatorId, donatorName, recipientId, recipientName, robux, gameSlug });
            await sendChannelEmbed(bot.client, CHANNEL_ID, embed);
            res.json({ success: true });
        } catch (err) {
            console.error('Error sending donation embed:', err);
            res.status(502).json({ error: 'Failed to deliver Discord embed' });
        }
    });

    return donationRouter;
};