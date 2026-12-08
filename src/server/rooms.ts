import { Engine, BROADCAST_MS, TICK_MS, RESULTS_LINGER_MS } from "./engine";
import { makeCode, uid } from "./rng";
import { SLOW_SECTIONS, type Cosmetic, type LobbyPlayerView, type RoleId, type Snapshot } from "@/game/types";

export interface RoomMember {
  id: string;
  token: string;
  name: string;
  cosmetic: Cosmetic;
  ready: boolean;
  connected: boolean;
  lastSeen: number;
  isHost: boolean;
}

/** A live stream subscriber. `sent` remembers the last copy of each slow section it received. */
type Sub = { id: string; send: (payload: string) => void; alive: boolean; sent: Map<string, string> };

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 12;

export class Room {
  id = uid("room_");
  code = makeCode();
  isPublic: boolean;
  training: boolean;
  preferredRole: RoleId | "random" = "random";
  hostId: string;
  phase: "lobby" | "briefing" | "playing" | "results" | "closed" = "lobby";
  members = new Map<string, RoomMember>();
  order: string[] = [];
  engine: Engine | null = null;
  subs = new Map<string, Sub>();
  createdAt = Date.now();
  lastActivity = Date.now();
  countdownStart = 0;
  matchDbId: string | null = null;
  durationSec: number;
  lastBroadcast = 0;
  briefingUntil = 0;
  private seq = 0;
  onPersist: ((room: Room) => void) | null = null;
  onMatchEnd: ((room: Room) => void) | null = null;

  constructor(
    host: { id: string; token: string; name: string; cosmetic: Cosmetic },
    isPublic: boolean,
    durationSec: number,
    training = false,
  ) {
    this.isPublic = training ? false : isPublic;
    this.training = training;
    this.hostId = host.id;
    this.durationSec = Math.max(120, Math.min(600, durationSec || 300));
    this.addMember(host, true);
  }

  addMember(m: { id: string; token: string; name: string; cosmetic: Cosmetic }, host = false): { ok: boolean; error?: string } {
    const cleanName = m.name.trim().slice(0, 18) || "Guest";
    if (this.members.has(m.id)) {
      const ex = this.members.get(m.id)!;
      ex.token = m.token;
      ex.name = cleanName;
      ex.cosmetic = m.cosmetic;
      ex.connected = true;
      ex.lastSeen = Date.now();
      if (this.engine && (this.phase === "briefing" || this.phase === "playing")) {
        this.engine.attachPlayer({ id: ex.id, name: ex.name, cosmetic: ex.cosmetic });
      }
      return { ok: true };
    }
    if (this.phase === "closed") return { ok: false, error: "That room has closed." };
    if (this.phase === "results") return { ok: false, error: "That match already ended." };
    if (this.members.size >= MAX_PLAYERS) return { ok: false, error: "This room is full." };
    const member: RoomMember = {
      id: m.id,
      token: m.token,
      name: cleanName,
      cosmetic: m.cosmetic,
      ready: false,
      connected: true,
      lastSeen: Date.now(),
      isHost: host,
    };
    this.members.set(m.id, member);
    this.order.push(m.id);
    if (this.members.size >= 2) this.training = false;
    if (this.engine && (this.phase === "briefing" || this.phase === "playing")) {
      this.engine.attachPlayer({ id: member.id, name: member.name, cosmetic: member.cosmetic });
    }
    this.lastActivity = Date.now();
    return { ok: true };
  }

  updateProfile(playerId: string, name?: string, cosmetic?: Cosmetic) {
    const m = this.members.get(playerId);
    if (!m) return;
    if (typeof name === "string" && name.trim()) m.name = name.trim().slice(0, 18);
    if (cosmetic && typeof cosmetic === "object") {
      m.cosmetic = {
        body: Math.max(0, Math.floor(Number(cosmetic.body) || 0)),
        hair: Math.max(0, Math.floor(Number(cosmetic.hair) || 0)),
        hat: Math.max(0, Math.floor(Number(cosmetic.hat) || 0)),
        accent: Math.max(0, Math.floor(Number(cosmetic.accent) || 0)),
        mask: Math.max(0, Math.floor(Number(cosmetic.mask) || 0)),
      };
    }
    this.lastActivity = Date.now();
  }

