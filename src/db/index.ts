import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function shouldUseSsl(host?: string, connectionString?: string): boolean {
  if (process.env['SQL_SSL'] === 'true') return true;
  if (process.env['SQL_SSL'] === 'false') return false;
  if (connectionString) {
    return (
      connectionString.includes('supabase.') ||
      connectionString.includes('neon.tech') ||
      connectionString.includes('render.com') ||
      connectionString.includes('sslmode=require')
    );
  }
  if (!host) return false;
  return (
    host.includes('supabase.') ||
    host.includes('neon.tech') ||
    host.includes('render.com')
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString = (process.env['DATABASE_URL'] ?? '').trim();
    const host = process.env['SQL_HOST'];
    const useSsl = shouldUseSsl(host, connectionString);

    global._postgresPool = connectionString
      ? new Pool({
          connectionString,
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
          max: 10,
          connectionTimeoutMillis: 15000,
        })
      : new Pool({
          host,
          port: process.env['SQL_PORT'] ? Number(process.env['SQL_PORT']) : undefined,
          user: process.env['SQL_USER'],
          password: process.env['SQL_PASSWORD'],
          database: process.env['SQL_DB_NAME'],
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
          max: 10,
          connectionTimeoutMillis: 15000,
        });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
