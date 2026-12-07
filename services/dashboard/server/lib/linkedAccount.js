// The linked Roblox account as the Account tab and the minute's read (lib/accountWatch.js) both see it: its row and
// figures, or why they can't be had. Opens the sealed session only to call Roblox, and never logs it
const { DashboardAccount } = require('database');
const robloxAccount = require('./robloxAccount');
const secrets = require('./secrets');

// What a sealed session is bound to, so one account's row can't be given another's ciphertext
const sealLabel = (userId) => `roblox-account:${userId}`;

const REFUSED = 'Roblox has signed this session out (it was signed out of, expired, or used from too far from where '
    + 'it was signed in). Sign in again through the Pi\'s connection and link the new session.';

/**
 * Reads the linked account.
 * @param {{ refresh?: boolean }} [options] `refresh` reads Roblox even if the last read is fresh.
 * @returns {Promise<{ linked: false } | { linked: true, row: object, userId: string, refusedAt: Date|null,
 *     figures: object|null, error: string|null, justRefused?: true }>} `justRefused` if Roblox refused the session
 *     on this read: it is marked refused and not tried again until a new one is linked
 */
async function readLinked({ refresh = false } = {}) {
    const row = await DashboardAccount.get();
    if (!row) return { linked: false };

    const userId = String(row.robloxId);
    const state = { linked: true, row, userId, refusedAt: row.refusedAt, figures: null, error: null };

    if (row.refusedAt) return { ...state, error: REFUSED };
    if (!secrets.isReady()) return { ...state, error: 'DASHBOARD_ENCRYPTION_KEY isn\'t set on the server, so the session can\'t be read.' };

    let session;
    try {
        session = secrets.open(row.session, sealLabel(userId));
    } catch {
        return { ...state, error: 'The stored session can\'t be decrypted with this server\'s DASHBOARD_ENCRYPTION_KEY. Link it again.' };
    }

    try {
        const figures = await robloxAccount.getFigures(userId, session, `${userId}:${row.updatedAt.toISOString()}`, { refresh });
        return { ...state, figures };
    } catch (err) {
        if (!(err instanceof robloxAccount.SessionRefused)) return { ...state, error: err.message };

        // Not tried again until a new session is linked, so a dead one isn't sent to Roblox every minute
        await DashboardAccount.markRefused(userId);
        return { ...state, refusedAt: new Date(), error: REFUSED, justRefused: true };
    }
}

module.exports = { readLinked, sealLabel };
