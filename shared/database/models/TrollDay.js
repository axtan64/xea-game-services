const { Prisma } = require('@prisma/client');
const { getClient } = require('../client');
const { LONGEST, dayOf, firstDayOf } = require('../lib/periods');

// The stats that are counted by the day, by the name of their column here and in TrollPlayerStats
const STATS = ['wins', 'timePlayed'];
// The most that one save may add to a day: a save put back from the copy on Roblox (or by hand) isn't today's doing
const MOST_WINS = 100;
const MOST_SECONDS = 24 * 60 * 60;
// How long a ranking is kept before it is worked out again
const KEPT_MS = 60 * 1000;

// By `stat:period`: { at, ranking }, the ranking a promise so that several asks at once are one query
const rankings = new Map();
let tidiedDay = 0;

/**
 * What each player of 1,000 Player Troll Tower did on each day (UTC), for the daily, weekly and monthly leaderboards. Worked
 * out as they are saved, from how much further on the save is than the last, so the game sends nothing for it
 */
class TrollDay {
    /**
     * Adds what a save has over the one before it to today. Call it before that save is written
     * @param {string} robloxId
     * @param {{ wins?: number, timePlayed?: number }} save
     */
    static async noteSave(robloxId, { wins, timePlayed }) {
        if (!Number.isInteger(wins) || !Number.isInteger(timePlayed)) return;

        const id = BigInt(robloxId);
        await getClient().$executeRaw`
            INSERT INTO "TrollDay" ("day", "robloxId", "wins", "timePlayed")
            SELECT ${dayOf(Date.now())}::int, ${id}::bigint,
                LEAST(GREATEST(${wins}::int - COALESCE(s."wins", 0), 0), ${MOST_WINS}::int),
                LEAST(GREATEST(${timePlayed}::int - COALESCE(s."timePlayed", 0), 0), ${MOST_SECONDS}::int)
            FROM (SELECT 1) one LEFT JOIN "TrollPlayerStats" s ON s."robloxId" = ${id}::bigint
            WHERE ${wins}::int > COALESCE(s."wins", 0) OR ${timePlayed}::int > COALESCE(s."timePlayed", 0)
            ON CONFLICT ("day", "robloxId") DO UPDATE SET
                "wins" = "TrollDay"."wins" + EXCLUDED."wins",
                "timePlayed" = "TrollDay"."timePlayed" + EXCLUDED."timePlayed"`;
    }

    /**
     * Everybody who did any of something in the period that is now, most first, ties to the lower user ID. At most a minute old
     * @param {'wins' | 'timePlayed'} stat
     * @param {'day' | 'week' | 'month'} period
     * @returns {Promise<{ places: { robloxId: BigInt, amount: number }[], rankOf: Map<string, number> }>} rankOf has their
     *     places, 1 for the top, by user ID
     */
    static readRanking(stat, period) {
        if (!STATS.includes(stat)) throw new Error(`${stat} is not counted by the day`);

        const key = `${stat}:${period}`;
        const kept = rankings.get(key);
        if (kept && Date.now() - kept.at < KEPT_MS) return kept.ranking;

        const ranking = TrollDay.#rank(stat, period);
        rankings.set(key, { at: Date.now(), ranking });
        // One that failed isn't kept
        ranking.catch(() => rankings.delete(key));
        return ranking;
    }

    static async #rank(stat, period) {
        const now = Date.now();
        await TrollDay.#tidy(now);

        const column = Prisma.raw(`"${stat}"`);
        const places = await getClient().$queryRaw`
            SELECT "robloxId", SUM(${column})::int AS "amount" FROM "TrollDay"
            WHERE "day" >= ${firstDayOf(period, now)}::int
            GROUP BY "robloxId" HAVING SUM(${column}) > 0
            ORDER BY "amount" DESC, "robloxId" ASC`;
        return { places, rankOf: new Map(places.map((place, index) => [String(place.robloxId), index + 1])) };
    }

    // Lets go of the days that are in no period any more, once a day
    static async #tidy(now) {
        const today = dayOf(now);
        if (tidiedDay === today) return;

        tidiedDay = today;
        await getClient().trollDay.deleteMany({ where: { day: { lt: today - LONGEST } } });
    }

    static forget(robloxId) {
        return getClient().trollDay.deleteMany({ where: { robloxId: BigInt(robloxId) } });
    }
}

module.exports = TrollDay;
