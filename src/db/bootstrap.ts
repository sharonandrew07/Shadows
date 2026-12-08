import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Creates the tables on first use, so a fresh deployment needs no manual
 * migration step. Every statement is idempotent and mirrors `src/db/schema.ts`
 * exactly (same names, defaults, indexes and constraint names), which keeps
 * `drizzle-kit push` a no-op against a database prepared this way.
 */
const STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS "profiles" (
    "id" text PRIMARY KEY NOT NULL,
    "token" text NOT NULL,
    "name" text NOT NULL,
    "cosmetic" jsonb NOT NULL,
    "matches" integer DEFAULT 0 NOT NULL,
    "wins" integer DEFAULT 0 NOT NULL,
    "escapes" integer DEFAULT 0 NOT NULL,
    "captures" integer DEFAULT 0 NOT NULL,
    "objectives" integer DEFAULT 0 NOT NULL,
    "playtime_sec" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "rooms" (
    "id" text PRIMARY KEY NOT NULL,
    "code" text NOT NULL,
    "is_public" boolean DEFAULT true NOT NULL,
    "host_id" text NOT NULL,
    "phase" text DEFAULT 'lobby' NOT NULL,
    "map_name" text DEFAULT 'ashgrove-manor' NOT NULL,
    "settings" jsonb NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "matches" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "room_id" text NOT NULL,
    "code" text NOT NULL,
    "map_name" text NOT NULL,
    "started_at" timestamp with time zone DEFAULT now() NOT NULL,
    "ended_at" timestamp with time zone,
    "outcome" text,
    "winner_teams" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "summary" jsonb DEFAULT '{}'::jsonb NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "match_players" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "match_id" uuid NOT NULL,
    "player_id" text NOT NULL,
    "name" text NOT NULL,
    "role" text NOT NULL,
    "team" text NOT NULL,
    "objective" text NOT NULL,
    "objective_done" boolean DEFAULT false NOT NULL,
    "won" boolean DEFAULT false NOT NULL,
    "escaped" boolean DEFAULT false NOT NULL,
    "captured" boolean DEFAULT false NOT NULL,
    "survived" boolean DEFAULT false NOT NULL,
    "stats" jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT "match_players_match_id_matches_id_fk"
      FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE cascade
  )`,
  `CREATE INDEX IF NOT EXISTS "profiles_name_idx" ON "profiles" USING btree ("name")`,
  `CREATE INDEX IF NOT EXISTS "rooms_code_idx" ON "rooms" USING btree ("code")`,
  `CREATE INDEX IF NOT EXISTS "rooms_phase_idx" ON "rooms" USING btree ("phase")`,
  `CREATE INDEX IF NOT EXISTS "matches_code_idx" ON "matches" USING btree ("code")`,
  `CREATE INDEX IF NOT EXISTS "match_players_match_idx" ON "match_players" USING btree ("match_id")`,
];

let ready: Promise<void> | null = null;

/** Resolves once the schema exists. Runs the DDL once per process; retries after a failure. */
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      for (const statement of STATEMENTS) {
        await db.execute(sql.raw(statement));
      }
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}
