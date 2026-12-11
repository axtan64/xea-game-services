// A player's saved data in one game, seen and changed field by field (the user, 2026-12-05: fix or wipe a player's
// stats from the dashboard rather than in Postgres). Mounted under /api/games/:slug/players/:userId/data:
// - /stats: their row of the game's stats model (STATS_MODELS_BY_SLUG): every column, a column changed or put back
//   to its schema default, or the whole row deleted
// - /slots/:slot: one of their Clean Up The City cities (CutcSaveSlot), the same way, or wiped
//
// A live server writes back its own copy of a player's stats at every autosave (each minute, in every game) and of
// a city it plays, so a change made meanwhile would be undone. Stats are refused while the player was saved in the
// last LIVE_WITHIN_MS or a live city lists them, unless the request says `force` (the page asks first); a city is
// refused while a server holds its lock, with no force, since that server is sure to write over it. Every change is
// audited with what it was before; a deleted row is audited whole, so it can be put back from the log

const { Router } = require('express');
const { CutcSaveSlot, STATS_MODELS_BY_SLUG } = require('database');
const { audit } = require('../lib/audit');
const { describeSlot } = require('../lib/describe');
const { LIVE_WITHIN_MS, hasCities, hasSaveCopies } = require('../lib/games');
const holdings = require('../lib/holdings');
const { MAX_SAVE_BYTES, describeFields, findColumn, inputFor, jsonBytes, readValue } = require('../lib/savedData');

const savedDataRouter = Router({ mergeParams: true });

const SLOT_MODEL = 'CutcSaveSlot';
// What of a city the editor may change: its save, its name, and the summary the lobby and the boards read. The lock
// and the live session's columns are the servers' own
const SLOT_EDITABLE = new Set(['name', 'data', 'cleanShare', 'cash', 'partySize', 'playTime', 'finishedIn', 'boughtProducts']);
// Never sent to the page: the reserved server's access code (only the backend's /enter hands it out) and the lock's
// holder, which the page has no use for (isLive says whether a server holds it)
const SLOT_HIDDEN = new Set(['accessCode', 'lockId']);
const SLOTS = [1, 2, 3];

const PLAYING_ERROR = 'They are in the game, or their server saved them in the last few minutes: it writes its own copy '
    + 'of their data back every minute, which would undo this. Kick them and wait until they have been gone a few '
    + 'minutes, or change it anyway.';
const LIVE_CITY_ERROR = 'A server is playing this city: it writes its own copy back every minute, which would undo this. '
    + 'Try again once it has closed (the Live cities page shows it, and can restart it).';

// Prisma's "no such row"
const isNotFound = (err) => err?.code === 'P2025';

// The game's stats model, or answers 404 for a game with none
function statsEntry(req, res) {
    const entry = STATS_MODELS_BY_SLUG[req.game.slug];
    if (!entry) res.status(404).json({ error: `${req.game.name} keeps no saved stats here` });
    return entry ?? null;
}

// Whether a live server probably holds their stats
async function readPresence(game, userId, stats) {
    const city = hasCities(game) ? await CutcSaveSlot.playing(userId, LIVE_WITHIN_MS) : null;
    const savedLately = holdings.isPlaying(stats);

    return {
        isPlaying: savedLately || Boolean(city),
        inCity: city ? { ownerId: String(city.ownerId), slot: city.slot } : null,
        lastSavedAt: stats?.updatedAt ?? null,
        clearsAt: savedLately && !city ? new Date(new Date(stats.updatedAt).getTime() + LIVE_WITHIN_MS) : null,
    };
}

// Refuses a change to stats a live server holds, unless the request is forced. Resolves to whether to go on
async function guardPlaying(req, res, stats) {
    if (req.body?.force === true) return true;
    if (!(await readPresence(req.game, req.params.userId, stats)).isPlaying) return true;

    res.status(409).json({ error: PLAYING_ERROR, isPlaying: true });
    return false;
}

// A stats column the game saves, or answers 400
function statColumn(req, res, entry) {
    const { field } = req.params;
    const column = entry.fields.includes(field) ? findColumn(entry.Model.schemaModel, field) : null;
    if (!column) res.status(400).json({ error: `${field} isn't one of ${req.game.name}'s saved stats` });
    return column;
}

