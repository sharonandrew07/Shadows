import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

function createPool() {
  const created = new Pool({
    connectionString: databaseUrl,
    // Fail fast instead of hanging requests when the database is unreachable.
    connectionTimeoutMillis: 5000,
  });
  // The database only stores profiles and match history. If it drops an idle
  // connection (or goes away entirely) live matches must carry on regardless.
  created.on("error", (err) => {
    console.error("[db] idle connection error:", err.message);
  });
  return created;
}

export const pool = globalForDb.__arenaNextJsPostgresqlPool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

export const db = drizzle(pool);
