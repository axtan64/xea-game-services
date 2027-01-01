// The boards of the fastest climbs of 1,000 Player Troll Tower, one for each of its towers, on a real Postgres in memory (PGlite, which the
// Prisma CLI brings) with every migration on it. Run `npm run generate` first if the schema has changed
const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');

const MIGRATIONS = path.join(__dirname, '..', 'prisma', 'migrations');
const EASY_TIMES = '20270101180000_add_troll_easy_times';
const DAY_MS = 24 * 60 * 60 * 1000;
// Wednesday 13 January 2027, noon UTC
const NOW = Date.UTC(2027, 0, 13, 12);
const TODAY = Math.floor(NOW / DAY_MS);
const SECOND = 1000;

let db, server, TrollPlayerStats, UnknownStatFieldError;

const freePort = () => new Promise((resolve) => {
    const taken = net.createServer().listen(0, '127.0.0.1', () => {
        const { port } = taken.address();
        taken.close(() => resolve(port));
    });
});

before(async () => {
    db = await PGlite.create();
    const names = fs.readdirSync(MIGRATIONS).filter((name) => /^\d/.test(name)).sort();
    const apply = async (name) => { await db.exec(fs.readFileSync(path.join(MIGRATIONS, name, 'migration.sql'), 'utf8')); };
    for (const name of names.filter((n) => n < EASY_TIMES)) await apply(name);
    // Somebody from before the easy tower had times
    await db.exec(`
        INSERT INTO "TrollPlayerStats" ("robloxId", "wins", "bestTime", "dayRun", "updatedAt") VALUES (7, 3, 142152, '{"day":${TODAY - 1},"ms":142152}', now());
        INSERT INTO "TrollDay" ("day", "robloxId", "bestRun") VALUES (0, 7, 142152), (${TODAY - 1}, 7, 142152)`);
    for (const name of names.filter((n) => n >= EASY_TIMES)) await apply(name);

    const port = await freePort();
    server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 20 });
    await server.start();
    process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
    // Only now, as they connect to what that says
    ({ TrollPlayerStats } = require('../models/TrollPlayerStats'));
    ({ UnknownStatFieldError } = require('../models/typedStats'));
    mock.timers.enable({ apis: ['Date'], now: NOW });
});

after(async () => {
    mock.timers.reset();
    await require('../client').getClient().$disconnect();
    await server.stop();
    await db.close();
});

// A ranking is kept for a minute
const later = (ms = 61 * SECOND) => mock.timers.tick(ms);
const save = (robloxId, stats) => TrollPlayerStats.upsert(String(robloxId), stats);
const run = (ms, day = TODAY) => ({ day, ms });
// Who is on a board and with what, best first
async function read(board, period, userIds = []) {
    later();
    const { top, places } = await TrollPlayerStats.readBoard(board, period, { limit: 25, userIds: userIds.map(String) });
    return { top: top.map(({ robloxId, amount }) => [Number(robloxId), amount]), places };
}

test('a player from before keeps every time of theirs, and has none of the easy tower', async () => {
    const row = await TrollPlayerStats.get('7');
    assert.equal(row.bestTime, 142152);
    assert.deepEqual(row.dayRun, run(142152, TODAY - 1));
    assert.equal(row.bestTimeEasy, 0);
    assert.deepEqual(row.dayRunEasy, {});
    assert.equal(row.wins, 3);
    assert.equal(row.easyWins, 0);
    assert.deepEqual((await read('times', 'all')).top, [[7, 142152]]);
    assert.deepEqual((await read('timesEasy', 'all')).top, []);
});

test('there is a board of times for each tower, and no others', () => {
    for (const board of ['wins', 'playtime', 'times', 'timesEasy']) assert.ok(TrollPlayerStats.hasBoard(board), board);
    for (const board of ['timesHard', 'bestRunEasy', 'toString']) assert.ok(!TrollPlayerStats.hasBoard(board), board);
});