// Get everything they have saved in this game
savedDataRouter.get('/stats', async (req, res) => {
    const { game } = req;
    const { userId } = req.params;
    const entry = statsEntry(req, res);
    if (!entry) return;

    const [stats, slots] = await Promise.all([
        entry.Model.get(userId),
        hasCities(game) ? CutcSaveSlot.list(userId) : null,
    ]);

    res.json({
        model: entry.Model.schemaModel,
        exists: Boolean(stats),
        fields: describeFields(entry.Model.schemaModel, stats, (column) => entry.fields.includes(column.name), entry.bigFields),
        presence: await readPresence(game, userId, stats),
        slots: slots
            ? slots.map((slot) => ({ slot: slot.slot, name: slot.name, isLive: describeSlot(slot).isLive, version: slot.version }))
            : null,
    });
});

// Sets one of their stats: { value, force? }. Their row keeps saying when the game last saved them (updateQuietly)
savedDataRouter.put('/stats/:field', async (req, res) => {
    const { game } = req;
    const { userId, field } = req.params;
    const entry = statsEntry(req, res);
    if (!entry) return;
    const column = statColumn(req, res, entry);
    if (!column) return;

    const read = readValue(column, inputFor(column, entry.bigFields), req.body?.value);
    if (read.error) return res.status(400).json({ error: read.error });

    const stats = await entry.Model.get(userId);
    if (!stats) return res.status(404).json({ error: `They have no saved data in ${game.name}` });
    if (!(await guardPlaying(req, res, stats))) return;

    await entry.Model.updateQuietly(userId, { [field]: read.value });
    audit(req, 'edit saved data', { game: game.slug, userId, field, from: stats[field], to: read.value, forced: req.body?.force === true });
    res.json({ ok: true });
});

// Puts one of their stats back to its schema default: { force? }
savedDataRouter.delete('/stats/:field', async (req, res) => {
    const { game } = req;
    const { userId, field } = req.params;
    const entry = statsEntry(req, res);
    if (!entry) return;
    const column = statColumn(req, res, entry);
    if (!column) return;
    if (!column.hasDefault) return res.status(400).json({ error: `${field} has no default to put back` });

    const stats = await entry.Model.get(userId);
    if (!stats) return res.status(404).json({ error: `They have no saved data in ${game.name}` });
    if (!(await guardPlaying(req, res, stats))) return;

    await entry.Model.updateQuietly(userId, { [field]: column.default });
    audit(req, 'reset saved data', { game: game.slug, userId, field, from: stats[field], to: column.default, forced: req.body?.force === true });
    res.json({ ok: true });
});

// Deletes their whole stats row, so they start this game as a new player: { force? }. A game that would bring it back
// from its own copy gets a new row in its place (lib/games hasSaveCopies)
savedDataRouter.delete('/stats', async (req, res) => {
    const { game } = req;
    const { userId } = req.params;
    const entry = statsEntry(req, res);
    if (!entry) return;

    const stats = await entry.Model.get(userId);
    if (!stats) return res.status(404).json({ error: `They have no saved data in ${game.name}` });
    if (!(await guardPlaying(req, res, stats))) return;

    try {
        await entry.Model.delete(userId);
        if (hasSaveCopies(game)) await entry.Model.upsert(userId, {});
    } catch (err) {
        if (isNotFound(err)) return res.status(404).json({ error: 'Their data was already deleted' });
        throw err;
    }
    audit(req, 'delete saved data', { game: game.slug, userId, deleted: stats, forced: req.body?.force === true });
    res.json({ ok: true });
});

// The slot named by :slot in a game with cities, or answers 400/404
function readSlot(req, res) {
    if (!hasCities(req.game)) {
        res.status(404).json({ error: `${req.game.name} has no save slots` });
        return null;
    }

    const slot = Number(req.params.slot);
    if (!SLOTS.includes(slot)) {
        res.status(400).json({ error: `slot must be one of ${SLOTS.join(', ')}` });
        return null;
    }
    return slot;
}

