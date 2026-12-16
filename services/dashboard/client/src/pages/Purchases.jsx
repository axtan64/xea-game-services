import { useState } from 'react';
import { useApi } from '../api.js';
import { Badge, ErrorText, IconButton, Loading, Page, Person, Stat } from '../components.jsx';
import { useGame } from '../games.jsx';
import { useMe } from '../me.jsx';
import { dateTime, number, robux, timeAgo } from '../format.js';

// The purchase log. With `onDelete`, each row has a delete button that hands its purchase to it
export function PurchaseTable({ purchases, showGame = false, onDelete, busy = false }) {
    if (purchases.length === 0) return <p className="muted">No purchases yet.</p>;

    return (
        <div className="table-wrap">
            <table className="table">
                <thead>
                    <tr>
                        <th>When</th>
                        <th>Buyer</th>
                        <th>For</th>
                        <th>Product</th>
                        {showGame ? <th>Game</th> : null}
                        <th className="right">Price</th>
                        {onDelete ? <th /> : null}
                    </tr>
                </thead>
                <tbody>
                    {purchases.map((purchase) => (
                        <tr key={purchase.id}>
                            <td className="nowrap" data-tip={dateTime(purchase.at)}>{timeAgo(purchase.at)}</td>
                            <td><Person profile={purchase.buyer} small /></td>
                            <td>{purchase.recipient ? <Person profile={purchase.recipient} small /> : <span className="muted">themselves</span>}</td>
                            <td>
                                <span className="code">{purchase.productKey ?? purchase.productId}</span>
                                <span className="muted"> · {purchase.productType}</span>
                            </td>
                            {showGame ? <td>{purchase.game}</td> : null}
                            <td className="right nowrap">
                                {purchase.isGrant ? <Badge tone="blurple">Given</Badge> : robux(purchase.priceRobux)}
                            </td>
                            {onDelete ? (
                                <td className="right">
                                    <IconButton icon="trash" tip="Delete record…" className="danger-hover" disabled={busy} onClick={() => onDelete(purchase)} />
                                </td>
                            ) : null}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export default function Purchases() {
    const { game } = useGame();
    const me = useMe();
    // Every game the signed-in person may see, which the server decides
    const everyLabel = me?.isOwner ? 'Every game' : 'All your games';
    const [allGames, setAllGames] = useState(false);
    const path = allGames ? '/api/purchases?take=200' : game ? `/api/purchases?game=${game.slug}&take=200` : null;
    const { data, error, loading, reload } = useApi(path);

    return (
        <Page
            title="Purchases"
            icon="receipt"
            topic={allGames ? everyLabel : game?.name}
            actions={(
                <>
                    <label className="switch">
                        <input type="checkbox" checked={allGames} onChange={(e) => setAllGames(e.target.checked)} />
                        {everyLabel}
                    </label>
                    <IconButton icon="refresh" tip="Refresh" onClick={reload} />
                </>
            )}
        >
            <p className="lead">{allGames ? everyLabel : game?.name}: the newest 200, and what buyers paid before Roblox's cut. Watched ads aren't shown.</p>
            <ErrorText error={error} />
            {loading && !data ? <Loading /> : null}

            {data && (
                <>
                    <div className="stats">
                        <Stat label="Last 24 hours" value={robux(data.totals.day.robux)} sub={`${number(data.totals.day.count)} sales`} />
                        <Stat label="Last 7 days" value={robux(data.totals.week.robux)} sub={`${number(data.totals.week.count)} sales`} />
                        <Stat label="Last 30 days" value={robux(data.totals.month.robux)} sub={`${number(data.totals.month.count)} sales`} />
                    </div>
                    <div className="card">
                        <PurchaseTable purchases={data.purchases} showGame={allGames} />
                    </div>
                </>
            )}
        </Page>
    );
}
