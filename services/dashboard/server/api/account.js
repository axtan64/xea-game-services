const { Router } = require('express');
const { DashboardAccount } = require('database');
const { requireOwner } = require('../lib/access');
const { audit } = require('../lib/audit');
const { getProfiles } = require('../lib/roblox');
const robloxAccount = require('../lib/robloxAccount');
const secrets = require('../lib/secrets');

// The Account tab: a Roblox account's own Robux, pending Robux and sales, read with a session its owner signed in to
// and linked here. Mounted behind requireAuth and requireArea('account'); only an owner links or unlinks. The session
// is stored sealed (lib/secrets), and is never logged, audited or sent back to a browser
const accountRouter = Router();

// A .ROBLOSECURITY value is one long run of printable characters, with no spaces or semicolons
const SESSION = /^[\x21-\x3a\x3c-\x7e]{50,4096}$/;

// What a sealed session is bound to, so one account's row can't be given another's ciphertext
const sealLabel = (userId) => `roblox-account:${userId}`;

const REFUSED = 'Roblox has signed this session out (it was signed out of, expired, or used from too far from where '
    + 'it was signed in). Sign in again through the Pi\'s connection and link the new session.';

// Accepts the cookie as copied: its value alone, or with ".ROBLOSECURITY=" before it and ";" after
function readSession(value) {
    if (typeof value !== 'string') return null;
    const session = value.trim().replace(/^\.ROBLOSECURITY=/i, '').replace(/;$/, '');
    return SESSION.test(session) ? session : null;
}

// The linked account and its figures. Problems reading Roblox are told in `error`, beside what is known
accountRouter.get('/', async (req, res) => {
    const row = await DashboardAccount.get();
    const base = { keyReady: secrets.isReady(), canLink: req.access.isOwner };
    if (!row) return res.json({ ...base, linked: false });

    const userId = String(row.robloxId);
    const profile = (await getProfiles([userId]))[userId];
    const account = { ...base, linked: true, profile, linkedAt: row.updatedAt, refusedAt: row.refusedAt, figures: null, error: null };

    if (row.refusedAt) return res.json({ ...account, error: REFUSED });
    if (!base.keyReady) return res.json({ ...account, error: 'DASHBOARD_ENCRYPTION_KEY isn\'t set on the server, so the session can\'t be read.' });

    let session;
    try {
        session = secrets.open(row.session, sealLabel(userId));
    } catch {
        return res.json({ ...account, error: 'The stored session can\'t be decrypted with this server\'s DASHBOARD_ENCRYPTION_KEY. Link it again.' });
    }

    try {
        const figures = await robloxAccount.getFigures(userId, session, `${userId}:${row.updatedAt.toISOString()}`);
        res.json({ ...account, figures });
    } catch (err) {
        if (!(err instanceof robloxAccount.SessionRefused)) return res.json({ ...account, error: err.message });

        // Not tried again until a new session is linked, so a dead one isn't sent to Roblox every minute
        await DashboardAccount.markRefused(userId);
        audit(req, 'roblox account session refused', { robloxId: userId });
        res.json({ ...account, refusedAt: new Date(), error: REFUSED });
    }
});

// Links the account a session belongs to, in place of any linked before: { session }. The owner's alone
accountRouter.put('/session', requireOwner, async (req, res) => {
    if (!secrets.isReady())
        return res.status(503).json({ error: 'Set DASHBOARD_ENCRYPTION_KEY in deployment/.env first (openssl rand -hex 32), then restart the dashboard' });

    const session = readSession(req.body?.session);
    if (!session) return res.status(400).json({ error: 'That doesn\'t look like a .ROBLOSECURITY cookie\'s value' });

    let who;
    try {
        who = await robloxAccount.whoIs(session);
    } catch (err) {
        if (err instanceof robloxAccount.SessionRefused)
            return res.status(400).json({ error: 'Roblox doesn\'t accept that session: it may be signed out, copied wrong, or from a sign-in too far from the Pi' });
        return res.status(502).json({ error: err.message });
    }

    await DashboardAccount.link({ robloxId: who.userId, session: secrets.seal(session, sealLabel(who.userId)), linkedBy: req.access.userId });
    robloxAccount.forget();
    audit(req, 'link roblox account', { robloxId: who.userId, username: who.username });

    res.json({ linked: true, userId: who.userId, username: who.username, name: who.name });
});

// Forgets the linked session. Roblox still counts it as signed in until it is signed out there
accountRouter.delete('/session', requireOwner, async (req, res) => {
    const row = await DashboardAccount.get();
    if (!(await DashboardAccount.unlink())) return res.status(404).json({ error: 'No account is linked' });

    robloxAccount.forget();
    audit(req, 'unlink roblox account', { robloxId: String(row.robloxId) });
    res.json({ ok: true });
});

module.exports = accountRouter;
