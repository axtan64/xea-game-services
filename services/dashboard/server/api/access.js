const { Router } = require('express');
const { DashboardAlert, DashboardPushSubscription, DashboardUser, Game } = require('database');
const { AREAS, OWNERS, isOwnerId } = require('../lib/access');
const { audit } = require('../lib/audit');
const { findUserIdByUsername, getProfiles, isUserId } = require('../lib/roblox');

// The People page: who may sign in to the dashboard, and the games and pages each may see. Mounted behind
// requireAuth and requireOwner, so only an owner reaches it. Sign-in itself is Roblox's OAuth (api/auth.js); this is
// the list it lets in
const accessRouter = Router();

const MAX_RANK = 32;
const USERNAME = /^[A-Za-z0-9_]{3,20}$/;

const describePerson = (row, people) => ({
    profile: people[String(row.robloxId)],
    rank: row.rank,
    games: row.games,
    areas: row.areas,
    addedBy: people[String(row.addedBy)] ?? null,
    addedAt: row.createdAt,
    changedAt: row.updatedAt,
});

// Everyone who may sign in: the owners (fixed in lib/access.js) and the people they let in, with the games and
// areas there are to give
accessRouter.get('/', async (req, res) => {
    const [rows, games] = await Promise.all([DashboardUser.list(), Game.findAll()]);
    const ownerIds = Object.keys(OWNERS);
    const people = await getProfiles([...ownerIds, ...rows.flatMap((row) => [String(row.robloxId), String(row.addedBy)])]);

    res.json({
        owners: ownerIds.map((userId) => ({ profile: people[userId], rank: OWNERS[userId] })),
        people: rows.map((row) => describePerson(row, people)),
        games: games.map((game) => ({ slug: game.slug, name: game.name })).sort((a, b) => a.name.localeCompare(b.name)),
        areas: Object.entries(AREAS).map(([key, area]) => ({ key, ...area })),
    });
});

// The Roblox account a username or user ID names, to add: { profile }, or 404 for nobody
accessRouter.get('/find', async (req, res) => {
    const query = String(req.query.q ?? '').trim().replace(/^@/, '');
    if (!query) return res.status(400).json({ error: 'Type a username or user ID' });

    let userId = isUserId(query) ? query : null;
    if (!userId) {
        if (!USERNAME.test(query)) return res.status(400).json({ error: 'That isn\'t a Roblox username or user ID' });
        userId = await findUserIdByUsername(query);
    }

    const profile = userId ? (await getProfiles([userId]))[userId] : null;
    if (!profile?.username) return res.status(404).json({ error: `Nobody on Roblox is "${query}"` });
    res.json({ profile });
});

// Lets someone in, or changes what they see: { rank?, games: [slug], areas: [key] }. Their next request uses it
accessRouter.put('/:userId', async (req, res) => {
    const { userId } = req.params;
    const { rank = null, games, areas } = req.body ?? {};

    if (!isUserId(userId)) return res.status(400).json({ error: 'That isn\'t a Roblox user ID' });
    if (isOwnerId(userId)) return res.status(400).json({ error: 'An owner always sees everything; owners are set in server/lib/access.js' });
    if (rank !== null && (typeof rank !== 'string' || rank.trim().length > MAX_RANK))
        return res.status(400).json({ error: `rank must be text of at most ${MAX_RANK} characters, or null` });
    if (!Array.isArray(games) || !games.every((slug) => typeof slug === 'string'))
        return res.status(400).json({ error: 'games must be a list of game slugs' });
    if (!Array.isArray(areas) || !areas.every((area) => typeof area === 'string'))
        return res.status(400).json({ error: 'areas must be a list of area names' });

    const known = new Set((await Game.findAll()).map((game) => game.slug));
    const unknownGame = games.find((slug) => !known.has(slug));
    if (unknownGame) return res.status(400).json({ error: `No game "${unknownGame}"` });
    const unknownArea = areas.find((area) => !AREAS[area]);
    if (unknownArea) return res.status(400).json({ error: `No area "${unknownArea}"` });

    const profile = (await getProfiles([userId]))[userId];
    if (!profile?.username) return res.status(404).json({ error: 'No Roblox account has that user ID' });

    const before = await DashboardUser.get(userId);
    const row = await DashboardUser.set(userId, {
        rank: rank?.trim() || null,
        games: [...new Set(games)].sort(),
        areas: [...new Set(areas)].sort(),
        addedBy: req.access.userId,
    });

    audit(req, before ? 'change dashboard access' : 'add dashboard user', {
        userId,
        from: before ? { rank: before.rank, games: before.games, areas: before.areas } : null,
        to: { rank: row.rank, games: row.games, areas: row.areas },
    });

    const people = await getProfiles([userId, String(row.addedBy)]);
    res.json(describePerson(row, people));
});

// Takes someone's access away. Their cookie stops working on their next request
accessRouter.delete('/:userId', async (req, res) => {
    const { userId } = req.params;
    if (!isUserId(userId)) return res.status(400).json({ error: 'That isn\'t a Roblox user ID' });

    const before = await DashboardUser.get(userId);
    if (!before || !(await DashboardUser.remove(userId)))
        return res.status(404).json({ error: 'They weren\'t let in' });

    // Their Robux targets and the browsers they were told on go with them
    await Promise.all([DashboardAlert.remove(userId), DashboardPushSubscription.removeUser(userId)]);

    audit(req, 'remove dashboard user', { userId, had: { rank: before.rank, games: before.games, areas: before.areas } });
    res.json({ ok: true });
});

module.exports = accessRouter;
