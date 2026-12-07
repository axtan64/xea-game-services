const { Router } = require('express');
const crypto = require('crypto');
const { generatePkcePair, buildAuthorizeUrl, exchangeCodeForToken, fetchUserInfo } = require('../lib/robloxOAuth');
const { COOKIE_NAME, MAX_AGE_MS, createSessionCookieValue, verify } = require('../lib/session');
const { describeAccess, getAccess } = require('../lib/access');
const { getRobloxProfile } = require('../lib/robloxProfile');

const authRouter = Router();

// In-flight OAuth attempts (state -> {verifier, expiresAt}). In-memory is fine here - this is a
// low-traffic dashboard with one server, and entries are short-lived and self-expiring.
const pending = new Map();
const PENDING_TTL_MS = 10 * 60 * 1000;

function cleanupPending() {
    const now = Date.now();
    for (const [state, entry] of pending) {
        if (entry.expiresAt < now) pending.delete(state);
    }
}

authRouter.get('/login', (req, res) => {
    cleanupPending();

    const state = crypto.randomBytes(16).toString('base64url');
    const { verifier, challenge } = generatePkcePair();
    pending.set(state, { verifier, expiresAt: Date.now() + PENDING_TTL_MS });

    const url = buildAuthorizeUrl({
        clientId: process.env.ROBLOX_OAUTH_CLIENT_ID,
        redirectUri: process.env.ROBLOX_OAUTH_REDIRECT_URI,
        state,
        codeChallenge: challenge,
    });

    res.redirect(url);
});

authRouter.get('/callback', async (req, res) => {
    const { code, state, error } = req.query;

    if (error) return res.status(400).send(`Roblox OAuth error: ${error}`);

    const entry = state && pending.get(String(state));
    if (!entry) return res.status(400).send('Invalid or expired sign-in attempt - please try again.');
    pending.delete(String(state));

    try {
        const token = await exchangeCodeForToken({
            clientId: process.env.ROBLOX_OAUTH_CLIENT_ID,
            clientSecret: process.env.ROBLOX_OAUTH_CLIENT_SECRET,
            redirectUri: process.env.ROBLOX_OAUTH_REDIRECT_URI,
            code: String(code),
            verifier: entry.verifier,
        });

        const userInfo = await fetchUserInfo(token.access_token);

        // Only the owners and the people they let in on the People page (lib/access)
        if (!(await getAccess(userInfo.sub)))
            return res.status(403).send('This Roblox account is not permitted to access this dashboard. Ask its owner to add you.');

        // Don't trust the OIDC profile claims (picture/name/preferred_username can come back null) -
        // resolve the display profile via Roblox's public Users/Thumbnails APIs instead.
        const robloxProfile = await getRobloxProfile(userInfo.sub);

        const profile = {
            userId: userInfo.sub,
            name: robloxProfile.name ?? userInfo.name ?? userInfo.preferred_username,
            username: robloxProfile.username ?? userInfo.preferred_username,
            picture: robloxProfile.picture,
        };

        const cookieValue = createSessionCookieValue(profile, process.env.DASHBOARD_SESSION_SECRET);
        res.cookie(COOKIE_NAME, cookieValue, {
            httpOnly: true,
            secure: true,
            sameSite: 'lax',
            maxAge: MAX_AGE_MS,
        });

        res.redirect('/');
    } catch (err) {
        console.error('OAuth callback failed:', err);
        res.status(500).send('Failed to complete sign-in. Please try again.');
    }
});

authRouter.post('/logout', (req, res) => {
    res.clearCookie(COOKIE_NAME);
    res.json({ ok: true });
});

// Who is signed in and what they may see, read afresh: someone whose access was taken away is told so, rather than
// shown pages that would all refuse them
authRouter.get('/me', async (req, res) => {
    const session = verify(req.cookies?.[COOKIE_NAME], process.env.DASHBOARD_SESSION_SECRET);
    const access = session ? await getAccess(session.userId) : null;

    if (!access) return res.json({ authenticated: false, refused: Boolean(session) });

    res.json({
        authenticated: true,
        userId: session.userId,
        name: session.name ?? null,
        username: session.username ?? null,
        picture: session.picture ?? null,
        ...describeAccess(access),
    });
});

module.exports = authRouter;