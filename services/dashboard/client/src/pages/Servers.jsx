import { useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useApi } from '../api.js';
import { Badge, Callout, ErrorText, GameTopic, IconButton, JoinButton, Loading, Page, Stat } from '../components.jsx';
import { useGame } from '../games.jsx';
import { Icon } from '../icons.jsx';
import { number, timeAgo } from '../format.js';

const REFRESH_MS = 30 * 1000;
const JOIN_TIP = 'Starts Roblox in this very server';
// A server running slower than this many frames a second is marked
const SLOW_FPS = 50;

const plural = (count, one, many) => `${number(count)} ${count === 1 ? one : many}`;

// The public servers of the picked game being played now, for a game with no cities (one with them has Live cities
// instead: Cities.jsx). Roblox's own server list says how many are in each and how it runs, never who
export default function Servers() {
    const { game } = useGame();
    const { data, error, loading, reload } = useApi(game && !game.hasCities ? `/api/games/${game.slug}/servers` : null);

    // Roblox's list changes about once a minute, and the server keeps a read for 20 seconds
    useEffect(() => {
        const timer = setInterval(reload, REFRESH_MS);
        return () => clearInterval(timer);
    }, [reload]);

    // A game with cities picked in the rail while this page is open
    if (game?.hasCities) return <Navigate to="/cities" replace />;

    // What was loaded stays while the next loads (useApi), so another game's list is left out until this one's is in
    const list = data && data.slug === game?.slug ? data : null;
    const servers = list?.tracked ? list.servers : [];

    return (
        <Page title="Live servers" icon="server" topic={<GameTopic />} actions={<IconButton icon="refresh" tip="Refresh" onClick={reload} />}>
            <ErrorText error={error} />
            {!list && loading ? <Loading /> : null}

            {list && !list.tracked && (
                <p className="lead">
                    {game.name}'s servers can't be listed until it has a universe ID: <Link className="text-link" to="/games">set it on Games</Link>.
                </p>
            )}
            {list?.tracked && (
                <>
                    <p className="lead">
                        Every public server being played now, as Roblox's own server list has it, so a server can take a
                        minute to appear or go, and reserved and private servers are never listed. Roblox says how many
                        are in each, not who. Refreshes every 30 seconds. Join starts Roblox in that server.
                    </p>
                    {list.stale && (
                        <Callout tone="warn">
                            Roblox couldn't be read just now ({list.stale}), so this is the list from {timeAgo(list.readAt)}.
                        </Callout>
                    )}
                    <div className="stats">
                        <Stat label="Servers" value={`${number(servers.length)}${list.hasMore ? '+' : ''}`} sub={`Read ${timeAgo(list.readAt)}`} />
                        <Stat label="Players in them" value={`${number(list.players)}${list.hasMore ? '+' : ''}`} />
                    </div>
                    {list.hasMore && <p className="hint">There are more servers than are listed: these are the fullest {number(servers.length)}.</p>}
                    {servers.length === 0 && <p className="muted">Nobody is playing in a public server.</p>}
                    {servers.map((server) => (
                        <div className="card" key={server.id}>
                            <div className="city-head">
                                <span className="server-name">
                                    <Icon name="server" size={20} />
                                    <span className="code" data-tip="The server's JobId (game.JobId)">{server.id}</span>
                                </span>
                                <span className="grow" />
                                <Badge tone={server.playing >= server.maxPlayers ? 'blurple' : 'green'}>
                                    {server.playing} / {server.maxPlayers} playing
                                </Badge>
                                <JoinButton url={server.joinUrl} tip={JOIN_TIP} />
                            </div>
                            <div className="facts">
                                {server.fps != null && (
                                    <span className={server.fps < SLOW_FPS ? 'server-slow' : ''} data-tip="How fast the server runs; 60 is full speed">
                                        {Math.round(server.fps)} fps
                                    </span>
                                )}
                                {server.ping != null && <span data-tip="Its players' average ping">{Math.round(server.ping)} ms ping</span>}
                                <span>{plural(Math.max(server.maxPlayers - server.playing, 0), 'place', 'places')} free</span>
                            </div>
                        </div>
                    ))}
                </>
            )}
        </Page>
    );
}