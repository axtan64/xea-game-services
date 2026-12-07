// Browser notifications from the dashboard (the Web Push API), sent by the server so they arrive with no page open:
// the browser's push service holds each message until the browser is online, and its service worker (client/public/
// sw.js) shows it. Messages are encrypted to the browser's own keys, so the push service can't read them. The VAPID
// keys that sign them are made the first time they are needed and kept in the Setting table, the private one sealed
// (lib/secrets), so no deploy step is needed beyond DASHBOARD_ENCRYPTION_KEY
const webpush = require('web-push');
const { DashboardPushSubscription, Setting } = require('database');
const secrets = require('./secrets');

const PUBLIC_KEY = 'DASHBOARD_PUSH_PUBLIC_KEY';
const PRIVATE_KEY = 'DASHBOARD_PUSH_PRIVATE_KEY';
const SEAL_LABEL = 'web-push-vapid';
// A browser offline longer than this misses the message: a target reached a day ago isn't news
const TTL_SECONDS = 24 * 60 * 60;
const TIMEOUT_MS = 10 * 1000;

// The push services browsers use (Chrome, Edge, Firefox, Safari, and those built on them). A subscription naming any
// other host is refused, so the server only ever posts to these, never to an address a user made up
const PUSH_HOSTS = [
    /^fcm\.googleapis\.com$/,
    /(^|\.)push\.services\.mozilla\.com$/,
    /(^|\.)notify\.windows\.com$/,
    /(^|\.)push\.apple\.com$/,
];

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

// Who the messages say they are from, which push services may use to reach whoever runs the server: the dashboard's
// own address, never a person's email
function subject() {
    try {
        const url = new URL(process.env.ROBLOX_OAUTH_REDIRECT_URI);
        if (url.protocol === 'https:') return url.origin;
    } catch {
        // Not set, as when run locally
    }
    return 'https://www.xea-dev.com';
}

async function loadKeys() {
    if (!secrets.isReady()) return null;

    const [publicKey, sealed] = await Promise.all([Setting.get(PUBLIC_KEY), Setting.get(PRIVATE_KEY)]);
    if (publicKey && sealed) {
        try {
            return { publicKey, privateKey: secrets.open(sealed, SEAL_LABEL) };
        } catch {
            console.warn('[push] The stored VAPID key can\'t be opened with this DASHBOARD_ENCRYPTION_KEY: making new keys, so each browser must save its targets again');
        }
    }

    // Browsers subscribed with the old public key can't be sent to with the new one
    const keys = webpush.generateVAPIDKeys();
    await DashboardPushSubscription.removeAll();
    await Setting.set(PRIVATE_KEY, secrets.seal(keys.privateKey, SEAL_LABEL));
    await Setting.set(PUBLIC_KEY, keys.publicKey);
    console.log('[push] Made the VAPID keys browser notifications are signed with');
    return keys;
}

let keysPromise = null;

// The keys, made once; null if DASHBOARD_ENCRYPTION_KEY isn't set
function getKeys() {
    keysPromise ??= loadKeys().catch((err) => {
        keysPromise = null;
        throw err;
    });
    return keysPromise;
}

/**
 * The key a browser subscribes with (PushManager's applicationServerKey).
 * @returns {Promise<string|null>} base64url, or null if notifications can't be sent
 */
async function getPublicKey() {
    return (await getKeys())?.publicKey ?? null;
}

/**
 * Reads a browser's subscription as PushSubscription.toJSON() gives it.
 * @returns {{ endpoint: string, p256dh: string, auth: string } | null} null if it isn't one, or names a push service
 *     the server won't post to
 */
function readSubscription(body) {
    const endpoint = body?.endpoint;
    const p256dh = body?.keys?.p256dh;
    const auth = body?.keys?.auth;
    if (typeof endpoint !== 'string' || endpoint.length > 2048) return null;
    if (typeof p256dh !== 'string' || p256dh.length < 80 || p256dh.length > 100 || !BASE64URL.test(p256dh)) return null;
    if (typeof auth !== 'string' || auth.length < 16 || auth.length > 32 || !BASE64URL.test(auth)) return null;

    let url;
    try {
        url = new URL(endpoint);
    } catch {
        return null;
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (!PUSH_HOSTS.some((host) => host.test(url.hostname))) return null;

    return { endpoint, p256dh, auth };
}

/**
 * Sends a notification to every browser a person let show them. A browser whose push service says it is gone is
 * forgotten.
 * @param {string|bigint} robloxId
 * @param {{ title: string, body: string, url?: string, tag?: string }} message
 * @returns {Promise<number>} How many browsers took it
 */
async function sendTo(robloxId, message) {
    const keys = await getKeys();
    if (!keys) return 0;

    const subscriptions = await DashboardPushSubscription.forUser(robloxId);
    const payload = JSON.stringify(message);
    const options = {
        vapidDetails: { subject: subject(), publicKey: keys.publicKey, privateKey: keys.privateKey },
        TTL: TTL_SECONDS,
        urgency: 'high',
        timeout: TIMEOUT_MS,
    };

    const sent = await Promise.all(subscriptions.map(async ({ endpoint, p256dh, auth }) => {
        try {
            await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, payload, options);
            return true;
        } catch (err) {
            // The endpoint is as good as a password for that browser, so only its host is logged
            const host = new URL(endpoint).hostname;
            if (err.statusCode === 404 || err.statusCode === 410) {
                await DashboardPushSubscription.remove(endpoint);
                console.log(`[push] A browser on ${host} has stopped taking notifications, so it is forgotten`);
            } else {
                console.error(`[push] A notification to a browser on ${host} failed:`, err.statusCode ?? err.message);
            }
            return false;
        }
    }));
    return sent.filter(Boolean).length;
}

module.exports = { getPublicKey, readSubscription, sendTo };
