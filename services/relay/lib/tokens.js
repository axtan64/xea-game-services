const crypto = require('crypto');

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

/**
 * Reads which game each token belongs to. Only hashes are configured, as the gateway does, and with no database:
 * this service must run anywhere, including away from the Pi.
 *
 * @param {string} text "slug:sha256hex,slug:sha256hex"
 * @returns {(authorization?: string) => string | null} Gives the game's slug for an Authorization header
 */
module.exports.readTokens = (text = '') => {
    const games = new Map();
    for (const entry of text.split(',').map((part) => part.trim()).filter(Boolean)) {
        const match = /^([a-z0-9-]+):([0-9a-f]{64})$/.exec(entry);
        if (!match) throw new Error('RELAY_TOKENS must be "slug:<sha256 of the token>", separated by commas');
        games.set(match[2], match[1]);
    }

    return (authorization) => {
        if (!authorization?.startsWith('Bearer ')) return null;
        return games.get(hash(authorization.slice(7))) ?? null;
    };
};

module.exports.hash = hash;