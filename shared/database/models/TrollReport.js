const { getClient } = require('../client');
const rules = require('../lib/reportRules');

const BY_PLAYERS = { not: rules.GAME_REPORTER };

// The players' reports of somebody that still count
const stillCounts = (targetId, now) => ({ targetId, reporterId: BY_PLAYERS, countedAt: null, createdAt: { gt: rules.countsSince(now) } });

// Runs `work` in a transaction, one at a time whichever server asked: two reports at once could each be a reporter's last
// of the day, or each make the strike
function oneAtATime(work) {
    return getClient().$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('TrollReport'))`;
        return work(tx, Date.now());
    });
}

// Sets a player's restriction, whether or not they have a row. In SQL so that updatedAt, which Prisma would move, still
// says when the game last saved them
function restrict(tx, targetId, restriction) {
    return tx.$executeRaw`
        INSERT INTO "TrollPlayerStats" ("robloxId", "restriction", "updatedAt")
        VALUES (${targetId}, ${JSON.stringify(restriction)}::jsonb, CURRENT_TIMESTAMP)
        ON CONFLICT ("robloxId") DO UPDATE SET "restriction" = EXCLUDED."restriction"`;
}

/**
 * Players of 1,000 Player Troll Tower reported by others, or noted by the game's own checks (a reporterId of 0). What
 * they lead to is lib/reportRules.js's to say
 */
class TrollReport {
    /**
     * Files a report, and restricts its target if it makes a strike
     * @param {{ reporterId: string, targetId: string, reason: string, detail?: string, jobId: string, crowd: number,
     *     friendIds?: string[], verified?: boolean }} report `verified` says whether its target has Roblox's badge
     * @returns {Promise<Object>} What reportRules.judge says of it
     */
    static file({ reporterId, targetId, reason, detail = null, jobId, crowd, friendIds = [], verified = false }) {
        const report = { reporterId: BigInt(reporterId), targetId: BigInt(targetId), reason, detail, jobId, crowd, friendIds: friendIds.map(BigInt) };

        return oneAtATime(async (tx, now) => {
            const isAutomatic = report.reporterId === rules.GAME_REPORTER;
            const verdict = rules.judge({ ...report, verified }, {
                filedToday: await tx.trollReport.count({
                    where: {
                        reporterId: report.reporterId,
                        ...(isAutomatic && { targetId: report.targetId }),
                        createdAt: { gte: rules.dayStart(now) },
                    },
                }),
                counting: await tx.trollReport.findMany({ where: stillCounts(report.targetId, now), select: { reporterId: true, friendIds: true } }),
                restriction: (await tx.trollPlayerStats.findUnique({
                    where: { robloxId: report.targetId },
                    select: { restriction: true },
                }))?.restriction,
            }, now);

            if (verdict.accepted) await tx.trollReport.create({ data: { ...report, createdAt: new Date(now) } });
            if (verdict.strike) {
                await tx.trollReport.updateMany({ where: stillCounts(report.targetId, now), data: { countedAt: new Date(now) } });
                await restrict(tx, report.targetId, { strikes: verdict.strikes, week: rules.weekOf(now), until: verdict.until });
            }
            return verdict;
        });
    }

    /**
     * The newest reports, newest first
     * @param {{ targetId?: string, reporterId?: string, byPlayers?: boolean, take: number }} which Those of one target
     *     or by one reporter (0 for the game's own), or with byPlayers every one but the game's own
     */
    static list({ targetId, reporterId, byPlayers = false, take }) {
        return getClient().trollReport.findMany({
            where: {
                ...(targetId !== undefined && { targetId: BigInt(targetId) }),
                ...(byPlayers && { reporterId: BY_PLAYERS }),
                ...(reporterId !== undefined && { reporterId: BigInt(reporterId) }),
            },
            orderBy: { createdAt: 'desc' },
            take,
            omit: { friendIds: true },
        });
    }

    // How many more reports a player may file today
    static async reportsLeft(reporterId) {
        const filed = await getClient().trollReport.count({
            where: { reporterId: BigInt(reporterId), createdAt: { gte: rules.dayStart(Date.now()) } },
        });
        return Math.max(0, rules.REPORTS_A_DAY - filed);
    }

    /**
     * How often players have reported each of some players this week
     * @param {(string | BigInt)[]} targetIds
     * @returns {Promise<Map<string, number>>} By user ID; one nobody reported isn't in it
     */
    static async countThisWeek(targetIds) {
        const rows = await getClient().trollReport.groupBy({
            by: ['targetId'],
            where: { targetId: { in: targetIds.map(BigInt) }, reporterId: BY_PLAYERS, createdAt: { gte: rules.weekStart(Date.now()) } },
            _count: { _all: true },
        });
        return new Map(rows.map((row) => [String(row.targetId), row._count._all]));
    }

    // The players restricted now: [{ robloxId, restriction }]. It reads every player's row, which is fine for a page
    // that only the dashboard's few people open
    static listRestricted(take = 100) {
        return getClient().trollPlayerStats.findMany({
            where: { restriction: { path: ['until'], gt: Math.floor(Date.now() / 1000) } },
            orderBy: { robloxId: 'asc' },
            take,
            select: { robloxId: true, restriction: true },
        });
    }

    // Lifts a player's restriction and forgets this week's strikes, and the reports that still count, which would give
    // them another at once
    static clearRestriction(targetId) {
        const id = BigInt(targetId);

        return oneAtATime(async (tx, now) => {
            await tx.trollReport.updateMany({ where: stillCounts(id, now), data: { countedAt: new Date(now) } });
            await restrict(tx, id, {});
        });
    }
}

module.exports = TrollReport;