import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uuid,
  index,
} from "drizzle-orm/pg-core";

/** Persistent player profiles (client keeps a private token in localStorage). */
export const profiles = pgTable(
  "profiles",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull(),
    name: text("name").notNull(),
    cosmetic: jsonb("cosmetic").$type<Record<string, number | string>>().notNull(),
    matches: integer("matches").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    escapes: integer("escapes").notNull().default(0),
    captures: integer("captures").notNull().default(0),
    objectives: integer("objectives").notNull().default(0),
    playtimeSec: integer("playtime_sec").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("profiles_name_idx").on(t.name)],
);

/** Room registry so room codes survive across processes / restarts. */
export const rooms = pgTable(
  "rooms",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    isPublic: boolean("is_public").notNull().default(true),
    hostId: text("host_id").notNull(),
    phase: text("phase").notNull().default("lobby"),
    mapName: text("map_name").notNull().default("ashgrove-manor"),
    settings: jsonb("settings").$type<Record<string, number | boolean>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("rooms_code_idx").on(t.code), index("rooms_phase_idx").on(t.phase)],
);

/** Completed match records used for the results screen, stats and achievements. */
export const matches = pgTable(
  "matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roomId: text("room_id").notNull(),
    code: text("code").notNull(),
    mapName: text("map_name").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    outcome: text("outcome"),
    winnerTeams: jsonb("winner_teams").$type<string[]>().notNull().default([]),
    summary: jsonb("summary").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index("matches_code_idx").on(t.code)],
);

export const matchPlayers = pgTable(
  "match_players",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    playerId: text("player_id").notNull(),
    name: text("name").notNull(),
    role: text("role").notNull(),
    team: text("team").notNull(),
    objective: text("objective").notNull(),
    objectiveDone: boolean("objective_done").notNull().default(false),
    won: boolean("won").notNull().default(false),
    escaped: boolean("escaped").notNull().default(false),
    captured: boolean("captured").notNull().default(false),
    survived: boolean("survived").notNull().default(false),
    stats: jsonb("stats").$type<Record<string, number>>().notNull().default({}),
  },
  (t) => [index("match_players_match_idx").on(t.matchId)],
);
