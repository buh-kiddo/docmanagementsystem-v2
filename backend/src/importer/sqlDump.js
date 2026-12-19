/**
 * Reads a MySQL dump (phpMyAdmin export or mysqldump) without a MySQL server.
 * Returns { tableName: [row objects] } built from CREATE TABLE and INSERT
 * statements. Everything else in the dump is ignored.
 */

/** Splits the dump into statements, respecting quotes and comments. */
function splitStatements(sql) {
  const statements = [];
  let current = '';
  let quote = null;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (quote) {
      current += ch;
      if (ch === '\\' && quote !== '`') {
        current += next ?? '';
        i += 1;
      } else if (ch === quote) {
        if (next === quote) {
          current += next;
          i += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }

    if (ch === '-' && next === '-' && /\s/.test(sql[i + 2] ?? ' ')) {
      i = sql.indexOf('\n', i);
      if (i === -1) break;
      continue;
    }
    if (ch === '#') {
      i = sql.indexOf('\n', i);
      if (i === -1) break;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = sql.indexOf('*/', i + 2);
      i = end === -1 ? sql.length : end + 1;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    if (ch === ';') {
      if (current.trim()) statements.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

const unquoteName = (name) => name.trim().replace(/^`|`$/g, '').replace(/``/g, '`');

/** Column names in order from a CREATE TABLE statement. */
function parseCreateTable(statement) {
  const match = statement.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(`[^`]+`|\w+)\s*\(([\s\S]*)\)[^)]*$/i);
  if (!match) return null;
  // Split the definitions on commas that are not inside parentheses or quotes,
  // e.g. "`price` decimal(10,2)" stays one definition.
  const definitions = [];
  let depth = 0;
  let quote = null;
  let current = '';
  for (const ch of match[2]) {
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '`') {
      quote = ch;
    } else if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
    } else if (ch === ',' && depth === 0) {
      definitions.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  definitions.push(current.trim());

  const columns = definitions
    .filter((definition) => !/^(PRIMARY|UNIQUE|KEY|INDEX|CONSTRAINT|FOREIGN|FULLTEXT|CHECK)\b/i.test(definition))
    .map((definition) => definition.match(/^(`[^`]+`|\w+)\s+\w/))
    .filter(Boolean)
    .map((column) => unquoteName(column[1]));
  return { table: unquoteName(match[1]), columns };
}

const ESCAPES = { n: '\n', r: '\r', t: '\t', 0: '\0', b: '\b', Z: '\x1a' };

/** Parses "(...), (...)" into arrays of JavaScript values. */
function parseValueTuples(text) {
  const rows = [];
  let i = 0;
  const skipSpace = () => { while (i < text.length && /[\s,]/.test(text[i])) i += 1; };

  const readValue = () => {
    while (/\s/.test(text[i])) i += 1;
    if (text[i] === "'" || text[i] === '"') {
      const quote = text[i];
      let value = '';
      i += 1;
      while (i < text.length) {
        const ch = text[i];
        if (ch === '\\') {
          const esc = text[i + 1];
          value += ESCAPES[esc] ?? esc;
          i += 2;
        } else if (ch === quote && text[i + 1] === quote) {
          value += quote;
          i += 2;
        } else if (ch === quote) {
          i += 1;
          break;
        } else {
          value += ch;
          i += 1;
        }
      }
      return value;
    }
    let raw = '';
    while (i < text.length && text[i] !== ',' && text[i] !== ')') {
      raw += text[i];
      i += 1;
    }
    raw = raw.trim();
    if (/^NULL$/i.test(raw)) return null;
    if (/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(raw)) return Number(raw);
    if (/^_binary\s*/i.test(raw)) return raw.replace(/^_binary\s*/i, '');
    return raw;
  };

  while (i < text.length) {
    skipSpace();
    if (text[i] !== '(') break;
    i += 1;
    const row = [];
    for (;;) {
      row.push(readValue());
      while (/\s/.test(text[i])) i += 1;
      if (text[i] === ',') {
        i += 1;
      } else {
        i += 1; // closing parenthesis
        break;
      }
    }
    rows.push(row);
  }
  return rows;
}

function parseDump(sql) {
  const columnsByTable = {};
  const tables = {};

  for (const statement of splitStatements(sql)) {
    if (/^CREATE\s+TABLE/i.test(statement)) {
      const created = parseCreateTable(statement);
      if (created) columnsByTable[created.table] = created.columns;
      continue;
    }

    const insert = statement.match(/^(?:INSERT|REPLACE)\s+(?:IGNORE\s+)?INTO\s+(`[^`]+`|\w+)\s*(\(([^)]*)\))?\s*VALUES\s*([\s\S]*)$/i);
    if (!insert) continue;

    const table = unquoteName(insert[1]);
    const columns = insert[3] ? insert[3].split(',').map(unquoteName) : columnsByTable[table];
    if (!columns) throw new Error(`Cannot read rows of "${table}": the dump has no column names for it`);

    tables[table] ||= [];
    for (const values of parseValueTuples(insert[4])) {
      tables[table].push(Object.fromEntries(columns.map((column, index) => [column, values[index]])));
    }
  }
  return tables;
}

module.exports = { parseDump, splitStatements, parseValueTuples };
