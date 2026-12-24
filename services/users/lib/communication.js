// The communication service, which makes every Open Cloud call to a game's players
const BASE_URL = process.env.COMMUNICATION_SERVICE_URL || 'http://localhost:3000';

// Posts to one of its routes for a game, `game` holding its Roblox config: { robloxUniverseId, robloxOpenCloudApiKey }
async function post(game, path, body) {
    const res = await fetch(`${BASE_URL}${path}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-roblox-universe-id': String(game.robloxUniverseId),
            'x-roblox-open-cloud-api-key': game.robloxOpenCloudApiKey,
        },
        body: JSON.stringify(body),
    });

    if (!res.ok) {
        const answer = await res.json().catch(() => ({}));
        const err = new Error(answer.detail ?? answer.error ?? `communication responded ${res.status}`);
        err.robloxStatus = answer.robloxStatus ?? null;
        throw err;
    }
}

/**
 * Sends a player a Roblox notification (communication's /user-notification)
 * @param {{ robloxUniverseId: BigInt, robloxOpenCloudApiKey: string }} game Whose, with its Roblox config
 * @param {{ userId: string, messageId: string, parameters?: Object, category?: string }} notification
 * @throws If it wasn't taken, with Roblox's HTTP status in `robloxStatus`, or null if Roblox never answered
 */
const sendUserNotification = (game, notification) => post(game, '/user-notification', notification);

/**
 * Tells every live server of a game that a player's account changed (communication's /account-changed), so that the
 * one they are in reads it again
 * @param {{ robloxUniverseId: string, robloxOpenCloudApiKey: string }} game Whose, with its Roblox config
 * @throws If it wasn't published
 */
const sendAccountChanged = (game, userId) => post(game, '/account-changed', { userId });

module.exports = { sendUserNotification, sendAccountChanged };
