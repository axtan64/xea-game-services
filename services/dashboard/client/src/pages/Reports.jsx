import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api, describeTold, useApi } from '../api.js';
import { Badge, ErrorText, GameTopic, IconButton, Loading, MessagingWarning, Notice, Page, Person } from '../components.jsx';
import { useGame } from '../games.jsx';
import { Icon } from '../icons.jsx';
import { dateTime, number, timeAgo } from '../format.js';

const WEEK_TIP = 'How often players have reported them since Monday, UTC';
const USED_TIP = 'It led to a strike, or their restriction was cleared here: it counts towards nothing more';

function When({ at }) {
    return <td className="nowrap" data-tip={dateTime(at)}>{timeAgo(at)}</td>;
}

export default function Reports() {
    const { game } = useGame();
    const base = game?.hasReports ? `/api/games/${game.slug}` : null;
    const { data, error, loading, reload } = useApi(base && `${base}/reports`);
    const [status, setStatus] = useState(null);
    const [busy, setBusy] = useState(false);

    // Another game picked in the sidebar starts afresh
    useEffect(() => setStatus(null), [game?.slug]);

    async function clear(userId) {
        setBusy(true);
        try {
            const result = await api(`${base}/players/${userId}/restriction`, { method: 'DELETE' });
            setStatus({ ok: true, message: describeTold(result, 'Restriction cleared.') });
        } catch (err) {
            setStatus({ ok: false, message: err.message });
        } finally {
            setBusy(false);
            reload();
        }
    }

    // A game without reports, picked in the rail while this page is open or reached by an old link
    if (game && !game.hasReports) return <Navigate to="/moderation" replace />;

    return (
        <Page title="Reports" icon="flag" topic={<GameTopic />} actions={<IconButton icon="refresh" tip="Refresh" onClick={reload} />}>
            <p className="lead">
                Who the players of {game?.name} have reported. When enough separate players report someone within an hour,
                they get a strike, which restricts them for a while: longer with each strike of the week.
            </p>
            <MessagingWarning />
            <Notice status={status} />
            <ErrorText error={error} />
            {loading && !data ? <Loading /> : null}

            {data && (
                <>
                    <div className="card">
                        <div className="card-title"><Icon name="lock" />Restricted now</div>
                        <p className="hint">Clearing a restriction lifts it at once and forgets their strikes this week.</p>
                        {data.restricted.length === 0 ? <p className="muted">No one is.</p> : (
                            <div className="table-wrap">
                                <table className="table">
                                    <thead><tr><th>Player</th><th>Until</th><th>Strikes this week</th><th data-tip={WEEK_TIP}>Reports this week</th><th /></tr></thead>
                                    <tbody>
                                        {data.restricted.map((entry) => (
                                            <tr key={entry.profile.userId}>
                                                <td><Person profile={entry.profile} small /></td>
                                                <When at={entry.until} />
                                                <td>{number(entry.strikes)}</td>
                                                <td>{number(entry.thisWeek)}</td>
                                                <td className="right">
                                                    <button type="button" className="button small" disabled={busy} onClick={() => clear(entry.profile.userId)}>
                                                        Clear restriction
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    <div className="card">
                        <div className="card-title"><Icon name="flag" />Latest reports</div>
                        {data.reports.length === 0 ? <p className="muted">No one has reported anyone.</p> : (
                            <div className="table-wrap">
                                <table className="table">
                                    <thead><tr><th>When</th><th>Player</th><th>Reason</th><th>Reported by</th><th data-tip={WEEK_TIP}>Reports this week</th><th /></tr></thead>
                                    <tbody>
                                        {data.reports.map((report) => (
                                            <tr key={report.id}>
                                                <When at={report.at} />
                                                <td><Person profile={report.target} small /></td>
                                                <td>{report.reason}</td>
                                                <td><Person profile={report.reporter} small /></td>
                                                <td>{number(report.targetThisWeek)}</td>
                                                <td className="right">{report.isUsedUp ? <Badge tip={USED_TIP}>Used up</Badge> : null}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    <div className="card">
                        <div className="card-title"><Icon name="server" />Noted by the game</div>
                        <p className="hint">What its own checks saw, such as somebody moving too fast. These never count towards a strike.</p>
                        {data.automatic.length === 0 ? <p className="muted">Nothing.</p> : (
                            <div className="table-wrap">
                                <table className="table">
                                    <thead><tr><th>When</th><th>Player</th><th>Reason</th><th>What it saw</th><th data-tip={WEEK_TIP}>Reports this week</th></tr></thead>
                                    <tbody>
                                        {data.automatic.map((report) => (
                                            <tr key={report.id}>
                                                <When at={report.at} />
                                                <td><Person profile={report.target} small /></td>
                                                <td>{report.reason}</td>
                                                <td>{report.detail ?? <span className="muted">it didn't say</span>}</td>
                                                <td>{number(report.targetThisWeek)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </>
            )}
        </Page>
    );
}