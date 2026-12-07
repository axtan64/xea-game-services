const { getClient } = require('../client');

// The columns a kind of target is kept in
const FIELDS = { robux: 'robuxAt', pending: 'pendingAt' };

/**
 * What each dashboard user wants to be told about the linked Roblox account: a browser notification once its Robux
 * or pending Robux reaches a target. A target is cleared as it is told, so each is told once
 */
class DashboardAlert {
    // A person's targets, or null if they never set any
    static get(robloxId) {
        return getClient().dashboardAlert.findUnique({ where: { robloxId: BigInt(robloxId) } });
    }

    // Everyone with a target still to reach
    static listArmed() {
        return getClient().dashboardAlert.findMany({
            where: { OR: [{ robuxAt: { not: null } }, { pendingAt: { not: null } }] },
        });
    }

    /**
     * Sets a person's targets; null for none.
     * @param {string|number} robloxId
     * @param {{ robux: number|null, pending: number|null }} targets
     */
    static set(robloxId, { robux, pending }) {
        const id = BigInt(robloxId);
        const data = { robuxAt: robux, pendingAt: pending };
        return getClient().dashboardAlert.upsert({ where: { robloxId: id }, create: { robloxId: id, ...data }, update: data });
    }

    /**
     * Clears a target that has been reached and notes it, if it is still set as it was read: false if it was changed
     * or claimed meanwhile, so it is told once.
     * @param {'robux'|'pending'} kind
     * @param {number} target The target as read.
     * @param {object} notice What was reached, kept as `lastNotice`.
     */
    static async claim(robloxId, kind, target, notice) {
        const field = FIELDS[kind];
        const { count } = await getClient().dashboardAlert.updateMany({
            where: { robloxId: BigInt(robloxId), [field]: target },
            data: { [field]: null, lastNotice: notice },
        });
        return count > 0;
    }

    // Replaces the note of the last target reached (with how many browsers were told, once that is known)
    static note(robloxId, notice) {
        return getClient().dashboardAlert.updateMany({ where: { robloxId: BigInt(robloxId) }, data: { lastNotice: notice } });
    }

    static remove(robloxId) {
        return getClient().dashboardAlert.deleteMany({ where: { robloxId: BigInt(robloxId) } });
    }
}

module.exports = DashboardAlert;
