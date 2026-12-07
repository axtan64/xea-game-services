const { COOKIE_NAME, verify } = require('../lib/session');
const { getAccess } = require('../lib/access');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Whether a request came from this dashboard's own pages. Browsers send Origin with every write; another site's
// page can't make it name this host. The session cookie is SameSite=Lax too, which already keeps it off cross-site
// POSTs, so this is a second lock on the same door
function isSameOrigin(req) {
    const origin = req.get('origin');
    if (!origin) return false;

    let host;
    try {
        host = new URL(origin).host;
    } catch {
        return false;
    }

    // Behind the Cloudflare tunnel the Host header is the public one; X-Forwarded-Host covers a proxy that rewrites it
    return host === req.get('host') || host === req.get('x-forwarded-host');
}

// Lets a request through only for someone the dashboard lets in: an owner, or someone the owner added on the People
// page (lib/access). What they may see is read on every request, not only at sign-in, so taking someone off locks
// them out at once, whatever cookie they hold. Puts the session on req.session and what they may see on req.access,
// which loadGame (lib/games), requireOwner and requireArea (lib/access) check
async function requireAuth(req, res, next) {
    const session = verify(req.cookies?.[COOKIE_NAME], process.env.DASHBOARD_SESSION_SECRET);
    if (!session) return res.status(401).json({ error: 'Not authenticated' });

    const access = await getAccess(session.userId);
    if (!access) return res.status(403).json({ error: 'This account may not use the dashboard' });
    if (!SAFE_METHODS.has(req.method) && !isSameOrigin(req))
        return res.status(403).json({ error: 'Refused a write that did not come from the dashboard itself' });

    req.session = session;
    req.access = access;
    next();
}

module.exports = requireAuth;