// A slot column the editor may change, or answers 400
function slotColumn(req, res) {
    const { field } = req.params;
    const column = SLOT_EDITABLE.has(field) ? findColumn(SLOT_MODEL, field) : null;
    if (!column) res.status(400).json({ error: `${field} isn't a part of a city that can be changed here` });
    return column;
}

// What a slot's column was, for the audit: a save only by its size and the count of saves it was, never whole
function auditedValue(slot, field) {
    if (field === 'data') return { bytes: slot.data == null ? 0 : jsonBytes(slot.data), version: slot.version };
    return slot[field];
}

// Writes a change to a slot nobody is playing, answering 409 if a server is, and audits it
async function editSlot(req, res, slot, field, value, action) {
    const { game } = req;
    const { userId } = req.params;

    const current = await CutcSaveSlot.get(userId, slot);
    if (!current) return res.status(404).json({ error: `They have no city in slot ${slot}` });
    if (!(await CutcSaveSlot.edit(userId, slot, { [field]: value }, LIVE_WITHIN_MS)))
        return res.status(409).json({ error: LIVE_CITY_ERROR });

    const after = field === 'data' ? { bytes: value == null ? 0 : jsonBytes(value), version: current.version + 1 } : value;
    audit(req, action, { game: game.slug, ownerId: userId, slot, field, from: auditedValue(current, field), to: after });
    return res.json({ ok: true });
}

// Everything of one of their cities: every column, its save among them, and whether a server is playing it
savedDataRouter.get('/slots/:slot', async (req, res) => {
    const slot = readSlot(req, res);
    if (!slot) return;

    const row = await CutcSaveSlot.get(req.params.userId, slot);
    res.json({
        model: SLOT_MODEL,
        slot,
        exists: Boolean(row),
        isLive: row ? describeSlot(row).isLive : false,
        fields: describeFields(SLOT_MODEL, row, (column) => SLOT_EDITABLE.has(column.name))
            .filter((field) => !SLOT_HIDDEN.has(field.name)),
    });
});

// Sets one column of a city: { value }. A save (`data`) is the game's own JSON, which it migrates as it loads
savedDataRouter.put('/slots/:slot/:field', async (req, res) => {
    const slot = readSlot(req, res);
    if (!slot) return;
    const column = slotColumn(req, res);
    if (!column) return;

    const read = readValue(column, inputFor(column), req.body?.value, MAX_SAVE_BYTES);
    if (read.error) return res.status(400).json({ error: read.error });
    if (column.name === 'name' && read.value !== null && !CutcSaveSlot.isName(read.value))
        return res.status(400).json({ error: `A city's name is 1 to ${CutcSaveSlot.MAX_NAME_LENGTH} characters, with no spaces at either end or two together` });

    await editSlot(req, res, slot, column.name, read.value, 'edit city save');
});

// Puts one column of a city back to its schema default. An emptied save starts a new city there as it is next played
savedDataRouter.delete('/slots/:slot/:field', async (req, res) => {
    const slot = readSlot(req, res);
    if (!slot) return;
    const column = slotColumn(req, res);
    if (!column) return;
    if (!column.hasDefault) return res.status(400).json({ error: `${column.name} has no default to put back` });

    await editSlot(req, res, slot, column.name, column.default, 'reset city save');
});

// Wipes one of their cities
savedDataRouter.delete('/slots/:slot', async (req, res) => {
    const { game } = req;
    const { userId } = req.params;
    const slot = readSlot(req, res);
    if (!slot) return;

    const current = await CutcSaveSlot.get(userId, slot);
    if (!current) return res.status(404).json({ error: `They have no city in slot ${slot}` });
    if (!(await CutcSaveSlot.remove(userId, slot, LIVE_WITHIN_MS))) return res.status(409).json({ error: LIVE_CITY_ERROR });

    const { data, accessCode, lockId, ...summary } = current;
    audit(req, 'wipe city save', { game: game.slug, ownerId: userId, slot, wiped: { ...summary, dataBytes: data == null ? 0 : jsonBytes(data) } });
    res.json({ ok: true });
});

module.exports = savedDataRouter;