import { useState } from 'react';
import { api, useApi } from '../api.js';
import { Badge, Callout, ErrorText, IconButton, Loading, Notice, Page, Person, SectionTitle, Stat } from '../components.jsx';
import { dateTime, robux, timeAgo } from '../format.js';
import { Icon } from '../icons.jsx';
import { useConfirm } from '../ui.jsx';

const FRAMES = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']];

// Roblox's names for its totals (server/lib/robloxAccount.js passes on every one), in the order they're listed:
// what came in, what went out, then the sums. A kind not named here is still listed, by its own name
const TOTAL_LABELS = {
    salesTotal: 'Sales of goods',
    premiumPayoutsTotal: 'Premium payouts',
    groupPayoutsTotal: 'Group payouts',
    groupPremiumPayoutsTotal: 'Group Premium payouts',
    creatorRewardsPayoutsTotal: 'Creator Rewards',
    adsRevsharePayoutsTotal: 'Ads revenue share',
    groupAdsRevsharePayoutsTotal: 'Group ads revenue share',
    subscriptionsRevshareTotal: 'Subscriptions',
    groupSubscriptionsRevshareTotal: 'Group subscriptions',
    privateServerEngagementPayoutsTotal: 'Private server payouts',
    affiliateSalesTotal: 'Commissions',
    affiliatePayoutTotal: 'Affiliate payouts',
    subscriptionReferralPayoutsTotal: 'Subscription referrals',
    licensingPaymentTotal: 'Licensing',
    publishingAdvanceRebatesTotal: 'Publishing advance rebates',
    premiumStipendsTotal: 'Premium stipends',
    currencyPurchasesTotal: 'Robux bought',
    tradeSystemEarningsTotal: 'Trades in',
    incomingRobuxTransferTotal: 'Transfers in',
    robloxSelectIncomingTotal: 'Roblox Select in',
    adRewardsTotal: 'Ad rewards',
    csAdjustmentTotal: 'Support adjustments',
    purchasesTotal: 'Purchases',
    developerExchangeTotal: 'DevEx',
    adSpendTotal: 'Ad spend',
    individualToGroupTotal: 'Sent to groups',
    tradeSystemCostsTotal: 'Trades out',
    outgoingRobuxTransferTotal: 'Transfers out',
    robloxSelectOutgoingTotal: 'Roblox Select out',
    subscriptionsRevshareOutgoingTotal: 'Subscriptions out',
    groupSubscriptionsRevshareOutgoingTotal: 'Group subscriptions out',
    licensingPaymentClawbackOutgoingTotal: 'Licensing clawbacks',
    incomingRobuxTotal: 'Incoming, in all',
    outgoingRobuxTotal: 'Outgoing, in all',
    pendingRobuxTotal: 'Pending',
};
// Always listed, even at nothing
const SUMS = ['incomingRobuxTotal', 'outgoingRobuxTotal', 'pendingRobuxTotal'];

const labelFor = (key) => TOTAL_LABELS[key] ?? key.replace(/Total$/, '').replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

