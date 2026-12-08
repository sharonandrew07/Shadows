import { NextResponse } from "next/server";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { activeRoomCount } from "@/server/rooms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  // Report on the database without letting an unreachable one stall the probe.
  const dbOk = await Promise.race([
    db.execute(sql`select 1`).then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 1500)),
  ]);
  return NextResponse.json({
    status: "ok",
    game: "shadows",
    rooms: activeRoomCount(),
    db: dbOk,
    time: Date.now(),
  });
}
