const { createServer } = require('./lib/server');
const { readTokens } = require('./lib/tokens');

const PORT = process.env.PORT || 3010;

if (!process.env.RELAY_TOKENS) {
    console.error('RELAY_TOKENS is not set, so no game could connect. See deployment/README.md, "The relay".');
    process.exit(1);
}

createServer(readTokens(process.env.RELAY_TOKENS)).listen(PORT, () => {
    console.log(`Relay running on port ${PORT}`);
});