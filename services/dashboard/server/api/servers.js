const { Router } = require('express');
const joinLinks = require('../lib/joinLinks');
const liveServers = require('../lib/liveServers');

const serversRouter = Router({ mergeParams: true });

// Every public server of the game being played now
serversRouter.get('/', async (req, res) => {
    const { game } = req;
    if (game.robloxUniverseId == null) return res.json({ slug: game.slug, tracked: false, servers: [] });

    const links = await joinLinks.forGame(game);
    if (!links) return res.status(502).json({ error: `Roblox wouldn't say where ${game.name} starts; try again in a moment` });

    let list;
    try {
        list = await liveServers.forPlace(links.placeId);
    } catch (err) {
        console.error(`Couldn't read ${game.slug}'s live servers:`, err);
        return res.status(502).json({ error: `${err.message}; try again in a moment` });
    }

    res.json({
        slug: game.slug,
        tracked: true,
        readAt: list.at,
        // Why this is an older list, when Roblox couldn't be read just now
        stale: list.error,
        hasMore: list.hasMore,
        players: list.servers.reduce((sum, server) => sum + server.playing, 0),
        servers: list.servers.map((server) => ({ ...server, joinUrl: links.server(server.id) })),
    });
});

module.exports = serversRouter;
