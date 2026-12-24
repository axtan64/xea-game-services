const { Game, REPORT_MODELS_BY_SLUG } = require('database');
const { canSeeGame } = require('./access');
const { getCcuNow } = require('./ccu');
const { isMessagingReady } = require('./communication');

// Games whose players have save slots (Clean Up The City's cities), and whose servers save every player's stats
// each minute, so the dashboard can tell who is in the game (lib/holdings isPlaying). Such a game has the Live
// cities page; any other has Live servers, Roblox's own list of its public servers (lib/liveServers)
const HAS_CITIES = new Set(['cutc']);

const hasCities = (game) => HAS_CITIES.has(game.slug);

// Games that keep a second copy of each player's stats on Roblox (a DataStore), and play it for a player with no row
// here, taking the row for lost: the SaveBackups of Merge and Launch and of Troll Tower. Deleting a player's stats leaves such a game a new
// row, saved now, which beats the copy
const HAS_SAVE_COPIES = new Set(['mal', 'troll']);

const hasSaveCopies = (game) => HAS_SAVE_COPIES.has(game.slug);

// Games whose players can report one another, which have the Reports page
const hasReports = (game) => Object.hasOwn(REPORT_MODELS_BY_SLUG, game.slug);

// How long a city's lock holds without a save or heartbeat. Must match LOCK_STALE_MS in services/users/api/slots.js
const LIVE_WITHIN_MS = 150 * 1000;

function mask(value) {
    if (!value) return null;
    if (value.length <= 8) return '••••••••';
    return `${value.slice(0, 4)}••••••••${value.slice(-4)}`;
}

// What the dashboard's pages may see of a game: never its gateway token hash or its Open Cloud key, only whether
// the key is set and a masked view of it
function describeGame(game) {
    return {
        slug: game.slug,
        name: game.name,
        universeId: game.robloxUniverseId != null ? String(game.robloxUniverseId) : null,
        hasApiKey: Boolean(game.robloxOpenCloudApiKey),
        apiKeyMasked: mask(game.robloxOpenCloudApiKey),
        messagingReady: isMessagingReady(game),
        // The strips down its logs in Discord, { [log]: "#rrggbb" }, and what they are by default
        logColors: { ...Game.LOG_COLORS, ...game.logColors },
        defaultLogColors: Game.LOG_COLORS,
        // Whether its servers are cities kept by save slots: which of Live cities and Live servers its sidebar has
        hasCities: hasCities(game),
        hasReports: hasReports(game),
        // Players in it at once: the most seen and when, and the last count read ({ playing, at }, or null)
        peakCcu: game.peakCcu,
        peakCcuAt: game.peakCcuAt,
        ccuNow: getCcuNow(game),
    };
}

// Puts the game named by the :slug route parameter on req.game, or answers 404, or 403 to someone the owner hasn't
// let see it (lib/access). Every route for one game goes through this, after requireAuth, so this is where a
// person's games are enforced
async function loadGame(req, res, next) {
    const game = await Game.getBySlug(String(req.params.slug));
    if (!game) return res.status(404).json({ error: `No game "${req.params.slug}"` });
    if (!canSeeGame(req.access, game.slug)) return res.status(403).json({ error: `You don't have access to ${game.name}` });

    req.game = game;
    next();
}

module.exports = { LIVE_WITHIN_MS, describeGame, hasCities, hasReports, hasSaveCopies, loadGame };