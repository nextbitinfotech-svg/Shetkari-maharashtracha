import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const databaseUrl = (process.env['DATABASE_URL'] ?? '').trim();
const sqlHost = process.env['SQL_HOST'];
const sqlDbName = process.env['SQL_DB_NAME'];
const user = process.env['SQL_ADMIN_USER'] ?? process.env['SQL_USER'];
const password = process.env['SQL_ADMIN_PASSWORD'] ?? process.env['SQL_PASSWORD'];

if (!databaseUrl) {
  if (!sqlHost) throw new Error('DATABASE_URL or SQL_HOST must be set in environment variables.');
  if (!sqlDbName) throw new Error('SQL_DB_NAME must be set in environment variables.');
  if (!user) throw new Error('SQL_ADMIN_USER or SQL_USER must be set in environment variables.');
  if (!password) throw new Error('SQL_ADMIN_PASSWORD or SQL_PASSWORD must be set in environment variables.');
}

const useSsl =
  process.env['SQL_SSL'] === 'true' ||
  Boolean(
    databaseUrl &&
      (databaseUrl.includes('supabase.') ||
        databaseUrl.includes('neon.tech') ||
        databaseUrl.includes('render.com') ||
        databaseUrl.includes('sslmode=require')),
  ) ||
  Boolean(
    sqlHost &&
      (sqlHost.includes('supabase.') ||
        sqlHost.includes('neon.tech') ||
        sqlHost.includes('render.com')),
  );

let parsedUrlCredentials: {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
} | null = null;

if (databaseUrl) {
  const parsed = new URL(databaseUrl);
  parsedUrlCredentials = {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 5432,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\/+/, '') || 'postgres',
  };
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: parsedUrlCredentials
    ? {
        ...parsedUrlCredentials,
        ssl: useSsl ? { rejectUnauthorized: false } : false,
      }
    : {
        host: sqlHost!,
        port: process.env['SQL_PORT'] ? Number(process.env['SQL_PORT']) : 5432,
        user: user!,
        password: password!,
        database: sqlDbName!,
        ssl: useSsl ? { rejectUnauthorized: false } : false,
      },
  verbose: true,
});
