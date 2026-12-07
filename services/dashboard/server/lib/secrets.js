const crypto = require('crypto');

// Encrypts a secret the dashboard must keep in the database (the Account tab's Roblox session) with AES-256-GCM under
// DASHBOARD_ENCRYPTION_KEY, 32 random bytes as 64 hex characters (`openssl rand -hex 32`) that live only in the Pi's
// deployment/.env. A copy of the database alone (a pg_dump, a backup of the volume) can't use what it holds. Each
// secret is bound to a label, such as the account it belongs to, so one row's ciphertext can't be passed off as
// another's. Never log what goes in or comes out
const VERSION = 'v1';
const KEY_HEX = /^[0-9a-f]{64}$/i;

function readKey() {
    const hex = process.env.DASHBOARD_ENCRYPTION_KEY ?? '';
    return KEY_HEX.test(hex) ? Buffer.from(hex, 'hex') : null;
}

// Whether a key is set, so secrets can be kept
const isReady = () => Boolean(readKey());

/**
 * @param {string} text The secret.
 * @param {string} label What it is for, which decrypting must name again.
 * @returns {string} "v1.<iv>.<tag>.<ciphertext>", base64url
 */
function seal(text, label) {
    const key = readKey();
    if (!key) throw new Error('DASHBOARD_ENCRYPTION_KEY isn\'t set (64 hex characters)');

    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(label, 'utf8'));
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);

    return [VERSION, iv, cipher.getAuthTag(), data].map((part) => (typeof part === 'string' ? part : part.toString('base64url'))).join('.');
}

/**
 * @param {string} sealed What seal() gave.
 * @param {string} label The label it was sealed with.
 * @returns {string} The secret.
 * @throws If the key is missing or not the one it was sealed with, or the label or ciphertext differ
 */
function open(sealed, label) {
    const key = readKey();
    if (!key) throw new Error('DASHBOARD_ENCRYPTION_KEY isn\'t set (64 hex characters)');

    const [version, iv, tag, data] = String(sealed).split('.');
    if (version !== VERSION || !iv || !tag || !data) throw new Error('Not a secret this dashboard sealed');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAAD(Buffer.from(label, 'utf8'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

module.exports = { isReady, seal, open };
