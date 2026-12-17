const http = require('http');
const { WebSocketServer } = require('ws');
const { Lobbies } = require('./lobbies');

// A server of 200 players sends about 10 KB when its names are included.
const MAX_BODY = 64 * 1024;
const MAX_BUFFERED = 256 * 1024;
const NAME = /^[A-Za-z0-9_-]{1,64}$/;

function readUpdate(text) {
    let body;
    try {
        body = JSON.parse(text);
    } catch {
        return null;
    }
    if (!body || typeof body !== 'object') return null;
    const { lobby, server, beat, snapshot } = body;
    if (typeof lobby !== 'string' || !NAME.test(lobby)) return null;
    if (typeof server !== 'string' || !NAME.test(server)) return null;
    if (!Number.isSafeInteger(beat) || !snapshot || typeof snapshot !== 'object') return null;
    return { lobby, server, beat, snapshot };
}

function reply(res, status, json) {
    if (res.destroyed) return;
    res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(json) });
    res.end(json);
}

const fail = (res, status, error) => reply(res, status, JSON.stringify({ error }));

/**
 * POST /exchange  A server sends its snapshot and gets the others' back. What live Roblox servers use.
 * GET  /ws        The same messages over a WebSocket, with the others' snapshots pushed as they arrive.
 * GET  /health
 *
 * @param {(authorization?: string) => string | null} findGame
 */
module.exports.createServer = (findGame) => {
    const lobbies = new Lobbies();

    const server = http.createServer((req, res) => {
        if (req.method === 'GET' && req.url === '/health') return reply(res, 200, '{"status":"ok"}');

        const game = findGame(req.headers.authorization);
        if (!game) return fail(res, 401, 'Unauthorized');
        if (req.url !== '/exchange') return fail(res, 404, 'Not found');
        if (req.method !== 'POST') return fail(res, 405, 'Use POST');

        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size <= MAX_BODY) chunks.push(chunk);
        });
        req.on('end', () => {
            if (size > MAX_BODY) return fail(res, 413, 'Snapshot too large');
            const update = readUpdate(Buffer.concat(chunks).toString('utf8'));
            if (!update) return fail(res, 400, 'Expected { lobby, server, beat, snapshot }');
            const key = `${game}/${update.lobby}`;
            if (!lobbies.exchange(key, update, (json) => reply(res, 200, json))) fail(res, 503, 'Lobby is full');
        });
    });
    // Longer than Cloudflare keeps an idle connection, so it is never this end that closes one as a request arrives.
    server.keepAliveTimeout = 120_000;

    const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY });
    server.on('upgrade', (req, socket, head) => {
        const game = findGame(req.headers.authorization);
        if (!game || req.url !== '/ws') {
            socket.end(`HTTP/1.1 ${game ? '404 Not Found' : '401 Unauthorized'}\r\nConnection: close\r\n\r\n`);
            return;
        }
        sockets.handleUpgrade(req, socket, head, (ws) => {
            let joined = null;
            let stop = () => {};
            ws.on('message', (data) => {
                const update = readUpdate(data.toString('utf8'));
                if (!update) return ws.close(1008, 'Expected { lobby, server, beat, snapshot }');

                const key = `${game}/${update.lobby}`;
                const name = `${key}/${update.server}`;
                if (joined !== name) {
                    stop();
                    joined = name;
                    stop = lobbies.subscribe(key, update.server, (json) => {
                        // A connection that can't keep up skips snapshots. The next one replaces them anyway.
                        if (ws.readyState === ws.OPEN && ws.bufferedAmount < MAX_BUFFERED) ws.send(json);
                    });
                }
                if (!lobbies.push(key, update)) ws.close(1013, 'Lobby is full');
            });
            ws.on('close', () => stop());
            ws.on('error', () => ws.terminate());
        });
    });

    const sweeper = setInterval(() => lobbies.sweep(), 1000);
    sweeper.unref();
    server.on('close', () => clearInterval(sweeper));
    server.lobbies = lobbies;
    return server;
};