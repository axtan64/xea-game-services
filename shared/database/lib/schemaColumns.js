// What prisma/schema.prisma says of a model's columns: each one's type, whether it may be null, and its default.

const fs = require('fs');
const path = require('path');

const SCHEMA_PATH = path.join(__dirname, '..', 'prisma', 'schema.prisma');

// One column: its name, its type with an optional ? or [], then its attributes
const COLUMN = /^(\w+)\s+(\w+)(\?|\[\])?(.*)$/;
// A @default(...) holding a quoted string, or anything without a quote (a number, a boolean, now(), uuid())
const DEFAULT = /@default\(\s*("(?:[^"\\]|\\.)*"|[^"]*?\([^)]*\)|[^")]*)\s*\)/;

let models = null;

// The JS value of a literal default for a column of `type`, or undefined for a function's (now(), uuid())
function readDefault(type, literal) {
    if (literal.endsWith(')')) return undefined;

    if (literal.startsWith('"')) {
        const text = JSON.parse(literal);
        return type === 'Json' ? JSON.parse(text) : text;
    }
    if (literal === 'true' || literal === 'false') return literal === 'true';
    if (type === 'BigInt') return BigInt(literal);
    if (type === 'Int' || type === 'Float') return Number(literal);
    return undefined;
}

// Everything after a // comment's start on a line, leaving a // inside a quoted default alone
function stripComment(line) {
    let inString = false;
    for (let i = 0; i < line.length; i++) {
        if (line[i] === '\\' && inString) i++;
        else if (line[i] === '"') inString = !inString;
        else if (!inString && line[i] === '/' && line[i + 1] === '/') return line.slice(0, i);
    }
    return line;
}

function parse(text) {
    const parsed = {};
    let current = null;

    for (const raw of text.split(/\r?\n/)) {
        const line = stripComment(raw).trim();
        const opening = /^model\s+(\w+)\s*\{$/.exec(line);

        if (opening) {
            current = [];
            parsed[opening[1]] = current;
        } else if (line === '}') {
            current = null;
        } else if (current && line && !line.startsWith('@@')) {
            const match = COLUMN.exec(line);
            if (!match) continue;

            const [, name, type, modifier, attributes] = match;
            const literal = DEFAULT.exec(attributes)?.[1];
            const value = literal !== undefined ? readDefault(type, literal) : undefined;
            const isOptional = modifier === '?';

            current.push({
                name,
                type,
                isOptional,
                isList: modifier === '[]',
                isId: /@id\b/.test(attributes),
                isUpdatedAt: /@updatedAt\b/.test(attributes),
                // A literal default, or null for a column that may be null and has none; a function's default
                // (now(), uuid()) can't be put back, so such a column has none here
                hasDefault: value !== undefined || (isOptional && literal === undefined),
                default: value !== undefined ? value : null,
            });
        }
    }

    return parsed;
}

/**
 * A model's columns, in the schema's order, or null if the schema has no such model
 * @param {string} modelName The model as the schema names it, e.g. "MalPlayerStats"
 * @returns {{ name: string, type: string, isOptional: boolean, isList: boolean, isId: boolean,
 *     isUpdatedAt: boolean, hasDefault: boolean, default: any }[] | null}
 */
function getColumns(modelName) {
    if (!models) models = parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
    return models[modelName] ?? null;
}

module.exports = { getColumns, parse };