// Reading and checking a player's saved data for the dashboard's editor

const { getColumns } = require('database');

// Postgres's INTEGER, which Prisma's Int is
const INT_MIN = -2147483648;
const INT_MAX = 2147483647;
// Postgres's BIGINT
const BIGINT_MIN = -(2n ** 63n);
const BIGINT_MAX = 2n ** 63n - 1n;
// A BigNumber's "Layer;Exponent": a whole layer from 0, then any decimal exponent ("1;9" is a billion, "0;5" is 5)
const BIG_TEXT = /^(0|[1-9]\d*);(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i;
const MAX_TEXT = 100000;
// A JSON value's text, in bytes. A city's save may be megabytes, as the users service takes them
const MAX_JSON_BYTES = 1000000;
const MAX_SAVE_BYTES = 4000000;

// How the editor takes a column of each type
const INPUTS = { Int: 'int', BigInt: 'bigint', Float: 'float', String: 'text', Boolean: 'bool', Json: 'json' };

const jsonBytes = (value) => Buffer.byteLength(JSON.stringify(value) ?? '', 'utf8');

/**
 * How the editor takes a column: 'int', 'bigint', 'float', 'text', 'big' (a BigNumber's text), 'bool' or 'json'
 * @param {string[]} bigFields Text columns holding a BigNumber
 */
function inputFor(column, bigFields = []) {
    if (column.type === 'String' && bigFields.includes(column.name)) return 'big';
    return INPUTS[column.type] ?? null;
}

/**
 * A record's columns for the editor, each with its value in `row` (null for a record that doesn't exist): `input`
 * is how it is edited (null for one only shown), and `canReset` whether it has a default to be put back to
 * @param {string} modelName The schema's model
 * @param {(column) => boolean} isEditable Which columns may be changed; the others are shown only
 * @param {string[]} bigFields Text columns holding a BigNumber
 */
function describeFields(modelName, row, isEditable, bigFields = []) {
    return getColumns(modelName).map((column) => {
        const input = isEditable(column) ? inputFor(column, bigFields) : null;
        return {
            name: column.name,
            type: column.type,
            input,
            isOptional: column.isOptional,
            canReset: Boolean(input) && column.hasDefault,
            default: column.hasDefault ? column.default : null,
            value: row ? row[column.name] : null,
        };
    });
}

// A column of a model by name, or null
const findColumn = (modelName, name) => getColumns(modelName)?.find((column) => column.name === name) ?? null;

/**
 * Checks a value sent for a column and turns it into what Prisma writes
 * @param {object} column From getColumns
 * @param {string} input From inputFor
 * @param {any} raw The JSON body's `value`: a number, string, boolean, or for 'json' the value itself
 * @param {number} [maxJsonBytes]
 * @returns {{ value: any } | { error: string }}
 */
function readValue(column, input, raw, maxJsonBytes = MAX_JSON_BYTES) {
    const { name } = column;

    if (raw === undefined) return { error: 'Send the new value as `value`' };
    if (raw === null) return column.isOptional ? { value: null } : { error: `${name} can't be empty` };

    switch (input) {
        case 'int':
            if (!Number.isInteger(raw) || raw < INT_MIN || raw > INT_MAX)
                return { error: `${name} must be a whole number from ${INT_MIN} to ${INT_MAX}` };
            return { value: raw };
        case 'bigint': {
            const text = typeof raw === 'number' && Number.isSafeInteger(raw) ? String(raw) : raw;
            if (typeof text !== 'string' || !/^-?\d{1,19}$/.test(text)) return { error: `${name} must be a whole number` };
            const value = BigInt(text);
            if (value < BIGINT_MIN || value > BIGINT_MAX) return { error: `${name} is too big` };
            return { value };
        }
        case 'float':
            if (typeof raw !== 'number' || !Number.isFinite(raw)) return { error: `${name} must be a number` };
            return { value: raw };
        case 'text':
            if (typeof raw !== 'string' || raw.length > MAX_TEXT) return { error: `${name} must be text, at most ${MAX_TEXT} characters` };
            return { value: raw };
        case 'big': {
            const match = typeof raw === 'string' ? BIG_TEXT.exec(raw.trim()) : null;
            if (!match || !Number.isFinite(Number(match[2])) || !Number.isSafeInteger(Number(match[1])))
                return { error: `${name} must be a BigNumber's "Layer;Exponent", such as "1;9" for a billion or "0;250" for 250` };
            return { value: raw.trim() };
        }
        case 'bool':
            if (typeof raw !== 'boolean') return { error: `${name} must be true or false` };
            return { value: raw };
        case 'json':
            if (jsonBytes(raw) > maxJsonBytes) return { error: `${name} is too big: at most ${maxJsonBytes} bytes of JSON` };
            return { value: raw };
        default:
            return { error: `${name} can't be changed here` };
    }
}

module.exports = { MAX_SAVE_BYTES, describeFields, findColumn, inputFor, jsonBytes, readValue };