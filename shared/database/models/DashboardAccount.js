const { getClient } = require('../client');

/**
 * The Roblox account the dashboard's Account tab reads. `session` is only ever ciphertext here: the dashboard
 * encrypts it before it is stored and decrypts it only to call Roblox (services/dashboard/server/lib/secrets.js)
 */
class DashboardAccount {
    // The linked account, or null
    static get() {
        return getClient().dashboardAccount.findFirst();
    }

    /**
     * Links an account in place of any linked before, so there is only ever one.
     * @param {{ robloxId: string|number, session: string, linkedBy: string|number }} account `session` encrypted
     */
    static async link({ robloxId, session, linkedBy }) {
        const id = BigInt(robloxId);
        const [, row] = await getClient().$transaction([
            getClient().dashboardAccount.deleteMany({ where: { robloxId: { not: id } } }),
            getClient().dashboardAccount.upsert({
                where: { robloxId: id },
                create: { robloxId: id, session, linkedBy: BigInt(linkedBy) },
                update: { session, linkedBy: BigInt(linkedBy), refusedAt: null },
            }),
        ]);
        return row;
    }

    // Notes that Roblox refused the session, so it isn't tried again until a new one is linked
    static markRefused(robloxId) {
        return getClient().dashboardAccount.updateMany({
            where: { robloxId: BigInt(robloxId), refusedAt: null },
            data: { refusedAt: new Date() },
        });
    }

    // Forgets the linked account; false if there was none
    static async unlink() {
        const { count } = await getClient().dashboardAccount.deleteMany({});
        return count > 0;
    }
}

module.exports = DashboardAccount;
