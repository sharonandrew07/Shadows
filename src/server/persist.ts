import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { matches, matchPlayers, profiles, rooms as roomsTable } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import type { Room } from "./rooms";
import type { Cosmetic } from "@/game/types";

const safe = async (fn: () => Promise<void>) => {
  try {
    await ensureSchema();
    await fn();
  } catch (err) {
    console.error("[shadows:persist]", err);
  }
};

export async function ensureProfile(id: string, token: string, name: string, cosmetic: Cosmetic) {
  await safe(async () => {
    await db
      .insert(profiles)
      .values({ id, token, name, cosmetic: cosmetic as unknown as Record<string, number> })
      .onConflictDoUpdate({ target: profiles.id, set: { token, name, cosmetic: cosmetic as unknown as Record<string, number>, updatedAt: new Date() } });
  });
}

export async function persistRoom(room: Room) {
  await safe(async () => {
    await db
      .insert(roomsTable)
      .values({
        id: room.id,
        code: room.code,
        isPublic: room.isPublic,
        hostId: room.hostId,
        phase: room.phase,
        mapName: "ashgrove-manor",
        settings: { durationSec: room.durationSec },
      })
      .onConflictDoUpdate({
        target: roomsTable.id,
        set: { phase: room.phase, updatedAt: new Date(), code: room.code },
      });
  });
}

export async function persistMatch(room: Room) {
  const engine = room.engine;
  if (!engine || room.matchDbId) return;
  await safe(async () => {
    const res = await db
      .insert(matches)
      .values({
        roomId: room.id,
        code: room.code,
        mapName: "ashgrove-manor",
        endedAt: new Date(),
        outcome: engine.outcome,
        winnerTeams: engine.winnerTeams,
        summary: {
          highlights: engine.highlights,
          alarms: engine.alarmsTriggered,
          relicEscaped: engine.relicEscaped,
          lightsOnSec: Math.round(engine.lightsOnSec),
        },
      })
      .returning({ id: matches.id });
    const matchId = res[0]?.id;
    if (!matchId) return;
    room.matchDbId = matchId;
    const rows = engine.resultsView().players.map((p) => ({
      matchId,
      playerId: p.id,
      name: p.name,
      role: p.role,
      team: room.engine?.players.get(p.id)?.team ?? "solo",
      objective: p.objective,
      objectiveDone: p.objectiveDone,
      won: p.won,
      escaped: p.escaped,
      captured: p.captured,
      survived: p.survived,
      stats: p.stats,
    }));
    if (rows.length) await db.insert(matchPlayers).values(rows);
    for (const p of rows) {
      await db
        .update(profiles)
        .set({
          matches: sql`${profiles.matches} + 1`,
          wins: sql`${profiles.wins} + ${p.won ? 1 : 0}`,
          escapes: sql`${profiles.escapes} + ${p.escaped ? 1 : 0}`,
          captures: sql`${profiles.captures} + ${p.stats.captures}`,
          objectives: sql`${profiles.objectives} + ${p.objectiveDone ? 1 : 0}`,
          playtimeSec: sql`${profiles.playtimeSec} + ${room.engine?.durationSec ?? 0}`,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, p.playerId));
    }
  });
}