  updateSettings(patch: { durationSec?: number; isPublic?: boolean; preferredRole?: RoleId | "random" }) {
    if (typeof patch.durationSec === "number" && Number.isFinite(patch.durationSec)) {
      this.durationSec = Math.max(120, Math.min(600, Math.round(patch.durationSec)));
    }
    if (typeof patch.isPublic === "boolean" && !this.training) {
      this.isPublic = patch.isPublic;
    }
    if (patch.preferredRole) {
      const allowed = new Set(["random", "infiltrator", "hunter", "shadow", "impostor", "independent"]);
      if (allowed.has(patch.preferredRole)) this.preferredRole = patch.preferredRole;
    }
    this.lastActivity = Date.now();
  }

  skipBriefing() {
    if (this.phase !== "briefing") return;
    const now = Date.now();
    this.phase = "playing";
    this.briefingUntil = now;
    if (this.engine) {
      this.engine.startedAt = now;
      this.engine.pushFeed("The night begins. Nobody here is entirely honest.", "event");
    }
    this.broadcastEvent("phase", "playing");
  }

  auth(playerId: string, token: string): RoomMember | null {
    const m = this.members.get(playerId);
    if (!m) return null;
    if (m.token !== token) return null;
    m.lastSeen = Date.now();
    m.connected = true;
    return m;
  }

  leave(playerId: string) {
    const m = this.members.get(playerId);
    if (!m) return;
    m.connected = false;
    if (this.phase === "lobby") {
      this.members.delete(playerId);
      this.order = this.order.filter((x) => x !== playerId);
      if (this.hostId === playerId && this.order.length) this.hostId = this.order[0];
      if (this.members.size === 0) this.phase = "closed";
    } else if (this.engine) {
      this.engine.detachPlayer(playerId);
    }
    this.lastActivity = Date.now();
  }

  setReady(playerId: string, ready: boolean) {
    const m = this.members.get(playerId);
    if (m) m.ready = ready;
    this.lastActivity = Date.now();
  }

  allReady(): boolean {
    return [...this.members.values()].every((m) => m.ready);
  }

  maybeStart(): boolean {
    if (this.phase !== "lobby") return false;
    const connected = [...this.members.values()].filter((m) => m.connected);
    if (connected.length < MIN_PLAYERS) return false;
    if (!connected.every((m) => m.ready)) return false;
    if (!this.countdownStart) this.countdownStart = Date.now() + 6000;
    return true;
  }

  start() {
    const seeds = [...this.members.values()].map((m) => ({ id: m.id, name: m.name, cosmetic: m.cosmetic }));
    if (seeds.length < 1) return;
    const isSolo = this.training || seeds.length === 1;
    this.engine = new Engine(seeds, this.durationSec, Math.floor(Math.random() * 1e9), {
      training: isSolo,
      preferredRole: seeds.length === 1 ? this.preferredRole : "random",
    });
    this.phase = "briefing";
    this.briefingUntil = Date.now() + (this.training ? 4500 : 6500);
    this.countdownStart = 0;
    this.lastActivity = Date.now();
    if (this.onPersist) this.onPersist(this);
  }

  restart() {
    this.engine = null;
    this.phase = "lobby";
    this.countdownStart = 0;
    for (const m of this.members.values()) {
      m.ready = false;
      m.connected = true;
    }
    this.matchDbId = null;
    this.lastActivity = Date.now();
  }

  tick() {
    const now = Date.now();
    // drop silent members in lobby
    if (this.phase === "lobby") {
      for (const m of [...this.members.values()]) {
        // An open stream counts as presence; only drop members who have truly gone quiet.
        if (now - m.lastSeen > 25000 && !this.subs.has(m.id)) {
          this.leave(m.id);
          const sub = this.subs.get(m.id);
          if (sub) {
            sub.send(JSON.stringify({ type: "kicked", reason: "inactive" }));
            this.subs.delete(m.id);
          }
        }
      }
      if (this.countdownStart && this.allReady() && this.members.size >= MIN_PLAYERS) {
        if (now >= this.countdownStart) this.start();
      } else if (this.countdownStart && !this.allReady()) {
        this.countdownStart = 0;
      }
      if (this.members.size === 0 && now - this.lastActivity > 60000) this.phase = "closed";
      return;
    }

    if (this.phase === "briefing") {
      if (now >= this.briefingUntil) {
        this.phase = "playing";
        if (this.engine) {
          this.engine.startedAt = now;
          this.engine.pushFeed("The night begins. Nobody here is entirely honest.", "event");
        }
        this.broadcastEvent("phase", "playing");
      }
    }

    if (this.phase === "playing" && this.engine) {
      this.engine.step();
      if (this.engine.phase === "results") {
        this.phase = "results";
        this.broadcastEvent("phase", "results");
        if (this.onMatchEnd) this.onMatchEnd(this);
      }
    }

    if (this.phase === "results" && this.engine) {
      if (now - (this.engine.endedAt ?? now) > RESULTS_LINGER_MS) this.phase = "closed";
    }
  }

