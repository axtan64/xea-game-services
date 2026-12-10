// The communication service, which makes every Open Cloud call to a game's players
const BASE_URL = process.env.COMMUNICATION_SERVICE_URL || 'http://localhost:3000';

/**
 * Sends a player a Roblox notification (communication's /user-notification)
 * @param {{ robloxUniverseId: BigInt, robloxOpenCloudApiKey: string }} game Whose, with its Roblox config
 * @param {{ userId: string, messageId: string, parameters?: Object, category?: string }} notification
 * @throws If it wasn't taken, with Roblox's HTTP status in `robloxStatus`, or null if Roblox never answered
 */
async function sendUserNotification(game, notification) {
    const res = await fetch(`${BASE_URL}/user-notification`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-roblox-universe-id': String(game.robloxUniverseId),
            'x-roblox-open-cloud-api-key': game.robloxOpenCloudApiKey,
        },
        body: JSON.stringify(notification),
    });

    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const err = new Error(body.detail ?? body.error ?? `communication responded ${res.status}`);
        err.robloxStatus = body.robloxStatus ?? null;
        throw err;
    }
}

module.exports = { sendUserNotification };
