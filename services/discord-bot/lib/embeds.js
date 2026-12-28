const { Game } = require('database');
const { profileUrl, getAvatarThumbnailUrl } = require('./roblox');
const { formatRoleBullets } = require('./roles');
const {
    ROBUX: robuxEmoji,
    CAMERA_FLASH: cameraFlashEmoji,
    FLYING_MONEY: flyingMoneyEmoji,
    BANKNOTE: banknoteEmoji,
    MONEY_BAG: moneyBagEmoji,
    PENDING: pendingEmoji,
    BANK: bankEmoji,
} = require('../resources/emojis');

const COLOR_FUNDS = 0x52acff;

const ROBUX_TO_USD = 0.0038;

// Whose games these are, at the foot of a donation
const STUDIO = 'Axtan Studios';

/**
 * Get the Discord footer embed for a particular game (to be attached to the embed to differentiate games and whatnot)
 */
function gameFooter(gameSlug) {
    return gameSlug ? { footer: { text: `source: ${gameSlug} game` } } : {};
}

/**
 * The colour of the strip down one of a game's logs, as the dashboard's Games page sets it; its default if the game has
 * none of its own, or can't be read, so that a log is never lost for its colour
 * @param {string} log A key of Game.LOG_COLORS
 */
async function getLogColor(gameSlug, log) {
    let color = null;
    try {
        color = gameSlug ? (await Game.getBySlug(gameSlug))?.logColors?.[log] : null;
    } catch (err) {
        console.error(`Error reading ${gameSlug}'s log colours, using the default:`, err);
    }
    // Discord takes 0, black, for no colour at all
    return Number.parseInt((color ?? Game.LOG_COLORS[log]).slice(1), 16) || 1;
}

async function buildTrackEmbed({ userId, username, roles, gameSlug }) {
    const [thumbnailUrl, color] = await Promise.all([getAvatarThumbnailUrl(userId), getLogColor(gameSlug, 'join')]);

    return {
        title: `${cameraFlashEmoji} Notable Player Joined`,
        description: `[${username}](${profileUrl(userId)}) has joined the game!\n\n${formatRoleBullets(roles)}`,
        color,
        ...(thumbnailUrl && { thumbnail: { url: thumbnailUrl } }),
        ...gameFooter(gameSlug),
        timestamp: new Date().toISOString(),
    };
}

async function buildPurchaseEmbed({ userId, username, productName, robux, type, gameSlug }) {
    const [thumbnailUrl, color] = await Promise.all([getAvatarThumbnailUrl(userId), getLogColor(gameSlug, 'purchase')]);
    const usd = (robux * ROBUX_TO_USD).toFixed(2);

    return {
        title: `${flyingMoneyEmoji} ${type === 'devproduct' ? 'Dev Product Purchase' : 'Gamepass Purchase'}`,
        description: `[${username}](${profileUrl(userId)}) has purchased **${productName}** for ${robuxEmoji} **${robux.toLocaleString()}** (~$${usd})`,
        color,
        ...(thumbnailUrl && { thumbnail: { url: thumbnailUrl } }),
        ...gameFooter(gameSlug),
        timestamp: new Date().toISOString(),
    };
}

/**
 * Robux that one player sent to another, in whichever game it was
 */
async function buildDonationEmbed({ donatorId, donatorName, recipientId, recipientName, robux, gameSlug }) {
    const [thumbnailUrl, color, game] = await Promise.all([
        getAvatarThumbnailUrl(donatorId, 'avatar-bust'),
        getLogColor(gameSlug, 'donation'),
        // Its slug says which game it was as well, so a log is never lost for its name
        gameSlug ? Game.getBySlug(gameSlug).catch(() => null) : null,
    ]);
    const amount = `${robuxEmoji}${robux.toLocaleString('en-US')}`;

    return {
        title: `${amount} Donation`,
        description: `${amount} has been donated in **${game?.name ?? gameSlug ?? 'an unknown game'}**. ${banknoteEmoji}`,
        color,
        ...(thumbnailUrl && { thumbnail: { url: thumbnailUrl } }),
        fields: [
            { name: 'Donator', value: `[${donatorName}](${profileUrl(donatorId)})`, inline: true },
            { name: 'Recipient', value: `[${recipientName}](${profileUrl(recipientId)})`, inline: true },
        ],
        footer: { text: STUDIO },
        timestamp: new Date().toISOString(),
    };
}

function buildFundsEmbed({ groupName, pending, total, iconUrl }) {
    const usd = (n) => (n * ROBUX_TO_USD).toFixed(2);

    return {
        title: `${moneyBagEmoji} ${groupName} Group Funds`,
        color: COLOR_FUNDS,
        ...(iconUrl && { thumbnail: { url: iconUrl } }),
        fields: [
            { name: `${pendingEmoji} Pending`, value: `${robuxEmoji} **${pending.toLocaleString()}** (~$${usd(pending)})`, inline: true },
            { name: `${bankEmoji} Total`, value: `${robuxEmoji} **${total.toLocaleString()}** (~$${usd(total)})`, inline: true },
        ],
        timestamp: new Date().toISOString(),
    };
}

module.exports = { buildTrackEmbed, buildPurchaseEmbed, buildDonationEmbed, buildFundsEmbed, ROBUX_TO_USD };