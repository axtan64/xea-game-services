/**
 * The lobbies, and the newest snapshot of each Roblox server in them. Memory only: a snapshot is worthless a second
 * later, so a restart loses nothing that the next beat doesn't bring back.
 *
 * Snapshots are opaque here. The game can change what is in one without this service changing.
 */

// The longest a server's answer waits for the rest of its beat. Servers send at the same moment, so the wait usually
// ends early; this only bounds it when one is late.
const HOLD_MS = 25;
// A server unheard for this long no longer holds up a beat.
const BEAT_ACTIVE_MS = 1000;
// ...and for this long is left out of answers.
const EXPIRE_MS = 3000;
const MAX_SERVERS = 200;

class Lobbies {
    constructor({ now = () => performance.now() } = {}) {
        this._now = now;
        this._lobbies = new Map();
    }

    /**
     * Stores a server's snapshot, then answers with everyone else's once the beat is in.
     *
     * @param {string} key The game and lobby, as one string
     * @param {{ server: string, beat: number, snapshot: unknown }} update
     * @param {(json: string) => void} answer Called once
     * @returns {boolean} False when the lobby has no room for another server
     */
    exchange(key, update, answer) {
        const lobby = this._store(key, update);
        if (!lobby) return false;

        lobby.waiting.push({ server: update.server, answer });

        if (this._isBeatIn(lobby, update.beat)) this._flush(lobby);
        else if (!lobby.timer) lobby.timer = setTimeout(() => this._flush(lobby), HOLD_MS);
        return true;
    }

    /**
     * Stores a snapshot from a WebSocket, whose answers are pushed rather than asked for.
     * @returns {boolean} False when the lobby has no room for another server
     */
    push(key, update) {
        const lobby = this._store(key, update);
        if (!lobby) return false;

        if (lobby.waiting.length && this._isBeatIn(lobby, update.beat)) this._flush(lobby);
        return true;
    }

    /**
     * @param {(json: string) => void} send Called with every other server's snapshot as it arrives
     * @returns {() => void} Stops it
     */
    subscribe(key, server, send) {
        const lobby = this._get(key);
        const listener = { server, send };
        lobby.listeners.add(listener);
        return () => lobby.listeners.delete(listener);
    }

    /** Forgets servers and lobbies that have gone quiet. */
    sweep() {
        const now = this._now();
        for (const [key, lobby] of this._lobbies) {
            for (const [id, server] of lobby.servers) {
                if (now - server.heardAt > EXPIRE_MS) lobby.servers.delete(id);
            }
            if (!lobby.servers.size && !lobby.listeners.size && !lobby.waiting.length) this._lobbies.delete(key);
        }
    }

    counts() {
        let servers = 0;
        for (const lobby of this._lobbies.values()) servers += lobby.servers.size;
        return { lobbies: this._lobbies.size, servers };
    }

    _get(key) {
        let lobby = this._lobbies.get(key);
        if (!lobby) {
            lobby = { servers: new Map(), waiting: [], listeners: new Set(), timer: null };
            this._lobbies.set(key, lobby);
        }
        return lobby;
    }

    _store(key, { server, beat, snapshot }) {
        const lobby = this._get(key);
        const known = lobby.servers.get(server);
        if (!known && lobby.servers.size >= MAX_SERVERS) return null;

        const heardAt = this._now();
        if (known && known.beat >= beat) {
            // Overtaken on the way by a newer one. The server is still alive, but what it sent is old.
            known.heardAt = heardAt;
            return lobby;
        }

        // Made into text once, then shared by every answer.
        const json = `${JSON.stringify(server)}:{"beat":${beat},"snapshot":${JSON.stringify(snapshot)}}`;
        lobby.servers.set(server, { beat, json, heardAt });
        for (const listener of lobby.listeners) {
            if (listener.server !== server) listener.send(`{"servers":{${json}}}`);
        }
        return lobby;
    }

    _isBeatIn(lobby, beat) {
        const now = this._now();
        for (const server of lobby.servers.values()) {
            if (server.beat < beat && now - server.heardAt < BEAT_ACTIVE_MS) return false;
        }
        return true;
    }

    _flush(lobby) {
        clearTimeout(lobby.timer);
        lobby.timer = null;

        const now = this._now();
        const waiting = lobby.waiting;
        lobby.waiting = [];
        for (const { server, answer } of waiting) {
            const parts = [];
            for (const [id, other] of lobby.servers) {
                if (id !== server && now - other.heardAt < EXPIRE_MS) parts.push(other.json);
            }
            answer(`{"servers":{${parts.join(',')}}}`);
        }
    }
}

module.exports = { Lobbies, HOLD_MS, EXPIRE_MS };