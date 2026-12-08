import { NextResponse } from "next/server";
import { findRoomById } from "@/server/rooms";
import { ensureProfile, persistMatch, persistRoom } from "@/server/persist";
import type { ClientAction, ClientInput, Cosmetic, RoleId } from "@/game/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface Body {
  roomId: string;
  playerId: string;
  token: string;
  input?: ClientInput;
  actions?: ClientAction[];
  wantState?: boolean;
}

const buckets = new Map<string, { tokens: number; last: number }>();

function rateLimit(key: string, perSecond: number) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b) {
    b = { tokens: perSecond, last: now };
    buckets.set(key, b);
  }
  const delta = (now - b.last) / 1000;
  b.tokens = Math.min(perSecond, b.tokens + delta * perSecond);
  b.last = now;
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}

const INSTANT_STATE_ACTIONS = new Set(["ready", "start", "skip", "again", "profile", "settings", "flashlight"]);

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  if (!body.roomId || !body.playerId || !body.token) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!rateLimit(`${body.roomId}:${body.playerId}`, 45)) {
    return NextResponse.json({ error: "slow down" }, { status: 429 });
  }
  const room = findRoomById(body.roomId);
  if (!room || room.phase === "closed") return NextResponse.json({ error: "room closed" }, { status: 410 });
  const member = room.auth(body.playerId, body.token);
  if (!member) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const messages: string[] = [];
  let forceState = false;

  if (body.input && room.phase === "playing" && room.engine) {
    const i = body.input;
    const mx = Number.isFinite(i.mx) ? Math.max(-1, Math.min(1, i.mx)) : 0;
    const my = Number.isFinite(i.my) ? Math.max(-1, Math.min(1, i.my)) : 0;
    room.engine.setInput(body.playerId, mx, my, !!i.sprint, Number.isFinite(i.facing) ? i.facing : 0);
  }

  for (const a of body.actions ?? []) {
    if (INSTANT_STATE_ACTIONS.has(a.kind)) forceState = true;
    switch (a.kind) {
      case "ready":
        if (room.phase === "lobby") {
          room.setReady(body.playerId, !member.ready);
          room.maybeStart();
        }
        break;
      case "start":
        if (room.hostId === body.playerId && room.phase === "lobby" && room.members.size >= 1) {
          room.start();
        }
        break;
      case "skip":
        if (room.hostId === body.playerId && room.phase === "briefing") {
          room.skipBriefing();
        }
        break;
      case "profile":
        if (a.arg) {
          try {
            const parsed = JSON.parse(a.arg) as { name?: string; cosmetic?: Cosmetic };
            room.updateProfile(body.playerId, parsed.name, parsed.cosmetic);
            void ensureProfile(member.id, member.token, member.name, member.cosmetic);
          } catch {
            /* ignore malformed */
          }
        }
        break;
      case "settings":
        if (room.hostId === body.playerId && room.phase === "lobby" && a.arg) {
          try {
            const parsed = JSON.parse(a.arg) as {
              durationSec?: number;
              isPublic?: boolean;
              preferredRole?: RoleId | "random";
            };
            room.updateSettings(parsed);
          } catch {
            /* ignore malformed */
          }
        }
        break;
      case "interact":
        if (room.engine && room.phase === "playing") {
          const nearBefore = room.engine.snapshotFor(body.playerId).you?.nearInteract;
          const msg = room.engine.interact(body.playerId);
          if (msg) messages.push(msg);
          if (nearBefore && nearBefore.id.startsWith("i_") && room.engine.players.get(body.playerId)?.role === "hunter") {
            const extra = room.engine.handleInvestigate(body.playerId, nearBefore.id);
            if (extra && extra.startsWith("Logged:")) messages.push(extra);
          }
        }
        break;
      case "ability":
        if (room.engine && room.phase === "playing") {
          const msg = room.engine.useAbility(body.playerId, a.arg ?? "");
          if (msg) messages.push(msg);
        }
        break;
      case "flashlight":
        if (room.engine && room.phase === "playing") room.engine.toggleFlashlight(body.playerId);
        break;
      case "chat":
        if (room.engine) {
          const err = room.engine.sendChat(body.playerId, a.arg ?? "", "all");
          if (err) messages.push(err);
        }
        break;
      case "emote":
        if (room.engine) room.engine.pushFeed(`${member.name} ${a.arg ?? "👀"}`, "info");
        break;
      case "again":
        if (room.phase === "results" && room.hostId === body.playerId) {
          room.restart();
        }
        break;
      case "leave":
        room.leave(body.playerId);
        break;
      case "abort":
        if (room.hostId === body.playerId) room.phase = "closed";
        break;
    }
  }

  // persist match results exactly once
  if (room.engine && room.engine.phase === "results" && !room.matchDbId) {
    void persistMatch(room);
    void persistRoom(room);
  }

  if (body.wantState || forceState) {
    // This response is a complete snapshot, so make the next stream frame complete as well.
    room.resetStream(body.playerId);
    return NextResponse.json({
      ok: true,
      messages,
      phase: room.phase,
      state: room.snapshotFor(body.playerId),
    });
  }
  return NextResponse.json({ ok: true, messages, phase: room.phase });
}