  broadcast() {
    const now = Date.now();
    if (now - this.lastBroadcast < BROADCAST_MS) return;
    this.lastBroadcast = now;
    if (this.subs.size === 0) return;
    for (const [pid, sub] of this.subs) {
      if (!sub.alive) {
        this.subs.delete(pid);
        continue;
      }
      try {
        sub.send(JSON.stringify({ type: "state", data: this.frameFor(pid, sub) }));
      } catch {
        sub.alive = false;
      }
    }
  }

  /**
   * Stream frame for one subscriber: the full snapshot minus any slow section that is
   * byte-identical to what this subscriber already holds. Cuts a typical in-match frame
   * from roughly 11 KB to 2-3 KB. The stream is ordered and reliable, so omission is safe.
   */
  private frameFor(pid: string, sub: Sub): Record<string, unknown> {
    const snap = this.snapshotFor(pid);
    const frame: Record<string, unknown> = { ...snap };
    for (const key of SLOW_SECTIONS) {
      const json = JSON.stringify(snap[key]);
      if (sub.sent.get(key) === json) delete frame[key];
      else sub.sent.set(key, json);
    }
    if (!snap.you) {
      sub.sent.delete("you.static");
    } else if (sub.sent.get("you.static") === snap.you.role) {
      // Ability names and descriptions never change during a match.
      const you: Record<string, unknown> = { ...snap.you };
      delete you.abilities;
      delete you.roleBlurb;
      frame.you = you;
    } else {
      sub.sent.set("you.static", snap.you.role);
    }
    return frame;
  }

  /** Make the next stream frame for this player complete (used after a full POST response). */
  resetStream(pid: string) {
    this.subs.get(pid)?.sent.clear();
  }

  broadcastEvent(type: string, data: unknown) {
    for (const sub of this.subs.values()) {
      try {
        sub.send(JSON.stringify({ type, data }));
      } catch {
        sub.alive = false;
      }
    }
  }

  lobbySnapshot(): Snapshot {
    const lobby: LobbyPlayerView[] = this.order.map((id) => {
      const m = this.members.get(id)!;
      return {
        id: m.id,
        name: m.name,
        ready: m.ready,
        isHost: m.id === this.hostId,
        cosmetic: m.cosmetic,
        connected: m.connected,
      };
    });
    return {
      t: Date.now(),
      tick: 0,
      seq: 0,
      phase: "lobby",
      code: this.code,
      hostId: this.hostId,
      isPublic: this.isPublic,
      training: this.training,
      timeLeftMs: this.countdownStart ? Math.max(0, this.countdownStart - Date.now()) : 0,
      phaseEndsMs: 0,
      you: null,
      players: [],
      npcs: [],
      lights: [],
      doors: [],
      items: [],
      interactables: [],
      ripples: [],
      smokes: [],
      event: null,
      feed: [],
      chat: [],
      lobby: lobby as LobbyPlayerView[],
      alerts: { level: 0, suspicionLabel: "Calm" },
      results: null,
      settings: {
        minPlayers: MIN_PLAYERS,
        maxPlayers: MAX_PLAYERS,
        durationSec: this.durationSec,
        preferredRole: this.preferredRole,
      },
      mapSeed: 0,
    };
  }

  /** Complete snapshot for one player, stamped with the room's next sequence number. */
  snapshotFor(pid: string): Snapshot {
    const snap = this.buildSnapshot(pid);
    snap.seq = ++this.seq;
    return snap;
  }

  private buildSnapshot(pid: string): Snapshot {
    if (this.phase === "lobby") return this.lobbySnapshot();
    if (!this.engine) return this.lobbySnapshot();
    const snap = this.engine.snapshotFor(pid);
    snap.code = this.code;
    snap.hostId = this.hostId;
    snap.isPublic = this.isPublic;
    snap.training = this.training || this.engine.training;
    snap.phase = this.phase === "closed" ? "results" : this.phase;
    snap.settings.preferredRole = this.preferredRole;
    if (this.phase === "briefing") snap.phaseEndsMs = Math.max(0, this.briefingUntil - Date.now());
    if (this.phase === "playing") {
      const elapsed = Date.now() - this.engine.startedAt;
      snap.timeLeftMs = Math.max(0, this.engine.durationSec * 1000 - elapsed);
    }
    snap.lobby = this.order
      .filter((id) => this.members.has(id))
      .map((id): LobbyPlayerView => {
        const m = this.members.get(id)!;
        return {
          id: m.id,
          name: m.name,
          ready: m.ready,
          isHost: m.id === this.hostId,
          cosmetic: m.cosmetic,
          connected: m.connected,
        };
      });
    return snap;
  }