test('a time of each tower in one save goes on that tower\'s board alone, over every period', async () => {
    await save(1, { wins: 2, easyWins: 1, timePlayed: 900, bestTime: 150000, dayRun: run(150000), bestTimeEasy: 231000, dayRunEasy: run(231000) });
    await save(2, { wins: 1, timePlayed: 900, dayRun: {}, bestTimeEasy: 220500, dayRunEasy: run(220500) });
    for (const period of ['day', 'week', 'month', 'all']) {
        const easy = await read('timesEasy', period, [1, 2, 7]);
        assert.deepEqual(easy.top, [[2, 220500], [1, 231000]], period);
        assert.deepEqual(easy.places, { 1: { rank: 2, amount: 231000 }, 2: { rank: 1, amount: 220500 } }, period);
    }
    assert.deepEqual((await read('times', 'day')).top, [[1, 150000]]);
    assert.deepEqual((await read('times', 'all')).top, [[7, 142152], [1, 150000]]);
    assert.deepEqual((await read('wins', 'day')).top, [[1, 2], [2, 1]], 'the other boards count as ever, and a win of either tower is one');
});

test('only a faster one takes the place of another, and each day keeps its own', async () => {
    await save(1, { dayRunEasy: run(240000) });
    assert.deepEqual((await read('timesEasy', 'day')).top, [[2, 220500], [1, 231000]]);
    await save(1, { dayRunEasy: run(210001) });
    assert.deepEqual((await read('timesEasy', 'day')).top, [[1, 210001], [2, 220500]]);
    assert.deepEqual((await read('times', 'day')).top, [[1, 150000]], 'the other tower\'s isn\'t touched');
    later(DAY_MS);
    await save(2, { dayRunEasy: run(300000, TODAY + 1) });
    assert.deepEqual((await read('timesEasy', 'day')).top, [[2, 300000]]);
    assert.deepEqual((await read('timesEasy', 'week')).top, [[1, 210001], [2, 220500]]);
});

test('a save without them, as an older server of the game sends, leaves them as they are', async () => {
    await save(1, { wins: 3, bestTime: 150000, dayRun: run(150000) });
    const row = await TrollPlayerStats.get('1');
    assert.equal(row.wins, 3);
    assert.equal(row.easyWins, 1);
    assert.equal(row.bestTimeEasy, 231000);
    assert.deepEqual(row.dayRunEasy, run(210001));
    assert.deepEqual((await read('timesEasy', 'all')).top, [[1, 210001], [2, 220500]]);
});

test('0 ms takes every time in that tower away, and none in the other', async () => {
    await save(1, { dayRunEasy: run(0, TODAY + 1) });
    for (const period of ['week', 'all']) assert.deepEqual((await read('timesEasy', period)).top, [[2, 220500]], period);
    assert.deepEqual((await read('times', 'all')).top, [[7, 142152], [1, 150000]]);
    await save(1, { dayRun: run(0, TODAY + 1), dayRunEasy: run(0, TODAY + 1) });
    assert.deepEqual((await read('times', 'all')).top, [[7, 142152]]);
    await save(1, { dayRunEasy: run(205000, TODAY + 1) });
    assert.deepEqual((await read('timesEasy', 'all')).top, [[1, 205000], [2, 220500]], 'and they can have new ones');
});

test('deleting somebody\'s stats, as the dashboard does, leaves nothing of theirs in either tower', async () => {
    await save(3, { wins: 4, easyWins: 3, timePlayed: 100, bestTimeEasy: 199000, dayRunEasy: run(199000, TODAY + 1) });
    assert.equal((await read('timesEasy', 'all')).top[0][0], 3);
    await TrollPlayerStats.delete('3');
    await save(3, {});
    const row = await TrollPlayerStats.get('3');
    assert.deepEqual([row.wins, row.easyWins, row.bestTimeEasy, row.dayRunEasy], [0, 0, 0, {}]);
    assert.deepEqual((await read('timesEasy', 'all', [3])), { top: [[1, 205000], [2, 220500]], places: {} });
});

test('a save with a stat there is no column for is refused whole', async () => {
    await assert.rejects(save(2, { wins: 50, dayRunOther: run(200000) }), UnknownStatFieldError);
    assert.equal((await TrollPlayerStats.get('2')).wins, 1);
});
