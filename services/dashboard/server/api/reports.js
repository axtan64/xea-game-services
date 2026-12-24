const { Router } = require('express');
const { REPORT_MODELS_BY_SLUG, reportRules } = require('database');
const { describeRestriction } = require('../lib/describe');
const { hasReports } = require('../lib/games');
const { getProfiles } = require('../lib/roblox');

const reportsRouter = Router({ mergeParams: true });

// How many of the newest reports the page shows, and how many of the game's own entries
const RECENT = 100;
const RECENT_AUTOMATIC = 50;

// Players' reports of one another, who they have got restricted now, and what the game's own checks noted, which counts towards nothing
reportsRouter.get('/', async (req, res) => {
    const { game } = req;
    if (!hasReports(game)) return res.status(404).json({ error: `${game.name} has no player reports` });

    const model = REPORT_MODELS_BY_SLUG[game.slug];
    const [reports, automatic, restricted] = await Promise.all([
        model.list({ byPlayers: true, take: RECENT }),
        model.list({ reporterId: reportRules.GAME_REPORTER, take: RECENT_AUTOMATIC }),
        model.listRestricted(),
    ]);
    const targets = [...new Set([...reports, ...automatic].map((report) => String(report.targetId))
        .concat(restricted.map((player) => String(player.robloxId))))];
    const [thisWeek, people] = await Promise.all([
        model.countThisWeek(targets),
        getProfiles([...targets, ...reports.map((report) => String(report.reporterId))]),
    ]);

    const describe = (report) => ({
        id: report.id,
        at: report.createdAt,
        target: people[String(report.targetId)],
        reason: report.reason,
        detail: report.detail,
        // How often players have reported them since Monday, UTC
        targetThisWeek: thisWeek.get(String(report.targetId)) ?? 0,
    });
    res.json({
        reports: reports.map((report) => ({
            ...describe(report),
            reporter: people[String(report.reporterId)],
            isUsedUp: report.countedAt !== null,
        })),
        automatic: automatic.map(describe),
        restricted: restricted.map((player) => ({
            profile: people[String(player.robloxId)],
            ...describeRestriction(player.restriction),
            thisWeek: thisWeek.get(String(player.robloxId)) ?? 0,
        })),
    });
});

module.exports = reportsRouter;