  get isEmpty() {
    return this.subs.size === 0 && Date.now() - this.lastActivity > 45000;
  }
}

// ---------------------------------------------------------------------------
// Global registry + loop
// ---------------------------------------------------------------------------

interface Registry {
  rooms: Map<string, Room>;
  byCode: Map<string, Room>;
  loop: ReturnType<typeof setInterval> | null;
}

const g = globalThis as typeof globalThis & { __shadowsRegistry?: Registry };

function registry(): Registry {
  if (!g.__shadowsRegistry) {
    g.__shadowsRegistry = {
      rooms: new Map(),
      byCode: new Map(),
      loop: null,
    };
    ensureLoop();
  }
  return g.__shadowsRegistry;
}

function ensureLoop() {
  const r = registryInternal();
  if (r.loop) return;
  r.loop = setInterval(() => {
    try {
      for (const room of [...r.rooms.values()]) {
        room.tick();
        room.broadcast();
        if (room.phase === "closed" || (room.isEmpty && room.phase === "lobby")) {
          r.rooms.delete(room.id);
          if (r.byCode.get(room.code) === room) r.byCode.delete(room.code);
        }
      }
    } catch (err) {
      console.error("[shadows] loop error", err);
    }
  }, TICK_MS);
  if (typeof (r.loop as unknown as { unref?: () => void }).unref === "function") {
    (r.loop as unknown as { unref: () => void }).unref();
  }
}

function registryInternal(): Registry {
  return g.__shadowsRegistry ?? { rooms: new Map(), byCode: new Map(), loop: null };
}

export function createRoom(
  host: { id: string; token: string; name: string; cosmetic: Cosmetic },
  isPublic: boolean,
  durationSec: number,
  training = false,
): Room {
  const r = registry();
  const room = new Room(host, isPublic, durationSec, training);
  room.onPersist = (rm) => {
    void import("./persist").then((m) => m.persistRoom(rm)).catch(() => undefined);
  };
  room.onMatchEnd = (rm) => {
    void import("./persist")
      .then((m) => {
        void m.persistMatch(rm);
        void m.persistRoom(rm);
      })
      .catch(() => undefined);
  };
  r.rooms.set(room.id, room);
  // ensure unique code
  let code = room.code;
  let guard = 0;
  while (r.byCode.has(code) && guard++ < 50) code = makeCode();
  room.code = code;
  r.byCode.set(code, room);
  ensureLoop();
  return room;
}

export function findRoomByCode(code: string): Room | null {
  const r = registry();
  return r.byCode.get(code.toUpperCase().trim()) ?? null;
}

export function findRoomById(id: string): Room | null {
  const r = registry();
  return r.rooms.get(id) ?? null;
}

export function listPublicRooms(): { code: string; id: string; players: number; phase: string; durationSec: number }[] {
  const r = registry();
  const out: { code: string; id: string; players: number; phase: string; durationSec: number }[] = [];
  for (const room of r.rooms.values()) {
    if (!room.isPublic) continue;
    out.push({
      code: room.code,
      id: room.id,
      players: room.members.size,
      phase: room.phase,
      durationSec: room.durationSec,
    });
  }
  return out.sort((a, b) => b.players - a.players).slice(0, 24);
}

export function findOpenPublicRoom(): Room | null {
  const r = registry();
  let best: Room | null = null;
  for (const room of r.rooms.values()) {
    if (!room.isPublic) continue;
    if (room.phase !== "lobby") continue;
    if (room.members.size >= MAX_PLAYERS) continue;
    if (!best || room.members.size > best.members.size) best = room;
  }
  return best;
}

export function subscribe(room: Room, playerId: string, send: (payload: string) => void): Sub {
  registry();
  const sub: Sub = { id: playerId, send, alive: true, sent: new Map() };
  room.subs.set(playerId, sub);
  return sub;
}

export function unsubscribe(room: Room, playerId: string) {
  room.subs.delete(playerId);
}

export function activeRoomCount() {
  const r = registry();
  return r.rooms.size;
}
