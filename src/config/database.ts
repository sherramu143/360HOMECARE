import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { Pool, type QueryResult, type QueryResultRow } from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Minimal query interface shared by pg.Pool, pg.PoolClient, and PGlite test adapters.
 */
export interface DbClient {
  query<T extends QueryResultRow = Record<string, unknown>>(
    text: string,
    params?: unknown[]
  ): Promise<Pick<QueryResult<T>, 'rows' | 'rowCount'>>;
  exec?(sql: string): Promise<void>;
  withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function createPostgresDb(connectionString: string, ssl = false): DbClient {
  const pool = new Pool({
    connectionString,
    max: 15,
    idleTimeoutMillis: 30_000,
    ssl: ssl ? { rejectUnauthorized: false } : undefined,
  });

  const db: DbClient = {
    async query<T extends QueryResultRow = Record<string, unknown>>(
      text: string,
      params?: unknown[]
    ) {
      const res = await pool.query<T>(text, params);
      return { rows: res.rows, rowCount: res.rowCount };
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
    async withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      const txClient: DbClient = {
        async query<R extends QueryResultRow = Record<string, unknown>>(
          text: string,
          params?: unknown[]
        ) {
          const res = await client.query<R>(text, params);
          return { rows: res.rows, rowCount: res.rowCount };
        },
        async exec(sql: string) {
          await client.query(sql);
        },
        async withTransaction<U>(inner: (innerTx: DbClient) => Promise<U>): Promise<U> {
          return inner(txClient);
        },
        async close() {
          // Managed by outer transaction
        },
      };

      try {
        await client.query('BEGIN');
        const result = await fn(txClient);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };

  return db;
}

export async function createEmbeddedPostgresDb(dataDir?: string): Promise<DbClient> {
  if (dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;

  const db: DbClient = {
    async query<T extends QueryResultRow = Record<string, unknown>>(
      text: string,
      params?: unknown[]
    ) {
      const res = await pg.query<T>(text, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    },
    async exec(sql: string) {
      await pg.exec(sql);
    },
    async withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      return pg.transaction(async (pgTx) => {
        const txClient: DbClient = {
          async query<R extends QueryResultRow = Record<string, unknown>>(
            text: string,
            params?: unknown[]
          ) {
            const res = await pgTx.query<R>(text, params);
            return {
              rows: res.rows,
              rowCount: res.affectedRows ?? res.rows.length,
            };
          },
          async withTransaction<U>(inner: (innerTx: DbClient) => Promise<U>): Promise<U> {
            return inner(txClient);
          },
          async close() {
            // Managed by outer transaction
          },
        };
        return fn(txClient);
      });
    },
    async close() {
      await pg.close();
    },
  };

  return db;
}

export async function initDatabaseSchema(db: DbClient): Promise<void> {
  const candidates = [
    path.resolve(__dirname, '..', 'db', 'schema.sql'),
    path.resolve(process.cwd(), 'src', 'db', 'schema.sql'),
  ];
  const schemaPath = candidates.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    throw new Error(`Could not locate schema.sql in: ${candidates.join(', ')}`);
  }
  const sql = fs.readFileSync(schemaPath, 'utf8');
  if (db.exec) {
    await db.exec(sql);
  } else {
    await db.query(sql);
  }
}