function Totals({ totals }) {
    const keys = [...new Set(FRAMES.flatMap(([frame]) => Object.keys(totals[frame] ?? {})))];
    const order = Object.keys(TOTAL_LABELS);
    const rank = (key) => (order.includes(key) ? order.indexOf(key) : order.indexOf('incomingRobuxTotal') - 0.5);
    const rows = keys
        .filter((key) => SUMS.includes(key) || FRAMES.some(([frame]) => totals[frame]?.[key]))
        .sort((a, b) => rank(a) - rank(b));

    return (
        <div className="table-wrap">
            <table className="table">
                <thead>
                    <tr><th>Kind</th>{FRAMES.map(([frame, label]) => <th className="right" key={frame}>{label}</th>)}</tr>
                </thead>
                <tbody>
                    {rows.map((key) => (
                        <tr key={key}>
                            <td>{SUMS.includes(key) ? <strong>{labelFor(key)}</strong> : labelFor(key)}</td>
                            {FRAMES.map(([frame]) => (
                                <td className="right nowrap" key={frame}>{totals[frame]?.[key] != null ? robux(totals[frame][key]) : '—'}</td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function Sales({ sales }) {
    if (sales.length === 0) return <p className="muted">No sales yet.</p>;

    return (
        <div className="table-wrap">
            <table className="table">
                <thead><tr><th>When</th><th>Item</th><th>Buyer</th><th className="right">Robux</th></tr></thead>
                <tbody>
                    {sales.map((sale, index) => (
                        <tr key={sale.id || index}>
                            <td className="nowrap" data-tip={dateTime(sale.at)}>{timeAgo(sale.at)}</td>
                            <td>
                                {sale.item ?? <span className="muted">unnamed</span>}
                                {sale.place ? <span className="muted"> · {sale.place}</span> : null}
                            </td>
                            <td>{sale.buyer?.name ?? <span className="muted">{sale.buyer?.id ?? '—'}</span>}</td>
                            <td className="right nowrap">
                                {sale.isPending ? <Badge tone="yellow" tip="Not paid out yet">Pending</Badge> : null} {robux(sale.robux)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// How the owner signs in to the account and hands the dashboard its session, and the form that takes it
function LinkForm({ linked, onDone }) {
    const [session, setSession] = useState('');
    const [status, setStatus] = useState(null);
    const [busy, setBusy] = useState(false);
    const confirm = useConfirm();

    async function link(e) {
        e.preventDefault();
        setBusy(true);
        try {
            const result = await api('/api/account/session', { method: 'PUT', body: { session } });
            setSession('');
            setStatus({ ok: true, message: `Linked ${result.name ?? result.username} (@${result.username}).` });
            onDone();
        } catch (err) {
            setStatus({ ok: false, message: err.message });
        } finally {
            setBusy(false);
        }
    }

    async function unlink() {
        const asked = await confirm({
            title: 'Unlink the account',
            body: 'The dashboard forgets the session. Roblox still counts it as signed in until you log out of all other sessions in Roblox\'s Settings, under Security.',
            confirmLabel: 'Unlink',
            danger: true,
        });
        if (!asked) return;

        setBusy(true);
        try {
            await api('/api/account/session', { method: 'DELETE' });
            setStatus({ ok: true, message: 'Unlinked. Log out of all other sessions on Roblox to end it there too.' });
            onDone();
        } catch (err) {
            setStatus({ ok: false, message: err.message });
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="card">
            <div className="card-title"><Icon name="key" />{linked ? 'Link a new session' : 'Link your account'}</div>
            <ol className="hint steps">
                <li>
                    Sign in through the Pi's connection, since Roblox drops a session used from far from where it was
                    signed in: at home on the same network, or anywhere with <span className="code">ssh -D 1080 -N pi</span> running
                    and a browser using the SOCKS proxy <span className="code">127.0.0.1:1080</span>.
                </li>
                <li>In a private window, sign in to roblox.com yourself, password and 2-step verification included.</li>
                <li>Open the developer tools, then Application (Storage in Firefox), Cookies, roblox.com, and copy the value of <span className="code">.ROBLOSECURITY</span>.</li>
                <li>Paste it below. Then close the private window without signing out: signing out ends the session the dashboard holds.</li>
            </ol>
            <form className="inline-form" onSubmit={link}>
                <input
                    className="input"
                    type="password"
                    value={session}
                    onChange={(e) => setSession(e.target.value)}
                    placeholder="_|WARNING:-DO-NOT-SHARE-THIS...."
                    autoComplete="off"
                    spellCheck={false}
                />
                <button className="button brand" type="submit" disabled={busy || !session.trim()}>{busy ? 'Checking…' : 'Link'}</button>
                {linked ? <button className="button danger" type="button" disabled={busy} onClick={unlink}>Unlink</button> : null}
            </form>
            <p className="hint">
                It is checked with Roblox, then stored encrypted (AES-256-GCM, under a key only the Pi holds). It is never
                logged or shown again, here or anywhere.
            </p>
            <Notice status={status} />
        </div>
    );
}

export default function Account() {
    const { data, error, loading, reload } = useApi('/api/account');
    const figures = data?.figures;

    return (
        <Page title="Account" icon="wallet" topic="Your Roblox account" actions={<IconButton icon="refresh" tip="Refresh" onClick={reload} />}>
            <ErrorText error={error} />
            {loading && !data ? <Loading /> : null}

            {data && !data.keyReady && data.canLink ? (
                <Callout tone="warn">
                    The server has no <span className="code">DASHBOARD_ENCRYPTION_KEY</span>, so it can't keep a session.
                    Add one to the Pi's <span className="code">deployment/.env</span> (<span className="code">openssl rand -hex 32</span>) and restart the dashboard.
                </Callout>
            ) : null}

            {data && !data.linked ? (
                data.canLink ? null : <p className="muted">The owner hasn't linked an account yet.</p>
            ) : null}

            {data?.linked ? (
                <>
                    <div className="card">
                        <div className="row-line">
                            <Person profile={data.profile} plain />
                            <span className="grow" />
                            {data.refusedAt ? <Badge tone="red">Signed out</Badge> : <Badge tone="green">Linked</Badge>}
                            <span className="muted" data-tip={dateTime(data.linkedAt)}>linked {timeAgo(data.linkedAt)}</span>
                        </div>
                    </div>
                    {data.error ? <Callout tone={data.refusedAt ? 'bad' : 'warn'}>{data.error}</Callout> : null}

                    {figures ? (
                        <>
                            <div className="stats">
                                <Stat label="Robux" value={robux(figures.robux)} sub="To spend now" />
                                <Stat label="Pending" value={robux(figures.pending)} sub="Earned, not paid out yet" />
                                <Stat label="In, last 30 days" value={robux(figures.totals.month?.incomingRobuxTotal)} />
                                <Stat label="Out, last 30 days" value={robux(figures.totals.month?.outgoingRobuxTotal)} />
                            </div>

                            <SectionTitle>Totals</SectionTitle>
                            <div className="card"><Totals totals={figures.totals} /></div>

                            <SectionTitle>Latest sales</SectionTitle>
                            <div className="card">
                                {figures.sales ? <Sales sales={figures.sales} /> : <p className="muted">Roblox didn't send them ({figures.salesError}).</p>}
                            </div>
                            <p className="hint">
                                Read from Roblox {timeAgo(figures.readAt)}, and again at most once a minute. These are the
                                account's own; a group's funds (where game revenue goes for a group's games) are the bot's /funds.
                            </p>
                        </>
                    ) : null}
                </>
            ) : null}

            {data?.canLink ? <LinkForm linked={data.linked} onDone={reload} /> : null}
        </Page>
    );
}
