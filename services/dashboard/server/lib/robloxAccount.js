// Reads a Roblox account's own figures for the Account tab: its Robux, pending Robux, totals by kind over the last
// day, week, month and year, and its latest sales. Roblox offers these only to the account's own signed-in session
// (economy.roblox.com's "roblox-legacy-cookie" auth): no Open Cloud key or OAuth scope reaches them. Roblox ties a
// session to where it was signed in, so the session must come from a sign-in made through the Pi's own connection.
// The session is never logged, and the errors here never carry it
const ECONOMY = 'https://economy.roblox.com';
const USERS = 'https://users.roblox.com';
const TIMEOUT_MS = 15 * 1000;
// The page is served the minute's read (lib/accountWatch.js), and reads Roblox itself only when that is older than
// this, as just after a session is linked
const FRESH_MS = 90 * 1000;
const TIME_FRAMES = ['Day', 'Week', 'Month', 'Year'];
const MOST_SALES = 10;

// Roblox refused the session: signed out, expired, or signed in somewhere too far from the Pi
class SessionRefused extends Error {}

async function call(path, base, session) {
    const url = `${base}${path}`;
    let res;
    try {
        res = await fetch(url, {
            headers: { Cookie: `.ROBLOSECURITY=${session}`, Accept: 'application/json' },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    } catch {
        throw new Error(`Couldn't reach Roblox (${new URL(url).host})`);
    }

    if (res.status === 401) throw new SessionRefused('Roblox no longer accepts this session');
    if (!res.ok) throw new Error(`Roblox answered ${res.status} for ${new URL(url).pathname}`);
    return res.json();
}

/**
 * Whose a session is.
 * @param {string} session A .ROBLOSECURITY value.
 * @returns {Promise<{ userId: string, username: string, name: string }>}
 * @throws {SessionRefused} If Roblox doesn't take it
 */
async function whoIs(session) {
    const user = await call('/v1/users/authenticated', USERS, session);
    return { userId: String(user.id), username: user.name, name: user.displayName };
}

// Every total Roblox sends, by its own name (salesTotal, pendingRobuxTotal, ...): new kinds show up without a change
function pickTotals(body) {
    return Object.fromEntries(Object.entries(body ?? {}).filter(([key, value]) => key.endsWith('Total') && Number.isFinite(value)));
}

const describeSale = (record) => ({
    id: String(record.id ?? record.idHash ?? ''),
    at: record.created ?? null,
    isPending: Boolean(record.isPending),
    robux: record.currency?.amount ?? null,
    item: record.details?.name ?? null,
    itemType: record.details?.type ?? null,
    place: record.details?.place?.name ?? null,
    buyer: record.agent ? { id: String(record.agent.id), type: record.agent.type ?? null, name: record.agent.name ?? null } : null,
});

async function fetchFigures(userId, session) {
    const id = encodeURIComponent(userId);
    const [currency, ...frames] = await Promise.all([
        call(`/v1/users/${id}/currency`, ECONOMY, session),
        ...TIME_FRAMES.map((frame) => call(`/v2/users/${id}/transaction-totals?timeFrame=${frame}&transactionType=summary`, ECONOMY, session)),
    ]);

    // The sales list is a nice-to-have: if Roblox won't give it, the figures still show
    let sales = null;
    let salesError = null;
    try {
        const page = await call(`/v2/users/${id}/transactions?transactionType=Sale`, ECONOMY, session);
        sales = (page?.data ?? []).slice(0, MOST_SALES).map(describeSale);
    } catch (err) {
        if (err instanceof SessionRefused) throw err;
        salesError = err.message;
    }

    const totals = Object.fromEntries(TIME_FRAMES.map((frame, index) => [frame.toLowerCase(), pickTotals(frames[index])]));
    return {
        robux: currency?.robux ?? null,
        // Pending sales are all recent, so the year's pending total is everything pending now
        pending: totals.year.pendingRobuxTotal ?? null,
        totals,
        sales,
        salesError,
        readAt: new Date().toISOString(),
    };
}

// The last figures read, kept FRESH_MS: { key, at, figures }. `key` names the linked session, so linking another
// reads afresh
let cached = null;

/**
 * The account's figures: the last read if it is fresh enough, otherwise read from Roblox now.
 * @param {string} userId The account's Roblox user ID.
 * @param {string} session Its .ROBLOSECURITY value.
 * @param {string} key Names the linked session (its row's last change), so a newly linked one isn't served old figures.
 * @param {{ refresh?: boolean }} [options] `refresh` reads Roblox whatever was read last, as the minute's read does.
 * @throws {SessionRefused} If Roblox doesn't take the session
 */
async function getFigures(userId, session, key, { refresh = false } = {}) {
    if (!refresh && cached && cached.key === key && Date.now() - cached.at < FRESH_MS) return cached.figures;

    const figures = await fetchFigures(userId, session);
    cached = { key, at: Date.now(), figures };
    return figures;
}

// The last figures read, however old, without asking Roblox; null if none have been since the account was linked
const peek = () => cached?.figures ?? null;

const forget = () => { cached = null; };

module.exports = { SessionRefused, whoIs, getFigures, peek, forget };
