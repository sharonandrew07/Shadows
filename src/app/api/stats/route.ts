import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { matches, matchPlayers, profiles } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    await ensureSchema();
    const top = await db
      .select({
        name: profiles.name,
        wins: profiles.wins,
        matches: profiles.matches,
        escapes: profiles.escapes,
        objectives: profiles.objectives,
      })
      .from(profiles)
      .orderBy(desc(profiles.wins))
      .limit(10);

    const recent = await db
      .select({
        id: matches.id,
        code: matches.code,
        outcome: matches.outcome,
        endedAt: matches.endedAt,
        winnerTeams: matches.winnerTeams,
      })
      .from(matches)
      .orderBy(desc(matches.endedAt))
      .limit(8);

    const counts = await db.select({ n: sql<number>`count(*)::int` }).from(matchPlayers);

    return NextResponse.json({ top, recent, players: counts[0]?.n ?? 0 });
  } catch (err) {
    console.error("[shadows:stats]", err);
    return NextResponse.json({ top: [], recent: [], players: 0 });
  }
}

export async function POST(req: Request) {
  try {
    const { playerId } = (await req.json()) as { playerId?: string };
    if (!playerId) return NextResponse.json({ error: "bad request" }, { status: 400 });
    await ensureSchema();
    const rows = await db.select().from(profiles).where(eq(profiles.id, playerId)).limit(1);
    return NextResponse.json({ profile: rows[0] ?? null });
  } catch {
    return NextResponse.json({ profile: null });
  }
}
