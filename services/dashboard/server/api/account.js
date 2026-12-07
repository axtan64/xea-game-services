const { Router } = require('express');
const { DashboardAccount, DashboardAlert, DashboardPushSubscription } = require('database');
const { requireOwner } = require('../lib/access');
const { tellPaused } = require('../lib/accountWatch');
const { audit } = require('../lib/audit');
const { readLinked, sealLabel } = require('../lib/linkedAccount');
const push = require('../lib/push');
const { getProfiles } = require('../lib/roblox');
const robloxAccount = require('../lib/robloxAccount');
const secrets = require('../lib/secrets');

// The Account tab: a Roblox account's own Robux, pending Robux and sales, read with a session its owner signed in to
// and linked here, and each person's targets to be told of by browser notification. Mounted behind requireAuth and
// requireArea('account'); only an owner links or unlinks. The session is stored sealed (lib/secrets), and is never
// logged, audited or sent back to a browser
const accountRouter = Router();

// A .ROBLOSECURITY value is one long run of printable characters, with no spaces or semicolons
const SESSION = /^[\x21-\x3a\x3c-\x7e]{50,4096}$/;

// The figures a target can watch, and their names in a refusal
const TARGET_NAMES = { robux: 'Robux', pending: 'Pending' };
const MOST_ROBUX = 2_000_000_000;

// Accepts the cookie as copied: its value alone, or with ".ROBLOSECURITY=" before it and ";" after
function readSession(value) {
    if (typeof value !== 'string') return null;
    const session = value.trim().replace(/^\.ROBLOSECURITY=/i, '').replace(/;$/, '');
    return SESSION.test(session) ? session : null;
}

const describeAlerts = (row) => ({ robux: row?.robuxAt ?? null, pending: row?.pendingAt ?? null, last: row?.lastNotice ?? null });

const robux = (amount) => `R$ ${amount.toLocaleString('en-US')}`;

// The linked account and its figures, and the caller's own targets. Problems reading Roblox are told in `error`,
// beside what is known
accountRouter.get('/', async (req, res) => {
    const [state, alert, publicKey, browsers] = await Promise.all([
        readLinked(),
        DashboardAlert.get(req.access.userId),
        push.getPublicKey(),
        DashboardPushSubscription.count(req.access.userId),
    ]);
    const base = {
        keyReady: secrets.isReady(),
        canLink: req.access.isOwner,
        alerts: describeAlerts(alert),
        push: { publicKey, browsers },
    };
    if (!state.linked) return res.json({ ...base, linked: false });

    if (state.justRefused) {
        audit(req, 'roblox account session refused', { robloxId: state.userId });
        tellPaused().catch((err) => console.error('[account] Telling people their alerts are paused failed:', err));
    }

    const profile = (await getProfiles([state.userId]))[state.userId];
    res.json({
        ...base,
        linked: true,
        profile,
        linkedAt: state.row.updatedAt,
        refusedAt: state.refusedAt,
        figures: state.figures,
        error: state.error,
    });
});

// Sets the caller's own targets: { robux, pending }, each a whole number of Robux or null for none
accountRouter.put('/alerts', async (req, res) => {
    const targets = {};
    for (const [kind, name] of Object.entries(TARGET_NAMES)) {
        const value = req.body?.[kind] ?? null;
        if (value !== null && (!Number.isInteger(value) || value < 1 || value > MOST_ROBUX))
            return res.status(400).json({ error: `${name} must be a whole number of Robux from 1 to ${MOST_ROBUX.toLocaleString('en-US')}, or left empty` });
        targets[kind] = value;
    }

    const userId = req.access.userId;
    const [before, browsers] = await Promise.all([DashboardAlert.get(userId), DashboardPushSubscription.count(userId)]);
    if ((targets.robux !== null || targets.pending !== null) && browsers === 0)
        return res.status(409).json({ error: 'Let this browser show notifications first, so there is somewhere to tell you' });

    // A new target the figure has already reached would be told at once, so it is refused while the figure is known
    const figures = robloxAccount.peek();
    for (const [kind, name] of Object.entries(TARGET_NAMES)) {
        const target = targets[kind];
        const now = figures?.[kind];
        if (target === null || target === before?.[`${kind}At`] || !Number.isFinite(now) || now < target) continue;
        return res.status(400).json({ error: `${name} is already ${robux(now)}, past ${robux(target)}. Pick a higher amount.` });
    }

    res.json({ alerts: describeAlerts(await DashboardAlert.set(userId, targets)) });
});

// Lets this browser show the caller's notifications: the body is its PushSubscription.toJSON()
accountRouter.post('/push', async (req, res) => {
    if (!(await push.getPublicKey()))
        return res.status(503).json({ error: 'The server can\'t send notifications until DASHBOARD_ENCRYPTION_KEY is set' });

    const subscription = push.readSubscription(req.body);
    if (!subscription) return res.status(400).json({ error: 'That isn\'t a browser push subscription this server sends to' });

    await DashboardPushSubscription.save({ ...subscription, robloxId: req.access.userId });
    res.json({ browsers: await DashboardPushSubscription.count(req.access.userId) });
});

// Sends the caller a notification now, to see that their browsers show them
accountRouter.post('/push/test', async (req, res) => {
    const browsers = await push.sendTo(req.access.userId, {
        title: 'Notifications are on',
        body: 'This is how the dashboard tells you the account has reached a target.',
        url: '/account',
        tag: 'account-test',
    });
    res.json({ browsers });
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
