const { getClient } = require('../client');

class UnknownStatFieldError extends Error {
    constructor(fields) {
        super(`Unknown stat field(s): ${fields.join(', ')}`);
        this.fields = fields;
    }
}

/**
 * Get the "interface" to interact with user data for a specific Roblox game
 * @param {string} prismaModelName The Prisma client's name for the model, e.g. "malPlayerStats"
 * @param {string[]} fields The stats a save may hold
 * @param {{ boards?: Object<string, string>, boardFields?: Object }} [leaderboards] For a game with leaderboards, its
 *     boards, { [board]: ranked stat }, each stat with an index of its own, and what each place on one carries (a
 *     Prisma select)
 */
function createPlayerStatsModel(prismaModelName, fields, { boards, boardFields } = {}) {
    function checkRanked(field) {
        if (!Object.values(boards ?? {}).includes(field))
            throw new Error(`${field} is not a ranked stat`);
    }

    // Scan the user's save file, and remove any stats that don't appear in the respective Prisma Schema
    function sanitize(data = {}) {
        const unknown = Object.keys(data).filter((key) => !fields.includes(key));

        if (unknown.length > 0)
            throw new UnknownStatFieldError(unknown);

        return fields.reduce((stats, key) => {
            if (data[key] !== undefined) stats[key] = data[key];
            return stats;
        }, {});
    }

    const delegate = () => getClient()[prismaModelName];

    return class {
        // The model as prisma/schema.prisma names it, e.g. "MalPlayerStats" (lib/schemaColumns reads its columns)
        static get schemaModel() {
            return prismaModelName[0].toUpperCase() + prismaModelName.slice(1);
        }

        static get(robloxId) {
            return delegate().findUnique({ where: { robloxId: BigInt(robloxId) } });
        }

        static create(robloxId, data) {
            const stats = sanitize(data);
            return delegate().create({ data: { robloxId: BigInt(robloxId), ...stats } });
        }

        // Create if missing, merge given fields if it already exists.
        static async upsert(robloxId, data) {
            const stats = sanitize(data);
            const id = BigInt(robloxId);

            return delegate().upsert({
                where: { robloxId: id },
                create: { robloxId: id, ...stats },
                update: stats,
            });
        }

        static update(robloxId, data) {
            const stats = sanitize(data);
            return delegate().update({ where: { robloxId: BigInt(robloxId) }, data: stats });
        }

        // Changes fields without moving updatedAt, so it still says when the game last saved the player: the
        // dashboard tells by it whether a live server is holding their stats (and would write its own back). Null
        // for a player with no stats
        static async updateQuietly(robloxId, data) {
            const stats = sanitize(data);
            const id = BigInt(robloxId);
            const current = await delegate().findUnique({ where: { robloxId: id }, select: { updatedAt: true } });
            if (!current) return null;

            return delegate().update({ where: { robloxId: id }, data: { ...stats, updatedAt: current.updatedAt } });
        }

        static delete(robloxId) {
            return delegate().delete({ where: { robloxId: BigInt(robloxId) } });
        }

        // How many players have stats in this game: everyone who has ever played it
        static count() {
            return delegate().count();
        }

        // The game's boards, by the name the leaderboards routes answer under (services/users/api/leaderboards.js);
        // undefined for a game with none
        static BOARDS = boards;

        // The players with the most of a ranked stat, most first, each with the board's fields (or `select`'s)
        static top(field, limit, select = boardFields) {
            checkRanked(field);

            return delegate().findMany({
                where: { [field]: { gt: 0 } },
                orderBy: [{ [field]: 'desc' }, { robloxId: 'asc' }],
                take: limit,
                select,
            });
        }

        // Where a player stands on a ranked stat's board, 1 for the top (ties go to the lower id, as in top), or null
        // with none of it. One count over the stat's index of the players above them
        static async rank(field, robloxId) {
            checkRanked(field);

            const id = BigInt(robloxId);
            const row = await delegate().findUnique({ where: { robloxId: id }, select: { [field]: true } });
            const mine = row?.[field] ?? 0;
            if (!(mine > 0)) return null;

            const above = await delegate().count({
                where: { OR: [{ [field]: { gt: mine } }, { [field]: mine, robloxId: { lt: id } }] },
            });
            return above + 1;
        }
    };
}

module.exports = { createPlayerStatsModel, UnknownStatFieldError };