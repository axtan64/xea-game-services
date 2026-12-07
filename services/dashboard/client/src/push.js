// This browser's side of the dashboard's notifications (server/lib/push.js): whether it can show them, and
// subscribing it through the service worker (public/sw.js), which shows them while no dashboard page is open

export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// 'granted', 'denied' or 'default' (not asked yet), or 'unsupported'
export const permission = () => (canPush() ? Notification.permission : 'unsupported');

function decodeKey(base64url) {
    const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=');
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

// Whether a subscription was made with the server's key: one made before the server's keys were made again can't be
// sent to
function isMadeWith(subscription, key) {
    const used = subscription.options?.applicationServerKey;
    if (!used) return false;
    const bytes = new Uint8Array(used);
    return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
}

/**
 * This browser's subscription, if it has one the server can send to.
 * @param {string|null} publicKey The server's key, from /api/account.
 */
export async function getSubscription(publicKey) {
    if (!canPush() || !publicKey || Notification.permission !== 'granted') return null;

    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = await registration?.pushManager.getSubscription();
    return subscription && isMadeWith(subscription, decodeKey(publicKey)) ? subscription : null;
}

/**
 * Asks to show notifications, then subscribes this browser. Call it straight from a click, before any other await:
 * some browsers only ask during one.
 * @param {string|null} publicKey The server's key, from /api/account.
 * @returns {Promise<PushSubscription>}
 * @throws {Error} Saying why, if this browser can't or won't
 */
export async function subscribe(publicKey) {
    if (!canPush()) throw new Error('This browser can\'t show notifications from a website.');
    const answer = await Notification.requestPermission();
    if (answer === 'denied')
        throw new Error('Notifications are blocked for this site. Allow them in the site\'s settings (the icon left of the address), then save again.');
    if (answer !== 'granted') throw new Error('Notifications weren\'t allowed, so there\'d be nowhere to tell you.');
    if (!publicKey) throw new Error('The server can\'t send notifications until DASHBOARD_ENCRYPTION_KEY is set.');

    await navigator.serviceWorker.register('/sw.js');
    const registration = await navigator.serviceWorker.ready;
    const key = decodeKey(publicKey);

    const existing = await registration.pushManager.getSubscription();
    if (existing && isMadeWith(existing, key)) return existing;
    if (existing) await existing.unsubscribe();
    return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}
