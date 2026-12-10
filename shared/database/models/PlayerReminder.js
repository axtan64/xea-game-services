const { getClient } = require('../client');

/**
 * The one Roblox notification waiting for a player who has left a game, sent once they have been away long enough
 * unless they come back first
 */
class PlayerReminder {
    /**
     * Sets a player's reminder, in place of any they had
     * @param {{ gameId: string, userId: string|number, messageId: string, parameters?: Object, category?: string, sendAt: Date }} reminder
     */
    static set({ gameId, userId, messageId, parameters, category, sendAt }) {
        const id = { gameId, userId: BigInt(userId) };
        const data = { messageId, parameters: parameters ?? undefined, category: category ?? null, sendAt };
        return getClient().playerReminder.upsert({
            where: { gameId_userId: id },
            create: { ...id, ...data },
            update: data,
        });
    }

    // Takes back a player's reminder; answers whether they had one
    static async cancel(gameId, userId) {
        const { count } = await getClient().playerReminder.deleteMany({ where: { gameId, userId: BigInt(userId) } });
        return count > 0;
    }

    /**
     * The reminders due by now, longest waiting first, each with its game's Roblox config
     * @param {number} limit The most to read
     */
    static listDue(limit) {
        return getClient().playerReminder.findMany({
            where: { sendAt: { lte: new Date() } },
            orderBy: { sendAt: 'asc' },
            take: limit,
            include: { game: { select: { id: true, slug: true, robloxUniverseId: true, robloxOpenCloudApiKey: true } } },
        });
    }

    /**
     * Takes a due reminder off the list to send it, unless the player came back, or left again, since it was read
     * @returns {Promise<boolean>} Whether it is the caller's to send
     */
    static async claim({ gameId, userId, sendAt }) {
        const { count } = await getClient().playerReminder.deleteMany({ where: { gameId, userId, sendAt } });
        return count > 0;
    }
}

module.exports = PlayerReminder;
