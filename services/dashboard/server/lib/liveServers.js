// The public servers of a place being played now, as Roblox's own server list has them: each one's JobId, how many
// are in it and how it runs. It is the list the game's page shows under Servers, so it needs no key, lags the game
// by up to a minute, and never has a reserved or private server (Clean Up The City's cities are reserved servers,
// kept by their save slots instead: api/cities.js). Roblox gives no names here, only how many are playing.

// Roblox's list is slow to change and quick to refuse a caller that asks often, so a read is kept this long
const TTL_MS = 20 * 1000;
// Roblox gives at most this many servers a page
const PAGE = 100;
// The most pages one read follows; a game with more servers than this says so (`hasMore`)
const MAX_PAGES = 5;
// A read that hangs this long is given up
const TIMEOUT_MS = 10 * 1000;

const cache = new Map(); // placeId -> { at, servers, hasMore }
const reading = new Map(); // placeId -> the read under way, shared by everyone asking meanwhile

const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);

async function read(placeId) {
    const servers = new Map(); // by JobId: a server can turn up on two pages as the list shifts under the read
    let cursor = null;
    let hasMore = false;

    for (let page = 0; page < MAX_PAGES; page += 1) {
        const query = `sortOrder=Desc&excludeFullGames=false&limit=${PAGE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        let body;
        try {
            const res = await fetch(`https://games.roblox.com/v1/games/${placeId}/servers/Public?${query}`, {
                signal: AbortSignal.timeout(TIMEOUT_MS),
            });
            if (!res.ok) throw new Error(`Roblox's server list answered ${res.status}`);
            body = await res.json();
        } catch (err) {
            // Roblox refuses a caller that pages fast (429). The first page is the read; a later one that fails only
            // means the list stops short, which `hasMore` says
            if (page === 0) throw err;
            hasMore = true;
            break;
        }

        for (const entry of body?.data ?? []) {
            if (typeof entry?.id !== 'string') continue;
            servers.set(entry.id, {
                id: entry.id,
                playing: count(entry.playing),
                maxPlayers: count(entry.maxPlayers),
                fps: Number.isFinite(entry.fps) ? entry.fps : null,
                ping: Number.isFinite(entry.ping) ? entry.ping : null,
            });
        }

        cursor = body?.nextPageCursor ?? null;
        if (!cursor) break;
        hasMore = page === MAX_PAGES - 1;
    }

    // Fullest first, and then by JobId so the list holds still between reads
    const list = [...servers.values()].sort((a, b) => b.playing - a.playing || a.id.localeCompare(b.id));
    return { at: new Date(), servers: list, hasMore };
}

// A place's live public servers: { at, servers: [{ id, playing, maxPlayers, fps, ping }], hasMore, error }. When
// Roblox can't be read, the last list read is answered with why in `error`; with none to fall back on, it throws
async function forPlace(placeId) {
    const cached = cache.get(placeId);
    if (cached && Date.now() - cached.at.getTime() < TTL_MS) return { ...cached, error: null };

    let pending = reading.get(placeId);
    if (!pending) {
        pending = read(placeId).finally(() => reading.delete(placeId));
        reading.set(placeId, pending);
    }

    try {
        const fresh = await pending;
        cache.set(placeId, fresh);
        return { ...fresh, error: null };
    } catch (err) {
        if (!cached) throw err;
        return { ...cached, error: err.message };
    }
}

module.exports = { forPlace };