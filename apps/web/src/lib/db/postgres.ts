import { Pool, types, type PoolConfig, type QueryResultRow } from 'pg';
import { captureOperationalError } from '../observability/report';
import { recordDbBatch, recordDbQuery } from '../observability/perf';
import type { Database, PreparedStatement, Row } from './types';

const SQL_CACHE_LIMIT = 2048;
const sqlCache = new Map<string, string>();

/**
 * Tables read by `lume_resource_visible` and `vault_folder_visible`. Only batches that write to
 * one of these tables need the exclusive `lume:content-acl` advisory lock; unrelated batches
 * (traces, notifications, queues, indexing) run without blocking `aclReadTransaction` readers.
 */
const ACL_WRITE_TARGET_RE = /\b(?:insert\s+into|update(?:\s+only)?|delete\s+from|truncate(?:\s+table)?|merge\s+into)\s+(?:"?[a-z_]\w*"?\.)?"?(?:vault_case|vault_folder|vault_folder_member|vault_document|case_page|case_participant|office_member|research_case_reference|research_material|research_material_version|research_judgment|judicial_source_installation)"?\b/i;

export function batchRequiresAclLock(statements: readonly { sql: string }[]): boolean {
  return statements.some(statement => ACL_WRITE_TARGET_RE.test(statement.sql));
}

/** Parameter binding and case-preserving identifiers for the application's SQL interface. */
export function postgresSql(sql: string): string {
  const cached = sqlCache.get(sql);
  if (cached !== undefined) return cached;
  let parameter = 0;
  const translated = sql.replace(/'(?:(?:'')|[^'])*'|"(?:(?:"")|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|\$([a-zA-Z_]\w*)?\$[\s\S]*?\$\1\$|\?|\b[A-Za-z_]\w*\b/g, token => {
    if (token === '?') return `$${++parameter}`;
    if (token.startsWith("'") || token.startsWith('"') || token.startsWith('--') || token.startsWith('/*') || token.startsWith('$')) return token;
    // PostgreSQL folds unquoted identifiers; preserve existing camelCase response aliases.
    if (token === 'user' || /[a-z][A-Z]/.test(token)) return `"${token}"`;
    return token;
  });
  if (sqlCache.size >= SQL_CACHE_LIMIT) sqlCache.clear();
  sqlCache.set(sql, translated);
  return translated;
}

function integer(value: string): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new RangeError('Database integer exceeds JavaScript precision.');
  return result;
}

// Better Auth uses the pool directly and retains pg's Date decoding. Business DTOs use ISO text.
const businessTypes = {
  getTypeParser(oid: number, format?: 'text' | 'binary') {
    if (format !== 'binary') {
      if (oid === 20) return integer;
      if (oid === 1114 || oid === 1184) return (value: string) => new Date(oid === 1114 ? `${value}Z` : value).toISOString();
      if (oid === 1082) return (value: string) => value;
    }
    return types.getTypeParser(oid, format);
  },
};

export function createPostgresPool(connectionString: string, options: PoolConfig = {}): Pool {
  const pool = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 15_000, idleTimeoutMillis: 30_000, ...options });
  // Idle socket errors must not become uncaught process errors; request errors still reject normally.
  pool.on('error', error => {
    // workerd can report socket closure after an intentionally ended request pool.
    if (pool.ending || pool.ended) return;
    captureOperationalError(error, 'database.connection');
    console.error('PostgreSQL idle connection failed.');
  });
  return pool;
}

/** Statements on one connection inside BEGIN/COMMIT, for row locks that must span several reads and writes. */
export type Transaction = Pick<Database, 'prepare'>;
export async function postgresTransaction<T>(pool: Pool, action: (tx: Transaction) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  const query = async (sql: string, params: readonly unknown[]) => {
    const started = performance.now();
    try {
      return await client.query<QueryResultRow>({ text: postgresSql(sql), values: [...params], types: businessTypes });
    } finally {
      recordDbQuery(performance.now() - started);
    }
  };
  const tx: Transaction = {
    prepare: (sql: string): PreparedStatement => ({
      async get<T = Row>(...params: unknown[]) { return (await query(sql, params)).rows[0] as T | undefined; },
      async all<T = Row>(...params: unknown[]) { return (await query(sql, params)).rows as T[]; },
      async run(...params: unknown[]) { return { changes: (await query(sql, params)).rowCount ?? 0, lastInsertRowid: 0 }; },
      bind(...params: unknown[]) { return { sql, params }; },
    }),
  };
  try {
    await client.query('BEGIN');
    const result = await action(tx);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export function postgresDatabase(pool: Pool): Database {
  const query = async (sql: string, params: readonly unknown[] = []) => {
    const started = performance.now();
    try {
      return await pool.query<QueryResultRow>({ text: postgresSql(sql), values: [...params], types: businessTypes });
    } finally {
      recordDbQuery(performance.now() - started);
    }
  };
  const prepare = (sql: string): PreparedStatement => ({
    async get<T = Row>(...params: unknown[]) { return (await query(sql, params)).rows[0] as T | undefined; },
    async all<T = Row>(...params: unknown[]) { return (await query(sql, params)).rows as T[]; },
    async run(...params: unknown[]) { return { changes: (await query(sql, params)).rowCount ?? 0, lastInsertRowid: 0 }; },
    bind(...params: unknown[]) { return { sql, params }; },
  });
  return {
    prepare,
    async exec(sql) {
      const started = performance.now();
      try { await pool.query(postgresSql(sql)); }
      finally { recordDbQuery(performance.now() - started); }
    },
    async batch(statements) {
      if (!statements.length) return [];
      const started = performance.now();
      const needsAclLock = batchRequiresAclLock(statements);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (needsAclLock) {
          await client.query("SELECT pg_advisory_xact_lock(hashtextextended('lume:content-acl:' || current_schema(),0))");
        }
        const results = [];
        for (const statement of statements) {
          const result = await client.query(postgresSql(statement.sql), [...statement.params]);
          results.push({ changes: result.rowCount ?? 0, lastInsertRowid: 0 });
        }
        await client.query('COMMIT');
        recordDbBatch(statements.length, performance.now() - started, needsAclLock);
        return results;
      } catch (error) {
        await client.query('ROLLBACK');
        recordDbBatch(statements.length, performance.now() - started, needsAclLock);
        throw error;
      } finally { client.release(); }
    },
    async close() { await pool.end(); },
  };
}
