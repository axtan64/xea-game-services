const { getClient } = require('../client');

/**
 * The browsers each dashboard user let show notifications (the Web Push API): where each one's push service takes
 * messages for it, and the keys they are encrypted to. An endpoint is as good as a password for sending to that
 * browser, so it is never logged or sent to anyone else
 */
class DashboardPushSubscription {
    /**
     * Keeps a browser's subscription for a person; a browser already kept moves to whoever saved it last.
     * @param {{ endpoint: string, robloxId: string|number, p256dh: string, auth: string }} subscription
     */
    static save({ endpoint, robloxId, p256dh, auth }) {
        const data = { robloxId: BigInt(robloxId), p256dh, auth };
        return getClient().dashboardPushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data });
    }

    static forUser(robloxId) {
        return getClient().dashboardPushSubscription.findMany({ where: { robloxId: BigInt(robloxId) } });
    }

    static count(robloxId) {
        return getClient().dashboardPushSubscription.count({ where: { robloxId: BigInt(robloxId) } });
    }

    // Forgets a browser, as its push service says it is gone
    static remove(endpoint) {
        return getClient().dashboardPushSubscription.deleteMany({ where: { endpoint } });
    }

    static removeUser(robloxId) {
        return getClient().dashboardPushSubscription.deleteMany({ where: { robloxId: BigInt(robloxId) } });
    }

    // Forgets every browser, as the keys that sign messages to them are made again
    static removeAll() {
        return getClient().dashboardPushSubscription.deleteMany({});
    }
}

module.exports = DashboardPushSubscription;
