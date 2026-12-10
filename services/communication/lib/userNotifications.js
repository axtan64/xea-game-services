/**
 * Send a player one of a game's notification strings through Open Cloud (cloud/v2 user notifications)
 * @param {String} universeId Id of the Roblox universe (provided from headers)
 * @param {String} apiKey API key for the Roblox universe (provided from headers)
 * @param {{ userId: String, messageId: String, parameters?: Object, category?: String }} notification Whose, which
 *     string, what its {parameters} say, and what Roblox's analytics group it under
 * @throws If Roblox refuses it, with its HTTP status in `status`
 */
async function sendUserNotification(universeId, apiKey, { userId, messageId, parameters, category }) {
    const payload = { type: 'MOMENT', messageId };
    if (parameters)
        payload.parameters = Object.fromEntries(Object.entries(parameters).map(([name, value]) => [name, { stringValue: value }]));
    if (category)
        payload.analyticsData = { category };

    const res = await fetch(`https://apis.roblox.com/cloud/v2/users/${userId}/notifications`, {
        method: 'POST',
        headers: {
            'x-api-key': apiKey,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ source: { universe: `universes/${universeId}` }, payload }),
    });

    if (!res.ok) {
        const err = new Error(`Roblox notifications responded ${res.status}: ${(await res.text()).slice(0, 300)}`);
        err.status = res.status;
        throw err;
    }
}

module.exports = { sendUserNotification };
