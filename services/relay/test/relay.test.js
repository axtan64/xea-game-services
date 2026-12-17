const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { WebSocket } = require('ws');
const { createServer } = require('../lib/server');
const { readTokens, hash } = require('../lib/tokens');
const { HOLD_MS, EXPIRE_MS } = require('../lib/lobbies');

const server = createServer(readTokens(`alpha:${hash('a')},beta:${hash('b')}`));
let url;
before(() => new Promise((done) => server.listen(0, () => { url = `http://127.0.0.1:${server.address().port}`; done(); })));
after(() => { server.closeAllConnections(); server.close(); });

const snap = (text) => ({ t: 'buffer', base64: text });
const send = async (lobby, id, beat, text, token = 'a') => {
    const began = performance.now();
    const res = await fetch(`${url}/exchange`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ lobby, server: id, beat, snapshot: snap(text) }),
    });
    return { status: res.status, body: await res.json(), took: performance.now() - began };
};
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

test('servers on the same beat each get the other\'s snapshot of that beat', async () => {
    const [one, two] = await Promise.all([send('swap', 's1', 1, 'A'), send('swap', 's2', 1, 'B')]);
    // Whichever came first may have been alone in the lobby. From the second beat on, both are known.
    const [three, four] = await Promise.all([send('swap', 's1', 2, 'C'), send('swap', 's2', 2, 'D')]);
    assert.equal(one.status + two.status, 400);
    assert.deepEqual(three.body.servers, { s2: { beat: 2, snapshot: snap('D') } });
    assert.deepEqual(four.body.servers, { s1: { beat: 2, snapshot: snap('C') } });
});

test('a server that stops never holds the others up for more than the limit', async () => {
    await Promise.all([send('late', 's1', 1, 'A'), send('late', 's2', 1, 'B')]);
    const answer = await send('late', 's1', 2, 'C');
    assert.ok(answer.took < HOLD_MS + 60, `took ${answer.took}`);
    assert.equal(answer.body.servers.s2.beat, 1);
});

test('an older snapshot never replaces a newer one', async () => {
    await send('order', 's1', 5, 'new');
    await send('order', 's1', 4, 'old');
    assert.deepEqual((await send('order', 's2', 5, 'x')).body.servers.s1, { beat: 5, snapshot: snap('new') });
});

test('lobbies and games never mix', async () => {
    await send('mine', 's1', 1, 'A');
    assert.deepEqual((await send('other', 's2', 1, 'B')).body.servers, {});
    assert.deepEqual((await send('mine', 's3', 1, 'C', 'b')).body.servers, {});
});

test('a server that has gone is forgotten', async () => {
    await send('gone', 's1', 1, 'A');
    await wait(EXPIRE_MS + 100);
    assert.deepEqual((await send('gone', 's2', 1, 'B')).body.servers, {});
});

test('bad tokens and bad bodies are refused', async () => {
    assert.equal((await send('x', 's1', 1, 'A', 'wrong')).status, 401);
    assert.equal((await send('no spaces', 's1', 1, 'A')).status, 400);
    assert.equal((await send('x', 's1', 1.5, 'A')).status, 400);
    assert.equal((await send('x', 's1', 1, 'A'.repeat(70_000))).status, 413);
    const res = await fetch(`${url}/exchange`, { method: 'POST', headers: { Authorization: 'Bearer a' }, body: '{"' });
    assert.equal(res.status, 400);
});

test('WebSocket and HTTP servers share a lobby', async () => {
    const ws = new WebSocket(`${url.replace('http', 'ws')}/ws`, { headers: { Authorization: 'Bearer a' } });
    await new Promise((done, failed) => { ws.on('open', done); ws.on('error', failed); });
    const heard = [];
    ws.on('message', (data) => heard.push(JSON.parse(data)));
    ws.send(JSON.stringify({ lobby: 'both', server: 'w1', beat: 1, snapshot: snap('W') }));
    await wait(30);
    assert.deepEqual((await send('both', 'h1', 1, 'H')).body.servers, { w1: { beat: 1, snapshot: snap('W') } });
    await wait(30);
    assert.deepEqual(heard, [{ servers: { h1: { beat: 1, snapshot: snap('H') } } }]);
    ws.close();

    const refused = new WebSocket(`${url.replace('http', 'ws')}/ws`, { headers: { Authorization: 'Bearer nope' } });
    await assert.rejects(new Promise((done, failed) => { refused.on('open', done); refused.on('error', failed); }), /401/);
});