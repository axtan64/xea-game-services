import { useMemo, useState } from 'react';
import { api, useApi } from '../api.js';
import { Callout, ErrorText, IconButton, Loading, Notice } from '../components.jsx';
import { useGame } from '../games.jsx';
import { Icon } from '../icons.jsx';
import { CopyButton, Modal, useConfirm } from '../ui.jsx';
import { byteLength, dateTime, timeAgo } from '../format.js';

// A player's saved data in the picked game, seen and changed field by field (server/api/savedData.js): their stats
// row and, in a game with cities, each of their save slots

// Postgres's INTEGER, which an Int column is
const INT_MIN = -2147483648;
const INT_MAX = 2147483647;
// A BigNumber's "Layer;Exponent", as the server checks it
const BIG_TEXT = /^(0|[1-9]\d*);(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i;
// How much of a value the table shows
const PREVIEW_CHARS = 90;

const toJson = (value) => JSON.stringify(value, (key, item) => (typeof item === 'bigint' ? String(item) : item));
const sameValue = (a, b) => toJson(a) === toJson(b);

function kilobytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KB`;
}

// A BigNumber's "Layer;Exponent" as a reader says it: "0;250" is 250, "1;9" is 1,000,000,000, "1;20" 1.00e20 and
// "2;3" ee3. Null for text that isn't one
export function readBig(text) {
    const match = BIG_TEXT.exec(String(text ?? '').trim());
    if (!match) return null;

    const layer = Number(match[1]);
    const exponent = Number(match[2]);
    if (!Number.isFinite(exponent)) return null;
    if (layer === 0) return exponent.toLocaleString();
    if (layer === 1 && exponent < 15) return (10 ** exponent).toLocaleString(undefined, { maximumFractionDigits: 2 });
    if (layer === 1) {
        const whole = Math.floor(exponent);
        return `${(10 ** (exponent - whole)).toFixed(2)}e${whole}`;
    }
    return `${'e'.repeat(layer)}${exponent.toLocaleString()}`;
}

// What a field is, as its tag says
function typeLabel(field) {
    if (field.input === 'big') return 'BigNumber';
    return `${field.type}${field.isOptional ? '?' : ''}`;
}

// A value in one line, cut short
function Preview({ field, value }) {
    if (value === null || value === undefined) return <span className="muted">null</span>;

    if (field.type === 'DateTime') return <span data-tip={timeAgo(value)}>{dateTime(value)}</span>;
    if (field.type === 'Json') {
        const text = toJson(value);
        const bytes = byteLength(text);
        const shown = text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text;
        return <>{shown}{bytes > 2048 ? <span className="muted"> · {kilobytes(bytes)}</span> : null}</>;
    }
    if (field.input === 'big') {
        const read = readBig(value);
        return <>{value}{read !== null ? <span className="muted"> = {read}</span> : <span className="red-text"> (not Layer;Exponent)</span>}</>;
    }
    if (field.type === 'String') {
        const text = value.length > PREVIEW_CHARS ? `${value.slice(0, PREVIEW_CHARS)}…` : value;
        return <>“{text}”</>;
    }
    return String(value);
}

// The text a field's value is edited as
function editText(field, value) {
    if (value === null || value === undefined) return '';
    if (field.input === 'json') return JSON.stringify(value, null, 2);
    return String(value);
}

// Reads what was typed for a field: { value } to send, or { error }
function parseInput(field, text) {
    const trimmed = text.trim();

    switch (field.input) {
        case 'int': {
            const value = Number(trimmed);
            if (!/^-?\d+$/.test(trimmed) || value < INT_MIN || value > INT_MAX)
                return { error: `A whole number from ${INT_MIN.toLocaleString()} to ${INT_MAX.toLocaleString()}` };
            return { value };
        }
        case 'bigint':
            if (!/^-?\d{1,19}$/.test(trimmed)) return { error: 'A whole number' };
            return { value: trimmed };
        case 'float': {
            const value = Number(trimmed);
            if (!trimmed || !Number.isFinite(value)) return { error: 'A number, such as 12.5 or 1e6' };
            return { value };
        }
        case 'big':
            if (readBig(trimmed) === null) return { error: 'Layer;Exponent, such as 0;250 for 250 or 1;9 for a billion' };
            return { value: trimmed };
        case 'bool':
            return { value: text === 'true' };
        case 'json':
            try {
                return { value: JSON.parse(text) };
            } catch (err) {
                return { error: `Not valid JSON: ${err.message}` };
            }
        default:
            return { value: text };
    }
}

// Changes one field: an input that suits its type, checked as it's typed. `onSave(value, force)` resolves to an
// error message, or null once saved
function FieldEditor({ field, record, warning, onSave, onClose }) {
    const [text, setText] = useState(() => editText(field, field.value));
    const [isNull, setIsNull] = useState(field.value === null);
    const [force, setForce] = useState(false);
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);

    const parsed = isNull ? { value: null } : parseInput(field, text);
    const isUnchanged = !parsed.error && sameValue(parsed.value, field.value);
    const needsForce = Boolean(warning) && record.canForce;
    const close = () => !saving && onClose();

    async function save() {
        setSaving(true);
        const failed = await onSave(parsed.value, needsForce && force);
        setSaving(false);
        if (failed) setError(failed);
    }

    let input;
    if (isNull) {
        input = <p className="muted">Empty (null).</p>;
    } else if (field.input === 'bool') {
        input = (
            <label className="switch">
                <input type="checkbox" checked={text === 'true'} onChange={(e) => setText(String(e.target.checked))} />
                {text === 'true' ? 'true' : 'false'}
            </label>
        );
    } else if (field.input === 'json' || (field.input === 'text' && text.length > 80)) {
        input = (
            <textarea
                className={`input ${field.input === 'json' ? 'code-input' : ''}`}
                value={text}
                onChange={(e) => setText(e.target.value)}
                spellCheck={false}
                rows={field.input === 'json' ? 14 : 4}
                aria-label={field.name}
                autoFocus
            />
        );
    } else {
        const numeric = ['int', 'bigint', 'float'].includes(field.input);
        input = (
            <input
                className="input mono"
                value={text}
                onChange={(e) => setText(e.target.value)}
                inputMode={numeric ? 'decimal' : undefined}
                placeholder={field.input === 'big' ? 'Layer;Exponent, e.g. 1;9' : undefined}
                spellCheck={false}
                aria-label={field.name}
                autoFocus
            />
        );
    }

    const bigRead = field.input === 'big' && !isNull ? readBig(text) : null;

    return (
        <Modal
            title={`Change ${field.name}`}
            onClose={close}
            className={field.input === 'json' ? 'wide' : ''}
            footer={(
                <>
                    <button type="button" className="button link" disabled={saving} onClick={close}>Cancel</button>
                    <button
                        type="button"
                        className={`button ${needsForce ? 'danger' : 'brand'}`}
                        disabled={saving || Boolean(parsed.error) || isUnchanged || (needsForce && !force)}
                        onClick={save}
                    >
                        {needsForce ? 'Save anyway' : 'Save'}
                    </button>
                </>
            )}
        >
            <div className="modal-facts">
                <span className="code">{field.name}</span> · {typeLabel(field)} · {record.title}
                {field.canReset ? <><br />Default: <span className="mono"><Preview field={field} value={field.default} /></span></> : null}
            </div>
            {input}
            {parsed.error ? <p className="field-error">{parsed.error}</p> : null}
            {bigRead !== null ? <p className="hint">= {bigRead}</p> : null}
            {field.isOptional ? (
                <label className="check">
                    <input type="checkbox" checked={isNull} onChange={(e) => setIsNull(e.target.checked)} />
                    Empty (null)
                </label>
            ) : null}
            {warning ? <Callout tone="warn">{warning}</Callout> : null}
            {needsForce ? (
                <label className="check">
                    <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
                    Change it anyway: their server may put it back
                </label>
            ) : null}
            <p className="hint">Saved straight to the backend and written to the audit log, with what it was before.</p>
            {error ? <Callout tone="bad">{error}</Callout> : null}
        </Modal>
    );
}

// Every field of one record (a stats row or a city), each with Change and, where it differs from its default, Put
// back
function FieldTable({ record, busy, isBlocked, onEdit, onReset }) {
    return (
        <div className="table-wrap">
            <table className="table data-table">
                <thead>
                    <tr><th>Field</th><th>Value</th><th /></tr>
                </thead>
                <tbody>
                    {record.fields.map((field) => (
                        <tr key={field.name}>
                            <td className="data-name">
                                <span className="code">{field.name}</span>
                                <span className="tag grey">{typeLabel(field)}</span>
                            </td>
                            <td className="data-value"><Preview field={field} value={field.value} /></td>
                            <td className="right">
                                <span className="tight">
                                    {field.input ? (
                                        <IconButton icon="pencil" tip={`Change ${field.name}`} disabled={busy || isBlocked} onClick={() => onEdit(field)} />
                                    ) : <span className="muted" data-tip="The game or the backend keeps this itself">—</span>}
                                    {field.canReset && !sameValue(field.value, field.default) ? (
                                        <IconButton icon="undo" tip="Put back to its default" className="danger-hover" disabled={busy || isBlocked} onClick={() => onReset(field)} />
                                    ) : null}
                                </span>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// What a live server holding their stats means for a change, or null when none does
function playingWarning(presence) {
    if (!presence?.isPlaying) return null;

    const where = presence.inCity ? 'They\'re in a live city' : `Their server saved them ${timeAgo(presence.lastSavedAt)}`;
    const until = presence.clearsAt
        ? `wait until ${new Date(presence.clearsAt).toLocaleTimeString()}`
        : 'wait until they have been gone a few minutes';
    return `${where}: a live server writes its own copy of their data back every minute, undoing any change made here. `
        + `Kick them (Standing, above) and ${until}, or change it anyway knowing it may not last.`;
}

export default function SavedData({ userId, name, onChanged }) {
    const { game } = useGame();
    const confirm = useConfirm();
    const base = `/api/games/${game.slug}/players/${userId}/data`;
    const [tab, setTab] = useState('stats');
    const [editing, setEditing] = useState(null);
    const [status, setStatus] = useState(null);
    const [busy, setBusy] = useState(false);

    const stats = useApi(`${base}/stats`);
    const slot = useApi(tab === 'stats' ? null : `${base}/slots/${tab}`);
    const current = tab === 'stats' ? stats : slot;

    // The record on the tab, said one way for both kinds: where its changes go and what may stop them
    const record = useMemo(() => {
        const data = current.data;
        if (!data || (tab !== 'stats' && data.slot !== tab)) return null;
        if (tab === 'stats') {
            return {
                ...data,
                path: 'stats',
                title: `${name}'s stats in ${game.name}`,
                warning: playingWarning(data.presence),
                canForce: true,
                isBlocked: false,
            };
        }
        return {
            ...data,
            path: `slots/${tab}`,
            title: `${name}'s city in slot ${tab}`,
            warning: data.isLive ? 'A server is playing this city, and writes its own copy back every minute: it can be changed once that server has closed. The Live cities page can restart it.' : null,
            canForce: false,
            isBlocked: data.isLive,
        };
    }, [current.data, tab, name, game.name]);

    // Sends one change and, once it worked, says so. Reloads either way, so a refusal because they came into the
    // game meanwhile shows why (and offers to change it anyway). Resolves to the server's refusal, or null
    async function send(path, options, done) {
        setBusy(true);
        try {
            await api(`${base}/${path}`, options);
            setStatus({ ok: true, message: done });
            onChanged?.();
            return null;
        } catch (err) {
            return err.message;
        } finally {
            setBusy(false);
            stats.reload();
            if (tab !== 'stats') slot.reload();
        }
    }

    async function sendFromCard(path, options, done) {
        const failed = await send(path, options, done);
        if (failed) setStatus({ ok: false, message: failed });
    }

    async function saveField(value, force) {
        const failed = await send(`${record.path}/${editing.name}`, { method: 'PUT', body: { value, force } }, `${editing.name} changed.`);
        if (!failed) setEditing(null);
        return failed;
    }

    async function resetField(field) {
        const force = Boolean(record.warning) && record.canForce;
        const asked = await confirm({
            title: `Put ${field.name} back`,
            body: (
                <>
                    <p>Set {field.name} back to its default?</p>
                    <div className="modal-facts mono">
                        Now: <Preview field={field} value={field.value} />
                        <br />
                        Default: <Preview field={field} value={field.default} />
                    </div>
                    <p className="hint">Only changing it again undoes this. The audit log keeps what it was.</p>
                    {record.warning ? <Callout tone="warn">{record.warning}</Callout> : null}
                </>
            ),
            confirmLabel: force ? 'Put back anyway' : 'Put back',
            danger: true,
        });
        if (asked) sendFromCard(`${record.path}/${field.name}`, { method: 'DELETE', body: { force } }, `${field.name} put back to its default.`);
    }

    async function deleteStats() {
        const force = Boolean(record.warning);
        const asked = await confirm({
            title: `Delete ${name}'s data`,
            body: (
                <>
                    <p>
                        Delete every stat {name} has saved in {game.name}? They start it as a new player when they next
                        join.
                    </p>
                    <p className="hint">
                        Their standing (admin, bans), purchase records, passes bought on Roblox{record.slots ? ' and their cities' : ''} stay.
                        The audit log keeps a copy of what was deleted; nothing on this page can bring it back.
                    </p>
                    {record.warning ? <Callout tone="warn">{record.warning} If they're still in, their next save writes it all back.</Callout> : null}
                </>
            ),
            confirmLabel: force ? 'Delete anyway' : 'Delete their data',
            danger: true,
        });
        if (asked) sendFromCard('stats', { method: 'DELETE', body: { force } }, `${name}'s data in ${game.name} deleted.`);
    }

    async function wipeSlot() {
        const asked = await confirm({
            title: `Wipe city ${tab}`,
            body: (
                <>
                    <p>
                        Wipe {name}'s city in slot {tab}? Its save, name and summary go for good, as starting a new
                        city in the slot does. Who it's shared with stays.
                    </p>
                    <p className="hint">
                        The audit log keeps its summary but not the save itself: copy the save first (the copy button
                        by the slot's tabs) if it may be wanted back.
                    </p>
                </>
            ),
            confirmLabel: 'Wipe city',
            danger: true,
        });
        if (asked) {
            await sendFromCard(`slots/${tab}`, { method: 'DELETE' }, `City ${tab} wiped.`);
            setTab('stats');
        }
    }

    const slots = stats.data?.slots ?? [];
    // The whole record, for copying (a city's save may be megabytes, so it's made once per load)
    const rowJson = useMemo(
        () => (record?.exists ? toJson(Object.fromEntries(record.fields.map((field) => [field.name, field.value]))) : null),
        [record],
    );

    return (
        <div className="card">
            <div className="card-title"><Icon name="database" />Saved data</div>
            <p className="hint">
                Everything {game.name} keeps for them, as the backend stores it. Change a field, put it back to its
                default, or delete the lot. Each change is written to the audit log with what it was.
            </p>

            {slots.length > 0 ? (
                <div className="row-line">
                    <div className="tabs" role="tablist">
                        <button type="button" role="tab" aria-selected={tab === 'stats'} className={`tab ${tab === 'stats' ? 'active' : ''}`} onClick={() => setTab('stats')}>
                            Stats
                        </button>
                        {slots.map((entry) => (
                            <button
                                type="button"
                                role="tab"
                                key={entry.slot}
                                aria-selected={tab === entry.slot}
                                className={`tab ${tab === entry.slot ? 'active' : ''}`}
                                onClick={() => setTab(entry.slot)}
                            >
                                {entry.isLive ? <span className="status-dot inline" data-tip="A server is playing it" /> : null}
                                City {entry.slot}{entry.name ? `: ${entry.name}` : ''}
                            </button>
                        ))}
                    </div>
                    <span className="grow" />
                    {rowJson ? <CopyButton text={rowJson} tip="Copy it all as JSON" /> : null}
                </div>
            ) : null}

            <Notice status={status} />
            <ErrorText error={current.error} />
            {current.loading && !record ? <Loading what="their data" /> : null}

            {record && !record.exists ? (
                <p className="muted">{tab === 'stats' ? `They have no saved stats in ${game.name}.` : `They have no city in slot ${tab}.`}</p>
            ) : null}

            {record?.exists ? (
                <>
                    {record.warning ? <Callout tone="warn">{record.warning}</Callout> : null}
                    <FieldTable record={record} busy={busy} isBlocked={record.isBlocked} onEdit={setEditing} onReset={resetField} />
                    <div className="row-line">
                        {slots.length === 0 && rowJson ? <CopyButton text={rowJson} tip="Copy it all as JSON" /> : null}
                        <span className="grow" />
                        {tab === 'stats' ? (
                            <button type="button" className="button small danger" disabled={busy} onClick={deleteStats}>
                                <Icon name="trash" size={16} />
                                Delete their data
                            </button>
                        ) : (
                            <button type="button" className="button small danger" disabled={busy || record.isBlocked} onClick={wipeSlot}>
                                <Icon name="trash" size={16} />
                                Wipe city {tab}
                            </button>
                        )}
                    </div>
                </>
            ) : null}

            {editing && record ? (
                <FieldEditor
                    key={`${record.path}:${editing.name}`}
                    field={editing}
                    record={record}
                    warning={record.warning}
                    onSave={saveField}
                    onClose={() => setEditing(null)}
                />
            ) : null}
        </div>
    );
}