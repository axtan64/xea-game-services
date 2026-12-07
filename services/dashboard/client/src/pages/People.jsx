import { useState } from 'react';
import { api, useApi } from '../api.js';
import { Badge, ErrorText, IconButton, Loading, Notice, Page, Person, SectionTitle } from '../components.jsx';
import { timeAgo } from '../format.js';
import { Icon } from '../icons.jsx';
import { useConfirm } from '../ui.jsx';

const sameList = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
const toggle = (list, value) => (list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value]);

// One person let in: their label, and a tick for each game and area they may see, saved together
function PersonCard({ person, games, areas, onSaved, onStatus }) {
    const [rank, setRank] = useState(person.rank ?? '');
    const [picked, setPicked] = useState(person.games);
    const [pickedAreas, setPickedAreas] = useState(person.areas);
    const [busy, setBusy] = useState(false);
    const confirm = useConfirm();
    const { userId, name, username } = person.profile;
    const who = name || username || userId;
    const changed = rank.trim() !== (person.rank ?? '') || !sameList(picked, person.games) || !sameList(pickedAreas, person.areas);

    async function save() {
        setBusy(true);
        try {
            await api(`/api/access/${userId}`, { method: 'PUT', body: { rank: rank.trim() || null, games: picked, areas: pickedAreas } });
            onStatus({ ok: true, message: `Saved ${who}'s access. It applies to their next click.` });
            onSaved();
        } catch (err) {
            onStatus({ ok: false, message: err.message });
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        const asked = await confirm({
            title: `Remove ${who}`,
            body: 'They are signed out of the dashboard on their next click, and can\'t sign in again until you add them back.',
            confirmLabel: 'Remove',
            danger: true,
        });
        if (!asked) return;

        setBusy(true);
        try {
            await api(`/api/access/${userId}`, { method: 'DELETE' });
            onStatus({ ok: true, message: `${who} can no longer use the dashboard.` });
            onSaved();
        } catch (err) {
            onStatus({ ok: false, message: err.message });
            setBusy(false);
        }
    }

    return (
        <div className="card">
            <div className="row-line">
                <Person profile={person.profile} plain />
                <span className="grow" />
                <span className="muted" data-tip={person.addedBy ? `by ${person.addedBy.username ?? person.addedBy.userId}` : undefined}>
                    added {timeAgo(person.addedAt)}
                </span>
                <IconButton icon="trash" tip="Remove…" className="danger-hover" disabled={busy} onClick={remove} />
            </div>
            <label className="field">
                <span className="field-label">Label</span>
                <input className="input" value={rank} onChange={(e) => setRank(e.target.value)} maxLength={32} placeholder="Shown by their name, such as Moderator" />
            </label>
            <div className="field">
                <span className="field-label">Games they see</span>
                {games.length === 0 ? <span className="muted">No games yet.</span> : (
                    <div className="row-line">
                        {games.map((game) => (
                            <label className="check" key={game.slug}>
                                <input type="checkbox" checked={picked.includes(game.slug)} onChange={() => setPicked(toggle(picked, game.slug))} />
                                {game.name}
                            </label>
                        ))}
                    </div>
                )}
            </div>
            <div className="field">
                <span className="field-label">Other pages</span>
                <div className="row-line">
                    {areas.map((area) => (
                        <label className="check" key={area.key} data-tip={area.about}>
                            <input type="checkbox" checked={pickedAreas.includes(area.key)} onChange={() => setPickedAreas(toggle(pickedAreas, area.key))} />
                            {area.label}
                        </label>
                    ))}
                </div>
            </div>
            <div className="row-line">
                <button className="button brand" type="button" disabled={busy || !changed} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button>
                {changed ? <span className="muted">Not saved yet</span> : null}
            </div>
        </div>
    );
}

export default function People() {
    const { data, error, loading, reload } = useApi('/api/access');
    const [status, setStatus] = useState(null);
    const [query, setQuery] = useState('');
    const [adding, setAdding] = useState(false);

    async function add(e) {
        e.preventDefault();
        const text = query.trim();
        if (!text) return;

        setAdding(true);
        try {
            const { profile } = await api(`/api/access/find?q=${encodeURIComponent(text)}`);
            if (data.owners.some((owner) => owner.profile.userId === profile.userId)) throw new Error('They own the dashboard already');
            if (data.people.some((person) => person.profile.userId === profile.userId)) throw new Error(`${profile.username} is here already`);

            await api(`/api/access/${profile.userId}`, { method: 'PUT', body: { rank: null, games: [], areas: [] } });
            setQuery('');
            setStatus({ ok: true, message: `${profile.username} can sign in now. Tick the games and pages they may see, then save.` });
            reload();
        } catch (err) {
            setStatus({ ok: false, message: err.message });
        } finally {
            setAdding(false);
        }
    }

    return (
        <Page title="People" icon="lock" topic="Who may sign in" actions={<IconButton icon="refresh" tip="Refresh" onClick={reload} />}>
            <p className="lead">
                Everyone signs in with Roblox. Only the owners and the people here get in, and each sees only the games
                and pages ticked for them: the server checks it on every request, so a change applies on their next
                click. Roblox lets 10 different accounts use the sign-in until its OAuth app is reviewed and published.
            </p>
            <Notice status={status} />
            <ErrorText error={error} />
            {loading && !data ? <Loading /> : null}

            {data && (
                <>
                    <div className="card">
                        <div className="card-title"><Icon name="userPlus" />Let someone in</div>
                        <form className="inline-form" onSubmit={add}>
                            <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Roblox username or user ID" />
                            <button className="button brand" type="submit" disabled={adding || !query.trim()}>{adding ? 'Adding…' : 'Add'}</button>
                        </form>
                        <p className="hint">They start with no games ticked, seeing only the overview, until you tick some.</p>
                    </div>

                    <SectionTitle>Owners</SectionTitle>
                    <div className="card">
                        <ul className="list">
                            {data.owners.map((owner) => (
                                <li className="list-row" key={owner.profile.userId}>
                                    <Person profile={owner.profile} plain />
                                    <span className="grow" />
                                    <Badge tone="blurple">{owner.rank}</Badge>
                                    <Badge tone="green">Sees everything</Badge>
                                </li>
                            ))}
                        </ul>
                        <p className="hint">Owners are named in the server's code (server/lib/access.js), so nobody can lock them out from here.</p>
                    </div>

                    <SectionTitle>{`Let in (${data.people.length})`}</SectionTitle>
                    {data.people.length === 0 ? <p className="muted">Nobody else yet.</p> : null}
                    {data.people.map((person) => (
                        <PersonCard
                            key={`${person.profile.userId}:${person.changedAt}`}
                            person={person}
                            games={data.games}
                            areas={data.areas}
                            onSaved={reload}
                            onStatus={setStatus}
                        />
                    ))}
                </>
            )}
        </Page>
    );
}
