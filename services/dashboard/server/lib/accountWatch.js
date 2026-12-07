// Reads the linked Roblox account every minute, as the Discord bot reads the group's funds, so the Account tab is at
// most a minute behind and each person's targets (DashboardAlert) are checked while nobody has it open. A target
// reached is told to that person's browsers (lib/push) and cleared, so each is told once. Saving a target refuses one
// already reached (api/account.js), so reaching one means the figure has risen to or past it since
const { DashboardAlert } = require('database');
const { canSeeArea, getAccess } = require('./access');
const { readLinked } = require('./linkedAccount');
const push = require('./push');

const POLL_MS = 60 * 1000;

// Each kind of target: the figure it watches, and how a notification names it
const KINDS = {
    robux: {
        title: (target) => `Robux reached ${robux(target)}`,
        body: (value) => `The account has ${robux(value)} to spend.`,
    },
    pending: {
        title: (target) => `Pending reached ${robux(target)}`,
        body: (value) => `Pending Robux is now ${robux(value)}.`,
    },
};

function robux(amount) {
    return `R$ ${amount.toLocaleString('en-US')}`;
}

// Whether a person may still be told about the account: let into the dashboard, with its Account tab
async function canBeTold(robloxId) {
    return canSeeArea(await getAccess(String(robloxId)), 'account');
}

// Tells one person their target was reached, if it is still theirs to be told
async function tell(alert, kind, target, value) {
    // Someone who has lost the Account tab keeps the target, untold, in case it is given back
    if (!(await canBeTold(alert.robloxId))) return;

    const notice = { kind, target, value, at: new Date().toISOString() };
    if (!(await DashboardAlert.claim(alert.robloxId, kind, target, notice))) return;

    const browsers = await push.sendTo(alert.robloxId, {
        title: KINDS[kind].title(target),
        body: KINDS[kind].body(value),
        url: '/account',
        tag: `account-${kind}-${target}`,
    });
    await DashboardAlert.note(alert.robloxId, { ...notice, browsers });
    console.log(`[account] Told ${alert.robloxId} that ${kind} reached ${target} (${browsers} browser${browsers === 1 ? '' : 's'})`);
}

/**
 * Tells everyone whose target the figures have reached.
 * @param {{ robux: number|null, pending: number|null }} figures
 */
async function checkTargets(figures) {
    for (const alert of await DashboardAlert.listArmed()) {
        for (const kind of Object.keys(KINDS)) {
            const target = alert[`${kind}At`];
            const value = figures[kind];
            if (target == null || !Number.isFinite(value) || value < target) continue;

            try {
                await tell(alert, kind, target, value);
            } catch (err) {
                console.error(`[account] Telling ${alert.robloxId} that ${kind} reached ${target} failed:`, err);
            }
        }
    }
}

/**
 * Tells everyone waiting on a target that they won't be told until a new session is linked, as Roblox has just
 * refused the one held. Called once, by whatever read found it refused.
 */
async function tellPaused() {
    for (const alert of await DashboardAlert.listArmed()) {
        if (!(await canBeTold(alert.robloxId))) continue;

        await push.sendTo(alert.robloxId, {
            title: 'Robux alerts paused',
            body: 'Roblox signed out the session the dashboard reads the account with. They resume once a new one is linked on the Account tab.',
            url: '/account',
            tag: 'account-paused',
        });
    }
}

let isPolling = false;
// The last read's problem, logged only as it changes so a lasting one isn't logged every minute
let lastError = null;

async function poll() {
    // A slow read is left to finish rather than piled on
    if (isPolling) return;
    isPolling = true;

    try {
        const state = await readLinked({ refresh: true });
        if (!state.linked) return;

        if (state.justRefused) {
            console.log('[account] Roblox refused the linked session; it isn\'t read again until a new one is linked');
            await tellPaused();
        }

        const error = state.refusedAt ? null : state.error;
        if (error && error !== lastError) console.error(`[account] Reading the linked account failed: ${error}`);
        lastError = error;

        if (state.figures) await checkTargets(state.figures);
    } finally {
        isPolling = false;
    }
}

function startAccountWatch() {
    const run = () => poll().catch((err) => console.error('[account] Reading the linked account failed:', err));
    run();
    setInterval(run, POLL_MS);
}

module.exports = { startAccountWatch, tellPaused };
