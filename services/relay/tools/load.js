/**
 * Plays a full lobby against a relay: node tools/load.js [url] [token] [servers] [playersPerServer] [beatsPerSecond]
 * With no url it starts a relay of its own. Reports how old the other servers' snapshots are when they arrive.
 */
const http = require('http');
const https = require('https');
const { createServer } = require('../lib/server');
const { readTokens, hash } = require('../lib/tokens');

const [, , url, token = 'load', servers = 10, players = 100, rate = 20 / 3] = process.argv;
const SECONDS = 15;

(async () => {
    let target = url;
    if (!target) {
        const own = createServer(readTokens(`load:${hash(token)}`));
        await new Promise((done) => own.listen(0, done));
        target = `http://127.0.0.1:${own.address().port}`;
    }
    const lib = target.startsWith('https') ? https : http;
    const agent = new lib.Agent({ keepAlive: true });
    const gap = 1000 / rate;
    const trips = [], ages = [];
    let bytes = 0, failed = 0, missing = 0;

    const exchange = (id, beat) => new Promise((done) => {
        const body = JSON.stringify({ lobby: 'load', server: id, beat, snapshot: { t: 'buffer', base64: 'A'.repeat(Math.ceil(players * 12 / 3) * 4) } });
        const began = performance.now();
        const req = lib.request(`${target}/exchange`, { method: 'POST', agent, headers: { Authorization: `Bearer ${token}`, 'Content-Length': body.length } }, (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => {
                const text = Buffer.concat(chunks).toString();
                bytes += text.length;
                trips.push(performance.now() - began);
                if (res.statusCode !== 200) { failed++; return done(); }
                const others = Object.values(JSON.parse(text).servers);
                missing += servers - 1 - others.length;
                for (const other of others) ages.push(Date.now() - other.beat * gap);
                done();
            });
        });
        req.on('error', () => { failed++; done(); });
        req.end(body);
    });

    const first = Math.ceil(Date.now() / gap) + 2;
    const pending = [];
    for (let beat = first; beat < first + SECONDS * rate; beat++) {
        await new Promise((done) => setTimeout(done, Math.max(0, beat * gap - Date.now())));
        for (let s = 0; s < servers; s++) pending.push(exchange(`s${s}`, beat));
    }
    await Promise.all(pending);

    const show = (list) => {
        list.sort((a, b) => a - b);
        const at = (share) => list[Math.floor((list.length - 1) * share)].toFixed(0);
        return `median ${at(0.5)}, p95 ${at(0.95)}, max ${at(1)} ms`;
    };
    const cpu = process.cpuUsage();
    console.log(`${servers} servers of ${players} at ${Number(rate).toFixed(1)}/s for ${SECONDS}s: ${trips.length} exchanges, ${failed} failed, ${missing} snapshots missing`);
    console.log(`  round trip: ${show(trips)}\n  age when received: ${show(ages)}`);
    console.log(`  answers: ${(bytes / SECONDS / 1e6 * 8).toFixed(1)} Mbps; CPU (this process, both ends): ${((cpu.user + cpu.system) / 1e6 / SECONDS * 100).toFixed(0)}% of a core`);
    process.exit(failed ? 1 : 0);
})();