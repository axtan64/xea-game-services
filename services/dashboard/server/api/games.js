const { Router } = require('express');
const { Game } = require('database');
const { audit } = require('../lib/audit');
const { requireOwner, visibleGames } = require('../lib/access');
const { describeGame, loadGame } = require('../lib/games');

const gamesRouter = Router();

// Open Cloud keys are long; anything past this isn't one
const MAX_KEY_LENGTH = 4000;

// The games the signed-in person may see, which are all the dashboard shows them
gamesRouter.get('/', async (req, res) => {
    const games = visibleGames(req.access, await Game.findAll());
    res.json(games.map(describeGame).sort((a, b) => a.name.localeCompare(b.name)));
});

// Sets the universe ID and Open Cloud key a game's cross-server messages (announcements, gifts, account changes)
// are published with. A missing or empty apiKey keeps the stored one, so changing the universe needs no key pasted.
// The owner's alone, as the Games page is
gamesRouter.put('/:slug/roblox', requireOwner, loadGame, async (req, res) => {
    const { universeId, apiKey } = req.body ?? {};

    if (universeId !== null && !/^\d{1,19}$/.test(String(universeId ?? '')))
        return res.status(400).json({ error: 'universeId must be a Roblox universe ID (digits), or null to clear it' });

    if (apiKey !== undefined && apiKey !== '' && (typeof apiKey !== 'string' || apiKey.length > MAX_KEY_LENGTH || /\s/.test(apiKey)))
        return res.status(400).json({ error: 'apiKey must be an Open Cloud API key, with no spaces' });

    const update = { robloxUniverseId: universeId };
    if (apiKey) update.robloxOpenCloudApiKey = apiKey;

    const game = await Game.update(req.game.slug, update);
    audit(req, 'set roblox config', { game: game.slug, universeId: universeId ?? null, keyChanged: Boolean(apiKey) });
    res.json(describeGame(game));
});

gamesRouter.delete('/:slug/roblox/key', requireOwner, loadGame, async (req, res) => {
    const game = await Game.update(req.game.slug, { robloxOpenCloudApiKey: null });
    audit(req, 'clear open cloud key', { game: game.slug });
    res.json(describeGame(game));
});

// Sets the strips down a game's logs in Discord: { colors: { purchase: "#rrggbb", join: "#rrggbb" } }, a log left out
// keeping its own. The bot reads them as it posts each log (services/discord-bot/lib/embeds.js)
gamesRouter.put('/:slug/log-colors', requireOwner, loadGame, async (req, res) => {
    const { colors } = req.body ?? {};
    const isValid = colors !== null && typeof colors === 'object' && Object.entries(colors)
        .every(([log, color]) => Object.hasOwn(Game.LOG_COLORS, log) && /^#[0-9a-f]{6}$/i.test(String(color)));

    if (!isValid)
        return res.status(400).json({ error: `colors must give any of ${Object.keys(Game.LOG_COLORS).join(', ')} a colour like "#2ecc71"` });

    const chosen = { ...req.game.logColors };
    for (const [log, color] of Object.entries(colors)) {
        // Not kept if it is the default, so that a game follows the default if that ever changes
        if (color.toLowerCase() === Game.LOG_COLORS[log]) delete chosen[log];
        else chosen[log] = color.toLowerCase();
    }

    const game = await Game.update(req.game.slug, { logColors: chosen });
    audit(req, 'set log colours', { game: game.slug, from: req.game.logColors, to: chosen });
    res.json(describeGame(game));
});

gamesRouter.use('/:slug/announce', loadGame, require('./announce'));
gamesRouter.use('/:slug/restart', loadGame, require('./restart'));
gamesRouter.use('/:slug/players', loadGame, require('./players'));
gamesRouter.use('/:slug/moderation', loadGame, require('./moderation'));
gamesRouter.use('/:slug/cities', loadGame, require('./cities'));
gamesRouter.use('/:slug/servers', loadGame, require('./servers'));
gamesRouter.use('/:slug/reports', loadGame, require('./reports'));

module.exports = gamesRouter;