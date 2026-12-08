import { NextResponse } from "next/server";
import { createRoom, findOpenPublicRoom, findRoomByCode } from "@/server/rooms";
import { ensureProfile } from "@/server/persist";
import { uid } from "@/server/rng";
import type { Cosmetic } from "@/game/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface Body {
  code?: string;
  playerId?: string;
  token?: string;
  name?: string;
  cosmetic?: Cosmetic;
  isPublic?: boolean;
  durationSec?: number;
}

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const playerId = (body.playerId || uid("p_")).slice(0, 40);
  const token = (body.token || uid("t_")).slice(0, 40);
  const name = (body.name || "Guest").trim().slice(0, 18) || "Guest";
  const cosmetic = body.cosmetic ?? { body: 0, hair: 0, hat: 0, accent: 0, mask: 0 };
  void ensureProfile(playerId, token, name, cosmetic);

  const code = (body.code || "").toUpperCase().trim();
  const wantsPrivate = body.isPublic === false && !code;
  let room = wantsPrivate
    ? createRoom({ id: playerId, token, name, cosmetic }, false, body.durationSec ?? 300)
    : code
      ? findRoomByCode(code)
      : findOpenPublicRoom();
  if (!room) {
    if (!code) {
      room = createRoom({ id: playerId, token, name, cosmetic }, true, body.durationSec ?? 300);
    } else {
      return NextResponse.json(
        { error: "Room not found. Codes expire a minute after everyone leaves." },
        { status: 404 },
      );
    }
  }
  if (room.phase === "closed") return NextResponse.json({ error: "That room has closed." }, { status: 410 });
  const res = room.addMember({ id: playerId, token, name, cosmetic });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 409 });
  return NextResponse.json({
    roomId: room.id,
    code: room.code,
    playerId,
    token,
    isPublic: room.isPublic,
    phase: room.phase,
    state: room.snapshotFor(playerId),
  });
}
