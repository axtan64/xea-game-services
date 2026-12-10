const { PlayerReminder } = require('database');
const { sendUserNotification } = require('./communication');

const INTERVAL_MS = 60 * 1000;
// How many are sent a minute, and at once: well inside Open Cloud's limits, and a backlog clears over the next minutes
const BATCH = 300;
const AT_ONCE = 10;
// One this late (the service was down) is dropped: it was timed for when the player was last playing
const LATE_MS = 3 * 60 * 60 * 1000;

/**
 * Sends one reminder. Each is taken off the list first, so it is sent at most once whatever happens: a player never
 * hears twice, and Roblox refuses most failures for good (they haven't allowed notifications, or had one today)
 * @returns {Promise<string>} What became of it: sent, refused (Roblox wouldn't), failed, dropped or gone
 */
async function sendReminder(reminder, now = Date.now()) {
    if (!await PlayerReminder.claim(reminder)) return 'gone';

    const { game, userId, messageId, parameters, category, sendAt } = reminder;
    if (now - sendAt.getTime() > LATE_MS || !game.robloxUniverseId || !game.robloxOpenCloudApiKey) return 'dropped';

    try {
        await sendUserNotification(game, {
            userId: String(userId),
            messageId,
            parameters: parameters ?? undefined,
            category: category ?? undefined,
        });
        return 'sent';
    } catch (err) {
        // 401 and 403 can be the key as well as the player, so the message is kept for the summary line
        sendReminder.lastError = err.message;
        return err.robloxStatus >= 400 && err.robloxStatus < 500 ? 'refused' : 'failed';
    }
}

async function sendDue() {
    const due = await PlayerReminder.listDue(BATCH);
    const tally = {};
    for (let i = 0; i < due.length; i += AT_ONCE) {
        const results = await Promise.all(due.slice(i, i + AT_ONCE).map((reminder) => sendReminder(reminder)));
        for (const result of results) tally[result] = (tally[result] ?? 0) + 1;
    }
    if (due.length > 0) {
        const trouble = tally.refused || tally.failed ? ` (last refusal: ${sendReminder.lastError})` : '';
        console.log(`[reminders] ${Object.entries(tally).map(([result, count]) => `${count} ${result}`).join(', ')}${trouble}`);
    }
    return tally;
}

// Sends what is due every minute, one pass at a time
function startReminderSender() {
    const tick = async () => {
        try {
            await sendDue();
        } catch (err) {
            console.error('[reminders] Could not read the reminders due:', err.message);
        }
        setTimeout(tick, INTERVAL_MS);
    };
    setTimeout(tick, INTERVAL_MS);
}

module.exports = { startReminderSender, sendDue, sendReminder };
