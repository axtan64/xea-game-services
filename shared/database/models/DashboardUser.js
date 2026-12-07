const { getClient } = require('../client');

/**
 * Someone the owner has let into the admin dashboard, and the games and pages they may see there. The owner isn't
 * one: the dashboard names them in code (services/dashboard/server/lib/access.js)
 */
class DashboardUser {
    static get(robloxId) {
        return getClient().dashboardUser.findUnique({ where: { robloxId: BigInt(robloxId) } });
    }

    // Everyone let in, the first let in first
    static list() {
        return getClient().dashboardUser.findMany({ orderBy: [{ createdAt: 'asc' }, { robloxId: 'asc' }] });
    }

    /**
     * Lets someone in, or changes what they may see.
     * @param {string|number} robloxId Their Roblox user ID.
     * @param {{ rank: string|null, games: string[], areas: string[], addedBy: string|number }} access
     */
    static set(robloxId, { rank, games, areas, addedBy }) {
        const id = BigInt(robloxId);
        return getClient().dashboardUser.upsert({
            where: { robloxId: id },
            create: { robloxId: id, rank, games, areas, addedBy: BigInt(addedBy) },
            update: { rank, games, areas },
        });
    }

    // Takes someone's access away; false if they had none
    static async remove(robloxId) {
        const { count } = await getClient().dashboardUser.deleteMany({ where: { robloxId: BigInt(robloxId) } });
        return count === 1;
    }
}

module.exports = DashboardUser;
