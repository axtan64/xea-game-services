const { DashboardUser } = require('database');

// The dashboard's owners, by Roblox user ID, with the label shown by their name. They always get in, see every game
// and page, and alone decide who else may sign in and what each may see (the People page). Named here, not in the
// database, so nobody can lock them out from the dashboard
const OWNERS = {
    '9218846': 'Developer', // xeavz
};

// The pages that aren't a game's which the owner can let someone see. The rest of them (Games, Settings, People)
// are the owner's alone
const AREAS = {
    account: { label: 'Account', about: 'The Account tab: the linked Roblox account\'s Robux, pending Robux and sales' },
};

const isOwnerId = (userId) => Object.prototype.hasOwnProperty.call(OWNERS, String(userId));

/**
 * What a Roblox account may see in the dashboard, read afresh each time, so a change on the People page applies to
 * the next request whatever cookie they hold.
 * @param {string|number} userId Their Roblox user ID.
 * @returns {Promise<null|{ userId: string, isOwner: boolean, rank: string|null, games: Set<string>|null, areas: Set<string> }>}
 *     null if they may not use the dashboard. `games` is null for an owner, who sees every game
 */
async function getAccess(userId) {
    const id = String(userId);
    if (isOwnerId(id)) return { userId: id, isOwner: true, rank: OWNERS[id], games: null, areas: new Set(Object.keys(AREAS)) };

    const row = await DashboardUser.get(id);
    if (!row) return null;

    return {
        userId: id,
        isOwner: false,
        rank: row.rank,
        games: new Set(row.games),
        // An area no longer offered grants nothing
        areas: new Set(row.areas.filter((area) => AREAS[area])),
    };
}

const canSeeGame = (access, slug) => Boolean(access) && (access.isOwner || access.games.has(slug));
const canSeeArea = (access, area) => Boolean(access) && (access.isOwner || access.areas.has(area));

// The games of `games` that `access` may see
const visibleGames = (access, games) => games.filter((game) => canSeeGame(access, game.slug));

// The ids of the games one may see, for a query across games: undefined for an owner, meaning every game
const visibleGameIds = (access, games) => (access.isOwner ? undefined : visibleGames(access, games).map((game) => game.id));

// What the browser is told of its own access, to show only the pages it may open. The server checks every request
// itself; this only spares a page that would be refused
function describeAccess(access) {
    return {
        isOwner: access.isOwner,
        rank: access.rank ?? null,
        games: access.games ? [...access.games] : null,
        areas: [...access.areas],
    };
}

// Lets a request through only for an owner. After requireAuth, which puts the access on req.access
function requireOwner(req, res, next) {
    if (!req.access?.isOwner) return res.status(403).json({ error: 'Only the dashboard\'s owner can do that' });
    next();
}

// Lets a request through only for someone who may see `area`. After requireAuth
function requireArea(area) {
    return (req, res, next) => {
        if (!canSeeArea(req.access, area)) return res.status(403).json({ error: `You don't have access to ${AREAS[area]?.label ?? area}` });
        next();
    };
}

module.exports = {
    OWNERS,
    AREAS,
    isOwnerId,
    getAccess,
    canSeeGame,
    canSeeArea,
    visibleGames,
    visibleGameIds,
    describeAccess,
    requireOwner,
    requireArea,
};
