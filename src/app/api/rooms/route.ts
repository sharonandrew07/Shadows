import { NextResponse } from "next/server";
import { createRoom, findOpenPublicRoom, listPublicRooms } from "@/server/rooms";
import { ensureProfile } from "@/server/persist";
import { uid } from "@/server/rng";
import type { Cosmetic, RoleId } from "@/game/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface Body {
  playerId?: string;
  token?: string;
  name?: string;
  cosmetic?: Cosmetic;
  isPublic?: boolean;
  durationSec?: number;
  training?: boolean;
  preferredRole?: RoleId | "random";
}

export async function GET() {
  return NextResponse.json({ rooms: listPublicRooms() });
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
  const training = body.training === true;
  const isPublic = training ? false : body.isPublic !== false;
  const durationSec = Math.max(120, Math.min(600, body.durationSec ?? 300));

  void ensureProfile(playerId, token, name, cosmetic);

  const room = createRoom({ id: playerId, token, name, cosmetic }, isPublic, durationSec, training);
  if (body.preferredRole) room.updateSettings({ preferredRole: body.preferredRole });
  if (training) room.start();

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

export async function PUT(req: Request) {
  // quick match: find an open public room, else create one
  let body: Body = {};
  try {
    body = (await req.json()) as Body;
  } catch {
    /* ignore */
  }
  const playerId = (body.playerId || uid("p_")).slice(0, 40);
  const token = (body.token || uid("t_")).slice(0, 40);
  const name = (body.name || "Guest").trim().slice(0, 18) || "Guest";
  const cosmetic = body.cosmetic ?? { body: 0, hair: 0, hat: 0, accent: 0, mask: 0 };
  void ensureProfile(playerId, token, name, cosmetic);

  let room = findOpenPublicRoom();
  if (!room) room = createRoom({ id: playerId, token, name, cosmetic }, true, 300);
  const res = room.addMember({ id: playerId, token, name, cosmetic });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 409 });
  return NextResponse.json({
    roomId: room.id,
    code: room.code,
    playerId,
    token,
    isPublic: true,
    phase: room.phase,
    state: room.snapshotFor(playerId),
  });
}
