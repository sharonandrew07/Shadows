import {
  TILE,
  MAP_W,
  MAP_H,
  TILE_WALL,
  TILE_VOID,
  ROOM_INDEX,
  DOORS,
  LIGHTS,
  HIDES,
  INTERACTABLES,
  VENT_LINKS,
  GATES,
  PATROLS,
  CIVILIAN_SPOTS,
  SPAWN_POINTS,
  FURN_TILES,
  collidesWorld,
  roomAtWorld,
  tileAt,
} from "@/game/map";
import { ROLES, OBJECTIVES, objectivesForRole, cosmeticFromSeed, NPC_NAMES } from "@/game/roles";
import type {
  Cosmetic,
  FeedItem,
  InteractableView,
  LightView,
  NpcView,
  ObjectiveView,
  Phase,
  PublicPlayerView,
  ResultsPlayer,
  ResultsView,
  RippleView,
  RoleId,
  SmokeView,
  Snapshot,
  TeamId,
  DoorView,
  CooldownView,
} from "@/game/types";
import { clamp, dist, mulberry32, pick, uid } from "./rng";

export const TICK_MS = 50; // 20 Hz simulation
export const BROADCAST_MS = 90; // every second tick: 10 stream frames per second
export const RESULTS_LINGER_MS = 90000;

const BASE_AMBIENT = 0.08;
const CAPTURE_RADIUS = 32;

function angleDiff(a: number, b: number): number {
  const wrapped = ((((a - b) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return Math.abs(wrapped);
}

interface PEnt {
  id: string;
  name: string;
  cosmetic: Cosmetic;
  role: RoleId;
  team: TeamId;
  coverRole: RoleId | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  moveState: number;
  input: { mx: number; my: number; sprint: boolean; facing: number };
  stamina: number;
  lit: number;
  noise: number;
  suspicion: number;
  hidden: boolean;
  hideId: string | null;
  flashlight: boolean;
  carrying: string | null;
  captured: boolean;
  detainUntil: number;
  escaped: boolean;
  marked: boolean;
  markedUntil: number;
  everMarked: boolean;
  cooldowns: Record<string, number>;
  stealthUntil: number;
  speedUntil: number;
  phaseUntil: number;
  mimicUntil: number;
  mimicCosmetic: Cosmetic | null;
  detainCooldownUntil: number;
  objectiveId: string;
  objectiveCount: number;
  lightsSnuffed: number;
  objectsHaunted: number;
  objectiveTarget: string | null;
  objectiveDone: boolean;
  followMap: Record<string, number>;
  capturedBy: string | null;
  stats: { captures: number; disables: number; noises: number; distance: number };
  lastRoom: string;
  detached: boolean;
  won: boolean;
}

interface NpcEnt {
  id: string;
  name: string;
  kind: 0 | 1; // 0 civilian 1 guard
  x: number;
  y: number;
  facing: number;
  moveState: number;
  speed: number;
  skin: number;
  path: number[]; // flat tile list [x,y,x,y...]
  pathIdx: number;
  state: "walk" | "idle" | "investigate" | "chase";
  idleUntil: number;
  patrol: number;
  patrolIdx: number;
  alert: number;
  targetPlayer: string | null;
  panic: number;
  dead: boolean;
  lit: number;
  lastNoiseAt: number;
}

interface DoorEnt {
  id: string;
  tx: number;
  ty: number;
  axis: "h" | "v";
  label: string;
  open: boolean;
  locked: boolean;
  restricted: boolean;
  secret: boolean;
  hackedUntil: number;
}

interface LightEnt {
  id: string;
  x: number;
  y: number;
  r: number;
  hue: number;
  on: boolean;
  base: boolean;
  flickerPhase: number;
  flickerSpeed: number;
  snuffedUntil: number;
  brokenBy: string | null;
  room: string;
}

interface ItemEnt {
  id: string;
  kind: string;
  x: number;
  y: number;
  label: string;
  taken: boolean;
  destroyed: boolean;
}

interface IntEnt {
  id: string;
  kind: string;
  x: number;
  y: number;
  label: string;
  state: number;
  possessedBy: string | null;
  possessedUntil: number;
  disturbedAt: number;
  loggedBy: Set<string>;
  disabled: boolean;
}

interface NoiseEvent {
  x: number;
  y: number;
  r: number;
  t: number;
  kind: string;
}

interface SmokeEnt {
  x: number;
  y: number;
  until: number;
}

interface WorldEventState {
  id: string;
  name: string;
  until: number;
  blurb: string;
}

export interface EnginePlayerSeed {
  id: string;
  name: string;
  cosmetic: Cosmetic;
}

const ITEM_SPOTS: Record<string, [number, number][]> = {
  keycard: [
    [48, 10],
    [57, 10],
    [50, 12],
    [34, 10],
  ],
  lockpick: [
    [36, 17],
    [31, 19],
    [39, 17],
    [29, 19],
  ],
  evidence: [
    [49, 18],
    [56, 20],
    [47, 21],
  ],
  jewel: [
    [17, 8],
    [14, 12],
    [16, 9],
    [8, 12],
  ],
};

export class Engine {
  tick = 0;
  startedAt = Date.now();
  now = Date.now();
  phase: Phase = "playing";
  durationSec: number;
  mapSeed: number;
  players = new Map<string, PEnt>();
  order: string[] = [];
  npcs: NpcEnt[] = [];
  doors = new Map<string, DoorEnt>();
  doorByTile = new Map<number, DoorEnt>();
  lights = new Map<string, LightEnt>();
  items = new Map<string, ItemEnt>();
  inters = new Map<string, IntEnt>();
  hides = new Map<string, { id: string; x: number; y: number; r: number; kind: string }>();
  noises: NoiseEvent[] = [];
  smokes: SmokeEnt[] = [];
  feed: FeedItem[] = [];
  chatLog: { id: number; from: string; name: string; text: string; t: number; channel: "all" | "team" | "system" }[] = [];
  event: WorldEventState | null = null;
  nextEventAt = 0;
  lightsOnSec = 0;
  relicEscaped = false;
  relicTaken = false;
  relicCarrier: string | null = null;
  alarmsTriggered = 0;
  lastChatId = 0;
  lastFeedId = 0;
  outcome = "";
  outcomeBlurb = "";
  winnerTeams: string[] = [];
  highlights: string[] = [];
  endedAt: number | null = null;
  private lightCalcTick = -1;
  private lastChatAt: Map<string, number> = new Map();
  private ventCooldown = new Map<string, number>();
  private cameraCooldown = new Map<string, number>();
  training = false;

  constructor(
    seeds: EnginePlayerSeed[],
    durationSec: number,
    seed: number,
    opts?: { training?: boolean; preferredRole?: RoleId | "random" },
  ) {
    this.durationSec = durationSec;
    this.mapSeed = seed;
    this.training = !!opts?.training;
    const rng = mulberry32(seed);
    this.buildWorld(rng);
    this.assignRoles(seeds, rng, opts?.preferredRole);
    this.spawnNpcs(rng);
    this.recomputeLighting();
  }

  // -----------------------------------------------------------------------
  // world construction
  // -----------------------------------------------------------------------
  private buildWorld(rng: () => number) {
    for (const d of DOORS) {
      const e: DoorEnt = {
        id: d.id,
        tx: d.tx,
        ty: d.ty,
        axis: d.axis,
        label: d.label,
        open: false,
        locked: !!d.locked,
        restricted: !!d.restricted,
        secret: !!d.secret,
        hackedUntil: 0,
      };
      this.doors.set(e.id, e);
      this.doorByTile.set(d.ty * MAP_W + d.tx, e);
    }
    for (const l of LIGHTS) {
      const keepOn = l.room === "hall" || l.room === "grounds" || l.id === "l_v1" || l.id === "l_bal1";
      const on = keepOn ? true : rng() > 0.22;
      const e: LightEnt = {
        id: l.id,
        x: (l.tx + 0.5) * TILE,
        y: (l.ty + 0.5) * TILE,
        r: l.radius,
        hue: l.hue,
        on,
        base: on,
        flickerPhase: rng() * Math.PI * 2,
        flickerSpeed: 0.4 + rng() * 1.6,
        snuffedUntil: 0,
        brokenBy: null,
        room: l.room,
      };
      this.lights.set(e.id, e);
    }
    for (const h of HIDES) {
      this.hides.set(h.id, {
        id: h.id,
        x: (h.tx + 0.5) * TILE,
        y: (h.ty + 0.5) * TILE,
        r: 26,
        kind: h.kind,
      });
    }
    const ITEM_KINDS = new Set(["keycard", "lockpick", "evidence", "jewel"]);
    for (const it of INTERACTABLES) {
      if (ITEM_KINDS.has(it.kind)) continue;
      const e: IntEnt = {
        id: it.id,
        kind: it.kind,
        x: (it.tx + 0.5) * TILE,
        y: (it.ty + 0.5) * TILE,
        label: it.label,
        state: 0,
        possessedBy: null,
        possessedUntil: 0,
        disturbedAt: 0,
        loggedBy: new Set(),
        disabled: false,
      };
      this.inters.set(e.id, e);
    }
    // randomised item placement
    const kinds = ["keycard", "lockpick", "evidence", "jewel"];
    for (const k of kinds) {
      const spots = ITEM_SPOTS[k];
      const spot = spots[Math.floor(rng() * spots.length)];
      const base = INTERACTABLES.find((i) => i.kind === k);
      this.items.set(`item_${k}`, {
        id: `item_${k}`,
        kind: k,
        x: (spot[0] + 0.5) * TILE,
        y: (spot[1] + 0.5) * TILE,
        label: base?.label ?? k,
        taken: false,
        destroyed: false,
      });
    }
    this.nextEventAt = Date.now() + 25000 + rng() * 25000;
  }

  private assignRoles(seeds: EnginePlayerSeed[], rng: () => number, preferredRole?: RoleId | "random") {
    const n = seeds.length;
    const plan: RoleId[] = [];
    if (n === 1) {
      if (preferredRole && preferredRole !== "random" && ROLES[preferredRole]) {
        plan.push(preferredRole);
      } else {
        plan.push("infiltrator");
      }
    } else {
      const infil = Math.max(1, Math.round(n * 0.4));
      const hunters = Math.max(1, Math.round(n * 0.3));
      for (let i = 0; i < infil; i++) plan.push("infiltrator");
      for (let i = 0; i < hunters; i++) plan.push("hunter");
      if (n >= 4) plan.push("shadow");
      if (n >= 5) plan.push("impostor");
      if (n >= 6) plan.push("independent");
      while (plan.length < n) plan.push(rng() > 0.5 ? "independent" : "infiltrator");
      for (let i = plan.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [plan[i], plan[j]] = [plan[j], plan[i]];
      }
    }

    const shuffledSeeds = [...seeds];
    const spawns = [...SPAWN_POINTS];
    for (let i = spawns.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [spawns[i], spawns[j]] = [spawns[j], spawns[i]];
    }

    shuffledSeeds.forEach((s, idx) => {
      const role = plan[idx % plan.length];
      const rd = ROLES[role];
      const sp = n === 1 ? SPAWN_POINTS[0] : spawns[idx % spawns.length];
      let pool = objectivesForRole(role);
      // Avoid impossible multi-player-only objectives in solo training
      if (n === 1) {
        const soloSafe = pool.filter(
          (o) => !["earn-trust", "escort-escape", "frame-someone", "detain-intruders"].includes(o.id),
        );
        if (soloSafe.length) pool = soloSafe;
      }
      const chosen =
        n === 1 && role === "infiltrator"
          ? pool.find((o) => o.id === "steal-relic") ?? pool[0]
          : pool[Math.floor(rng() * pool.length)];
      const sx = (sp[0] + 0.5) * TILE;
      const sy = (sp[1] + 0.5) * TILE;
      const p: PEnt = {
        id: s.id,
        name: s.name,
        cosmetic: s.cosmetic,
        role,
        team: rd.team,
        coverRole: role === "impostor" ? (rng() > 0.5 ? "hunter" : "infiltrator") : null,
        x: sx,
        y: sy,
        vx: 0,
        vy: 0,
        facing: -Math.PI / 2,
        moveState: 0,
        input: { mx: 0, my: 0, sprint: false, facing: -Math.PI / 2 },
        stamina: 100,
        lit: 0.5,
        noise: 0,
        suspicion: 0,
        hidden: false,
        hideId: null,
        flashlight: role === "hunter",
        carrying: null,
        captured: false,
        detainUntil: 0,
        escaped: false,
        marked: false,
        markedUntil: 0,
        everMarked: false,
        cooldowns: {},
        stealthUntil: 0,
        speedUntil: 0,
        phaseUntil: 0,
        mimicUntil: 0,
        mimicCosmetic: null,
        detainCooldownUntil: 0,
        objectiveId: chosen.id,
        objectiveCount: 0,
        lightsSnuffed: 0,
        objectsHaunted: 0,
        objectiveTarget: null,
        objectiveDone: false,
        followMap: {},
        capturedBy: null,
        stats: { captures: 0, disables: 0, noises: 0, distance: 0 },
        lastRoom: roomAtWorld(sx, sy),
        detached: false,
        won: false,
      };
      this.players.set(p.id, p);
      this.order.push(p.id);
      this.assignObjectiveTarget(p, rng);
    });
  }

  private assignObjectiveTarget(p: PEnt, rng: () => number) {
    switch (p.objectiveId) {
      case "detain-intruders":
      case "haunt-objects":
        break;
      case "protect-guest": {
        const civs = this.npcs.filter((n) => n.kind === 0);
        const target = civs.length ? civs[Math.floor(rng() * civs.length)] : null;
        p.objectiveTarget = target ? target.id : null;
        break;
      }
      case "escort-escape": {
        const others = this.order.filter((id) => id !== p.id);
        p.objectiveTarget = others.length ? others[Math.floor(rng() * others.length)] : null;
        break;
      }
      default:
        break;
    }
  }

  private freeSpots: number[][] = [];

  private pickSpot(): [number, number] {
    const list = this.freeSpots.length ? this.freeSpots : CIVILIAN_SPOTS;
    const sp = list[Math.floor(Math.random() * list.length)];
    return [sp[0], sp[1]];
  }

  private spawnNpcs(rng: () => number) {
    this.freeSpots = CIVILIAN_SPOTS.filter(
      (sp) => !FURN_TILES.has(sp[1] * MAP_W + sp[0]) && tileAt(sp[0], sp[1]) !== TILE_WALL,
    );
    let guardIdx = 0;
    const guardCount = 4;
    for (let i = 0; i < 16; i++) {
      const isGuard = guardIdx < guardCount && i % 4 === 0;
      if (isGuard) guardIdx++;
      const spot = this.pickSpot();
      const npc: NpcEnt = {
        id: uid("npc"),
        name: isGuard ? PATROLS[guardIdx - 1].name : NPC_NAMES[Math.floor(rng() * NPC_NAMES.length)],
        kind: isGuard ? 1 : 0,
        x: (spot[0] + 0.5) * TILE,
        y: (spot[1] + 0.5) * TILE,
        facing: 0,
        moveState: 0,
        speed: isGuard ? 62 : 46,
        skin: Math.floor(rng() * 6),
        path: [],
        pathIdx: 0,
        state: "idle",
        idleUntil: Date.now() + rng() * 5000,
        patrol: isGuard ? (guardIdx - 1) % PATROLS.length : -1,
        patrolIdx: 0,
        alert: 0,
        targetPlayer: null,
        panic: 0,
        dead: false,
        lit: 0,
        lastNoiseAt: 0,
      };
      if (isGuard && npc.patrol >= 0) {
        const loop = PATROLS[npc.patrol].loop;
        const idx = Math.floor(rng() * loop.length);
        npc.patrolIdx = idx;
        npc.x = (loop[idx][0] + 0.5) * TILE;
        npc.y = (loop[idx][1] + 0.5) * TILE;
      }
      this.npcs.push(npc);
    }
    // re-target protect objectives now that npcs exist
    const rng2 = mulberry32(this.mapSeed ^ 0x9e37);
    for (const p of this.players.values()) this.assignObjectiveTarget(p, rng2);
  }

  // -----------------------------------------------------------------------
  // geometry helpers
  // -----------------------------------------------------------------------
  private solidAt(x: number, y: number): boolean {
    return collidesWorld(x, y, (tx, ty) => {
      const d = this.doorByTile.get(ty * MAP_W + tx);
      return !!d && !d.open;
    });
  }

  private losBlocked(x0: number, y0: number, x1: number, y1: number): boolean {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const d = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(d / 14));
    for (let i = 1; i < steps; i++) {
      const x = x0 + (dx * i) / steps;
      const y = y0 + (dy * i) / steps;
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(y / TILE);
      const t = tileAt(tx, ty);
      if (t === TILE_WALL || t === TILE_VOID) return true;
      const dd = this.doorByTile.get(ty * MAP_W + tx);
      if (dd && !dd.open) return true;
      // smoke blocks sight
      for (const s of this.smokes) {
        if (dist(x, y, s.x, s.y) < 85) return true;
      }
    }
    return false;
  }

  lightAt(x: number, y: number, extraFlash: { x: number; y: number; dir: number }[] = []): number {
    let v = this.event?.id === "blackout" ? 0.012 : BASE_AMBIENT;
    for (const l of this.lights.values()) {
      if (!l.on || l.snuffedUntil > this.now) continue;
      const d = dist(x, y, l.x, l.y);
      if (d > l.r) continue;
      if (this.losBlocked(l.x, l.y, x, y)) continue;
      const flick = 0.75 + 0.25 * Math.sin(this.now * 0.001 * l.flickerSpeed + l.flickerPhase);
      v += Math.pow(1 - d / l.r, 1.55) * flick;
      if (v > 1) break;
    }
    for (const f of extraFlash) {
      const d = dist(x, y, f.x, f.y);
      if (d > 340 || d < 2) continue;
      const ang = Math.atan2(y - f.y, x - f.x);
      const diff = angleDiff(ang, f.dir);
      if (diff > 0.55) continue;
      if (this.losBlocked(f.x, f.y, x, y)) continue;
      const cone = 1 - diff / 0.55;
      v += Math.pow(1 - d / 340, 1.35) * cone * 0.95;
    }
    return Math.min(1.4, v);
  }

  private recomputeLighting() {
    if (this.lightCalcTick === this.tick) return;
    this.lightCalcTick = this.tick;
    const flashes: { x: number; y: number; dir: number }[] = [];
    for (const p of this.players.values()) {
      if (p.flashlight && !p.escaped && !p.detached) flashes.push({ x: p.x, y: p.y, dir: p.facing });
    }
    for (const p of this.players.values()) {
      if (p.escaped || p.detached) continue;
      p.lit = this.lightAt(p.x, p.y, flashes);
    }
    for (const n of this.npcs) {
      n.lit = this.lightAt(n.x, n.y, flashes);
    }
  }

  // -----------------------------------------------------------------------
  // tick
  // -----------------------------------------------------------------------
  step() {
    this.now = Date.now();
    if (this.phase !== "playing") return;
    this.tick++;
    this.recomputeLighting();
    this.movePlayers();
    this.updateHidden();
    this.updateDoors();
    this.updateNpcs();
    this.updateCameras();
    this.updateObjectiveTracking();
    this.updateEvents();
    this.cull();
    this.checkEnd();
  }

  private movePlayers() {
    for (const p of this.players.values()) {
      if (p.escaped || p.detached) {
        p.moveState = 0;
        continue;
      }
      if (p.captured) {
        p.moveState = 0;
        if (this.now > p.detainUntil) {
          p.captured = false;
          p.x = (31 + 0.5) * TILE;
          p.y = (37 + 0.5) * TILE;
          p.suspicion = 0.2;
          this.pushFeed(`${p.name} was released into the Entrance Hall.`, "info");
        }
        continue;
      }
      const rd = ROLES[p.role];
      const speedBoost = p.speedUntil > this.now ? 1.45 : 1;
      let speed = p.input.sprint && p.stamina > 1 ? rd.sprintSpeed : rd.walkSpeed;
      if (p.carrying) speed *= 0.88;
      if (p.stealthUntil > this.now) speed *= 0.8;
      speed *= speedBoost;
      const mag = Math.hypot(p.input.mx, p.input.my);
      let nx = p.x;
      let ny = p.y;
      if (mag > 0.05) {
        const ux = p.input.mx / mag;
        const uy = p.input.my / mag;
        const step = (speed * TICK_MS) / 1000;
        nx = p.x + ux * step;
        ny = p.y + uy * step;
        if (!this.solidAt(nx, p.y)) p.x = nx;
        if (!this.solidAt(p.x, ny)) p.y = ny;
        p.stats.distance += step;
        p.moveState = p.input.sprint && p.stamina > 1 ? 2 : 1;
      } else {
        p.moveState = 0;
      }
      if (p.input.sprint && mag > 0.05) {
        p.stamina = Math.max(0, p.stamina - 0.06 * TICK_MS);
      } else {
        p.stamina = Math.min(100, p.stamina + 0.035 * TICK_MS);
      }
      p.facing = p.input.facing;
      // expire temporary mark & slowly decay suspicion while hidden / in dark
      if (p.marked && p.markedUntil > 0 && this.now > p.markedUntil) p.marked = false;
      if (p.hidden || p.lit < 0.16) {
        p.suspicion = Math.max(0, p.suspicion - (p.hidden ? 0.025 : 0.008) * (TICK_MS / 1000));
      }
      // noise
      let noise = 0;
      if (mag > 0.05) noise = p.input.sprint ? 1 : 0.32;
      if (p.stealthUntil > this.now || p.speedUntil > this.now) noise *= 0.15;
      noise *= rd.noiseMul;
      p.noise = noise;
      if (noise > 0.6 && this.tick % 8 === 0) {
        this.noises.push({ x: p.x, y: p.y, r: 260, t: this.now, kind: "running" });
        p.stats.noises++;
      }
      const room = roomAtWorld(p.x, p.y);
      if (room !== p.lastRoom) {
        p.lastRoom = room;
        const r = ROOM_INDEX[room];
        if (r?.restricted) this.addSuspicion(p, 0.12, "restricted");
      }
    }
  }

  private updateHidden() {
    for (const p of this.players.values()) {
      if (p.escaped || p.detached || p.captured) {
        p.hidden = false;
        continue;
      }
      if (p.hideId) {
        const h = this.hides.get(p.hideId);
        if (!h || dist(p.x, p.y, h.x, h.y) > h.r + 18) {
          p.hideId = null;
          p.hidden = false;
        } else {
          p.hidden = true;
        }
      } else {
        p.hidden = false;
      }
    }
  }

  private updateDoors() {
    for (const d of this.doors.values()) {
      if (d.hackedUntil && this.now > d.hackedUntil) {
        d.hackedUntil = 0;
        d.locked = d.restricted;
      }
    }
    for (const s of this.smokes) {
      if (this.now > s.until) this.smokes = this.smokes.filter((x) => x !== s);
    }
    for (const i of this.inters.values()) {
      if (i.possessedBy && this.now > i.possessedUntil) {
        i.possessedBy = null;
        i.disturbedAt = this.now;
      }
      if (i.kind === "radio" && i.state === 1 && this.tick % 40 === 0) {
        this.noises.push({ x: i.x, y: i.y, r: 200, t: this.now, kind: "radio" });
      }
    }
    // light snuff expiry
    for (const l of this.lights.values()) {
      if (l.snuffedUntil && this.now > l.snuffedUntil) {
        l.snuffedUntil = 0;
        l.on = l.base && this.event?.id !== "blackout";
      }
    }
  }

  // -----------------------------------------------------------------------
  // NPC AI
  // -----------------------------------------------------------------------
  private walkable(tx: number, ty: number, canOpenLocked: boolean): boolean {
    const t = tileAt(tx, ty);
    if (t === TILE_WALL || t === TILE_VOID) return false;
    if (FURN_TILES.has(ty * MAP_W + tx)) return false;
    const d = this.doorByTile.get(ty * MAP_W + tx);
    if (d && !d.open) {
      if (canOpenLocked || !d.locked) return true;
      return false;
    }
    return true;
  }

  private neighbors(tx: number, ty: number, canOpen: boolean): number[] {
    const out: number[] = [];
    const c = [
      [tx + 1, ty],
      [tx - 1, ty],
      [tx, ty + 1],
      [tx, ty - 1],
    ];
    for (const [x, y] of c) if (this.walkable(x, y, canOpen)) out.push(y * MAP_W + x);
    return out;
  }

  private findPath(sx: number, sy: number, gx: number, gy: number, canOpen: boolean): number[] {
    const start = sy * MAP_W + sx;
    const goal = gy * MAP_W + gx;
    if (start === goal) return [];
    const prev = new Int32Array(MAP_W * MAP_H).fill(-1);
    const seen = new Uint8Array(MAP_W * MAP_H);
    const q: number[] = [start];
    seen[start] = 1;
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      if (cur === goal) break;
      const cx = cur % MAP_W;
      const cy = (cur / MAP_W) | 0;
      for (const nb of this.neighbors(cx, cy, canOpen)) {
        if (seen[nb]) continue;
        seen[nb] = 1;
        prev[nb] = cur;
        q.push(nb);
      }
    }
    if (!seen[goal]) return [];
    const path: number[] = [];
    let cur = goal;
    while (cur !== start && cur !== -1) {
      path.push(cur);
      cur = prev[cur];
    }
    path.reverse();
    return path;
  }

  private updateNpcs() {
    const recent = this.noises.filter((n) => this.now - n.t < 2600);
    for (const n of this.npcs) {
      if (n.dead) continue;
      const ntx = Math.floor(n.x / TILE);
      const nty = Math.floor(n.y / TILE);
      // An NPC opens a door only when it is the next step of its route (or it is standing
      // in the doorway). A door a player closes therefore stays closed until somebody
      // actually needs to walk through it. Guards carry keys; guests do not.
      const canOpen = (d: DoorEnt) => !d.locked || n.kind === 1;
      const here = this.doorByTile.get(nty * MAP_W + ntx);
      if (here && !here.open && canOpen(here)) here.open = true;
      const nextCell = n.path[n.pathIdx];
      const nextDoor = nextCell === undefined ? undefined : this.doorByTile.get(nextCell);
      if (nextDoor && !nextDoor.open) {
        if (canOpen(nextDoor)) {
          nextDoor.open = true;
        } else {
          // Sealed since the route was planned (e.g. a lockdown): give up and re-plan.
          n.path = [];
          n.pathIdx = 0;
        }
      }

      if (n.kind === 1) {
        // guards detect
        let best: { p: PEnt; score: number } | null = null;
        for (const p of this.players.values()) {
          if (p.escaped || p.detached || p.captured || p.hidden) continue;
          if (p.role === "hunter") continue; // Hunters are Ashgrove Security; guards never arrest their own
          const d = dist(n.x, n.y, p.x, p.y);
          if (d > 300) continue;
          const lit = p.lit;
          const suspicious =
            p.suspicion +
            lit * 0.3 +
            (p.flashlight ? 0.3 : 0) +
            (roomAtWorld(p.x, p.y) === "vault" ? 0.35 : 0);
          if (suspicious < 0.55) continue;
          if (this.losBlocked(n.x, n.y, p.x, p.y)) continue;
          if (!best || suspicious > best.score) best = { p, score: suspicious };
        }
        if (best) {
          n.targetPlayer = best.p.id;
          n.alert = Math.min(1, n.alert + 0.04);
          n.state = "chase";
          this.addSuspicion(best.p, 0.02, "seen");
          const d = dist(n.x, n.y, best.p.x, best.p.y);
          if (d < CAPTURE_RADIUS) {
            if (best.p.suspicion > 0.6) {
              this.capture(best.p, n);
            }
          }
        } else if (n.targetPlayer) {
          const tp = this.players.get(n.targetPlayer);
          if (!tp || dist(n.x, n.y, tp.x, tp.y) > 420) {
            n.targetPlayer = null;
            n.state = "walk";
          } else {
            n.state = "chase";
          }
        } else if (recent.length) {
          const near = recent.find((r) => dist(n.x, n.y, r.x, r.y) < r.r);
          if (near && this.now - n.lastNoiseAt > 1500) {
            n.lastNoiseAt = this.now;
            n.state = "investigate";
            n.path = this.findPath(ntx, nty, Math.floor(near.x / TILE), Math.floor(near.y / TILE), true);
            n.pathIdx = 0;
            // walk over, look around for a moment, then resume the patrol
            n.idleUntil = this.now + 4000;
          }
        }
        if (n.state === "chase" && n.targetPlayer) {
          const tp = this.players.get(n.targetPlayer);
          if (tp) {
            const gtx = Math.floor(tp.x / TILE);
            const gty = Math.floor(tp.y / TILE);
            if (this.tick % 10 === 0 || n.path.length === 0) {
              n.path = this.findPath(ntx, nty, gtx, gty, true);
              n.pathIdx = 0;
            }
          }
        }
        if (n.state !== "chase" && n.pathIdx >= n.path.length && this.now > n.idleUntil) {
          if (n.patrol >= 0) {
            const loop = PATROLS[n.patrol].loop;
            n.patrolIdx = (n.patrolIdx + 1) % loop.length;
            const wp = loop[n.patrolIdx];
            n.path = this.findPath(ntx, nty, wp[0], wp[1], true);
            n.pathIdx = 0;
            n.idleUntil = this.now + 400;
          }
        }
        n.panic = Math.max(0, n.panic - 0.0006 * TICK_MS);
      } else {
        // civilians
        if (recent.length && this.now - n.lastNoiseAt > 4000) {
          const near = recent.find((r) => dist(n.x, n.y, r.x, r.y) < r.r * 0.8);
          if (near) {
            n.lastNoiseAt = this.now;
            n.panic = Math.min(1, n.panic + 0.3);
            n.path = this.findPath(ntx, nty, Math.floor(near.x / TILE), Math.floor(near.y / TILE), false);
            n.pathIdx = 0;
            n.state = "investigate";
          }
        }
        if (n.path.length === 0 || n.pathIdx >= n.path.length) {
          if (this.now > n.idleUntil) {
            const spot = this.pickSpot();
            n.path = this.findPath(ntx, nty, spot[0], spot[1], false);
            n.pathIdx = 0;
            n.idleUntil = this.now + 1500 + Math.random() * 5000;
            n.state = "walk";
          }
        }
        if (n.lit < 0.08) n.panic = Math.min(1, n.panic + 0.00025 * TICK_MS);
        else n.panic = Math.max(0, n.panic - 0.00035 * TICK_MS);
      }

      // follow path
      if (n.pathIdx < n.path.length) {
        const cell = n.path[n.pathIdx];
        const tx = (cell % MAP_W) + 0.5;
        const ty = ((cell / MAP_W) | 0) + 0.5;
        const gx = tx * TILE;
        const gy = ty * TILE;
        const dx = gx - n.x;
        const dy = gy - n.y;
        const d = Math.hypot(dx, dy);
        if (d < 6) {
          n.pathIdx++;
        } else {
          const spd = (n.speed * (n.state === "chase" ? 1.65 : n.state === "investigate" ? 1.25 : 1) * TICK_MS) / 1000;
          n.x += (dx / d) * spd;
          n.y += (dy / d) * spd;
          n.facing = Math.atan2(dy, dx);
          n.moveState = n.state === "chase" ? 2 : 1;
        }
      } else {
        n.moveState = 0;
        if (n.state !== "chase") n.state = "idle";
      }
    }
  }

  private capture(p: PEnt, by: { id: string; name: string }, byHunterPlayer?: PEnt) {
    if (p.captured) return;
    const capX = p.x;
    const capY = p.y;
    p.captured = true;
    p.hidden = false;
    p.hideId = null;
    p.detainUntil = this.now + 20000;
    // drop non-relic carried item at capture site so match stays solvable
    if (p.carrying && p.carrying !== "relic") {
      const it = this.items.get(`item_${p.carrying}`);
      if (it) {
        it.taken = false;
        it.x = capX;
        it.y = capY;
      }
    }
    p.carrying = null;
    p.x = (50 + 0.5) * TILE;
    p.y = (10 + 0.5) * TILE;
    p.lastRoom = "security";
    p.suspicion = 0.25;
    p.capturedBy = by.id;
    // free the relic back to the vault
    if (this.relicCarrier === p.id) {
      this.relicCarrier = null;
      this.relicTaken = false;
      const art = this.inters.get("i_artifact");
      if (art) art.state = 0;
      this.pushFeed(`The Relic was recovered from ${p.name}. It is back in the Vault.`, "danger");
    }
    this.pushFeed(`${p.name} was detained by ${by.name}.`, "danger");
    this.systemChat(`${p.name} was detained — their dossier reads: ${ROLES[p.role].name}.`);
    if (byHunterPlayer) {
      byHunterPlayer.objectiveCount++;
      byHunterPlayer.stats.captures++;
    } else {
      for (const h of this.players.values()) {
        if (h.id === p.id || h.escaped || h.detached) continue;
        if (h.role !== "hunter") continue;
        if (dist(h.x, h.y, capX, capY) > 420) continue;
        h.objectiveCount++;
        h.stats.captures++;
        this.pushFeed(`${h.name} gets credit for the arrest.`, "good");
      }
    }
  }

  private updateCameras() {
    for (const i of this.inters.values()) {
      if (i.kind !== "camera" || i.disabled) continue;
      for (const p of this.players.values()) {
        if (p.escaped || p.detached || p.captured) continue;
        const d = dist(p.x, p.y, i.x, i.y);
        if (d > 150) continue;
        if (p.lit < 0.3) continue;
        if (this.losBlocked(i.x, i.y, p.x, p.y)) continue;
        const room = roomAtWorld(p.x, p.y);
        const restricted = ROOM_INDEX[room]?.restricted;
        if (!restricted && p.moveState < 2 && p.suspicion < 0.5) continue;
        const nextAllowed = this.cameraCooldown.get(i.id) ?? 0;
        if (this.now < nextAllowed) continue;
        this.cameraCooldown.set(i.id, this.now + 12000);
        // tripped!
        this.alarmsTriggered++;
        this.pushFeed(`A camera caught movement near ${i.label}.`, "danger");
        this.noises.push({ x: i.x, y: i.y, r: 700, t: this.now, kind: "alarm" });
        this.addSuspicion(p, 0.35, "camera");
        // impostors nearby get "frame" credit
        for (const o of this.players.values()) {
          if (o.id === p.id) continue;
          if (o.objectiveId === "frame-someone" && dist(o.x, o.y, p.x, p.y) < 320) {
            o.objectiveCount++;
          }
        }
        break;
      }
    }
  }

  private addSuspicion(p: PEnt, amount: number, _why: string) {
    p.suspicion = clamp(p.suspicion + amount, 0, 1.5);
    if (p.suspicion > 0.5) {
      for (const n of this.npcs) if (n.kind === 1) n.alert = Math.min(1, n.alert + 0.01);
    }
  }

  private updateObjectiveTracking() {
    const lightsOn = [...this.lights.values()].filter((l) => l.on && l.snuffedUntil < this.now).length;
    const totalLights = this.lights.size;
    if (lightsOn / totalLights > 0.55 && this.event?.id !== "blackout") {
      this.lightsOnSec += TICK_MS / 1000;
    }
    for (const p of this.players.values()) {
      if (p.objectiveDone) continue;
      switch (p.objectiveId) {
        case "hold-the-lights":
          p.objectiveCount = Math.floor(this.lightsOnSec);
          if (this.lightsOnSec >= 150) this.completeObjective(p);
          break;
        case "steal-relic":
          if (p.carrying === "relic") {
            p.objectiveCount = 1;
            this.completeObjective(p);
          }
          break;
        case "escape-grounds":
          if (p.escaped) {
            p.objectiveCount = 1;
            this.completeObjective(p);
          }
          break;
        case "escape-unidentified":
          if (p.escaped && !p.everMarked) {
            p.objectiveCount = 1;
            this.completeObjective(p);
          }
          break;
        case "steal-locket":
          if (p.carrying === "jewel") {
            p.objectiveCount = 1;
            this.completeObjective(p);
          }
          break;
        case "burn-the-notes":
          if (this.items.get("item_evidence")?.destroyed) {
            p.objectiveCount = 1;
            this.completeObjective(p);
          }
          break;
        case "earn-trust": {
          let count = 0;
          for (const o of this.players.values()) {
            if (o.id === p.id) continue;
            if (o.detached || o.escaped) continue;
            if (dist(p.x, p.y, o.x, o.y) < 160) {
              p.followMap[o.id] = (p.followMap[o.id] ?? 0) + TICK_MS / 1000;
            }
            if ((p.followMap[o.id] ?? 0) >= 15) count++;
          }
          p.objectiveCount = count;
          if (count >= 2) this.completeObjective(p);
          break;
        }
        case "escort-escape": {
          const t = p.objectiveTarget ? this.players.get(p.objectiveTarget) : null;
          if (t?.escaped) {
            p.objectiveCount = 1;
            this.completeObjective(p);
          }
          break;
        }
        case "survive-unseen":
          if (p.everMarked) p.objectiveDone = false;
          p.objectiveCount = 0;
          break;
        default:
          break;
      }
      if (p.objectiveId === "detain-intruders" && p.objectiveCount >= 2) this.completeObjective(p);
      if (p.objectiveId === "smother-lights" && p.objectiveCount >= 6) this.completeObjective(p);
      if (p.objectiveId === "haunt-objects" && p.objectiveCount >= 4) this.completeObjective(p);
      if (p.objectiveId === "disable-security" && p.objectiveCount >= 3) this.completeObjective(p);
      if (p.objectiveId === "log-the-entity" && p.objectiveCount >= 3) this.completeObjective(p);
      if (p.objectiveId === "frame-someone" && p.objectiveCount >= 1) this.completeObjective(p);
      if (p.objectiveId === "keep-relic" && this.relicEscaped) p.objectiveDone = false;
      if (p.objectiveId === "keep-relic" && !this.relicEscaped && this.timeLeftMs() < 15000) {
        p.objectiveCount = 1;
      }
    }
  }

  private completeObjective(p: PEnt) {
    if (p.objectiveDone) return;
    p.objectiveDone = true;
    this.pushFeed(`Objective complete: ${p.name} achieved their secret goal.`, "good");
  }

  private updateEvents() {
    if (this.event && this.now > this.event.until) {
      const ended = this.event.id;
      this.event = null;
      if (ended === "blackout") {
        for (const l of this.lights.values()) {
          if (l.base && l.snuffedUntil < this.now) l.on = true;
        }
      } else if (ended === "hunt") {
        for (const n of this.npcs) {
          if (n.kind === 1) n.speed = 62;
        }
      }
      this.pushFeed("The disturbance passes. Ashgrove settles.", "info");
    }
    if (!this.event && this.now > this.nextEventAt) {
      this.triggerEvent();
      this.nextEventAt = this.now + 45000 + Math.random() * 40000;
    }
  }

  private triggerEvent() {
    const rng = Math.random;
    const options = ["blackout", "lockdown", "false-alarm", "power-restore", "hunt", "shadow-awaken"];
    const id = pick(rng, options);
    switch (id) {
      case "blackout": {
        for (const l of this.lights.values()) l.on = false;
        this.event = { id, name: "TOTAL BLACKOUT", until: this.now + 30000, blurb: "Every light in Ashgrove dies." };
        this.pushFeed("⚡ TOTAL BLACKOUT — the house goes dark.", "event");
        break;
      }
      case "lockdown": {
        let n = 0;
        for (const d of this.doors.values()) {
          if (rng() < 0.45) {
            d.open = false;
            d.locked = true;
            d.hackedUntil = this.now + 40000;
            n++;
          }
        }
        this.event = { id, name: "SECURITY LOCKDOWN", until: this.now + 40000, blurb: "Doors slam shut." };
        this.pushFeed(`🔒 SECURITY LOCKDOWN — ${n} doors sealed for 40s.`, "event");
        break;
      }
      case "false-alarm": {
        const spot = this.pickSpot();
        this.noises.push({
          x: (spot[0] + 0.5) * TILE,
          y: (spot[1] + 0.5) * TILE,
          r: 900,
          t: this.now,
          kind: "glass",
        });
        this.event = { id, name: "FALSE ALARM", until: this.now + 12000, blurb: "Something broke. Or didn't." };
        this.pushFeed("💥 Glass shatters somewhere far away... probably.", "event");
        for (const n of this.npcs) n.alert = Math.min(1, n.alert + 0.5);
        break;
      }
      case "power-restore": {
        let n = 0;
        for (const l of this.lights.values()) {
          if (!l.on && l.snuffedUntil < this.now && rng() < 0.8) {
            l.on = true;
            l.base = true;
            n++;
          }
        }
        this.event = { id, name: "POWER RESTORATION", until: this.now + 12000, blurb: "The generator coughs back to life." };
        this.pushFeed(`💡 POWER RESTORED — ${n} lamps hum back on.`, "good");
        break;
      }
      case "hunt": {
        this.event = { id, name: "THE HUNT BEGINS", until: this.now + 45000, blurb: "Someone tripped the vault sensors." };
        this.pushFeed("🚨 THE HUNT BEGINS — Ashgrove Security is on high alert.", "danger");
        for (const n of this.npcs) {
          if (n.kind === 1) {
            n.alert = 1;
            n.speed = 74;
          }
        }
        break;
      }
      case "shadow-awaken": {
        this.event = { id, name: "THE SHADOW AWAKENS", until: this.now + 30000, blurb: "The walls exhale." };
        this.pushFeed("🌑 THE SHADOW AWAKENS — the dark grows teeth.", "event");
        for (const l of this.lights.values()) if (Math.random() < 0.4) l.on = false;
        break;
      }
    }
  }

  private cull() {
    this.noises = this.noises.filter((n) => this.now - n.t < 4000);
    if (this.feed.length > 40) this.feed = this.feed.slice(-40);
    if (this.chatLog.length > 60) this.chatLog = this.chatLog.slice(-60);
  }

  timeLeftMs() {
    return Math.max(0, this.durationSec * 1000 - (this.now - this.startedAt));
  }

  private checkEnd() {
    if (this.relicEscaped) return this.finish("relic-escaped");
    const infil = [...this.players.values()].filter((p) => p.role === "infiltrator");
    if (!this.training && infil.length && infil.every((p) => p.captured || p.escaped || p.detached)) {
      return this.finish("intruders-stopped");
    }
    if (this.training && this.players.size === 1) {
      const only = [...this.players.values()][0];
      if (only?.escaped) return this.finish("dawn");
    }
    if (this.timeLeftMs() <= 0) return this.finish("dawn");
  }

  finish(reason: string) {
    if (this.phase === "results") return;
    this.phase = "results";
    this.endedAt = Date.now();
    const dawn = reason === "dawn";
    const infilWon = this.relicEscaped;
    const huntersWon = !this.relicEscaped && (reason === "intruders-stopped" || dawn);
    const shadowsWon = !this.relicEscaped && dawn;
    this.winnerTeams = [];
    if (infilWon) this.winnerTeams.push("infiltrators");
    if (huntersWon) this.winnerTeams.push("hunters");
    if (shadowsWon) this.winnerTeams.push("shadows");

    switch (reason) {
      case "relic-escaped":
        this.outcome = "THE RELIC LEFT ASHGROVE";
        this.outcomeBlurb = "Someone walked out of the dark carrying something that should never see daylight.";
        break;
      case "intruders-stopped":
        this.outcome = "ASHGROVE HOLDS";
        this.outcomeBlurb = "Every intruder accounted for. The house keeps its secret for one more night.";
        break;
      default:
        this.outcome = "DAWN";
        this.outcomeBlurb = "The sun climbs over the grounds. Whatever was going to happen, happened.";
    }

    // individual objective resolution
    for (const p of this.players.values()) {
      switch (p.objectiveId) {
        case "keep-relic":
          p.objectiveDone = !this.relicEscaped;
          break;
        case "survive-unseen":
          p.objectiveDone = !p.captured && !p.everMarked && !p.detached;
          break;
        case "hold-the-lights":
          p.objectiveDone = this.lightsOnSec >= 150;
          break;
        case "detain-intruders":
          p.objectiveDone = p.objectiveCount >= 2;
          break;
        case "smother-lights":
          p.objectiveDone = p.objectiveCount >= 6;
          break;
        case "haunt-objects":
          p.objectiveDone = p.objectiveCount >= 4;
          break;
        case "disable-security":
          p.objectiveDone = p.objectiveCount >= 3;
          break;
        case "log-the-entity":
          p.objectiveDone = p.objectiveCount >= 3;
          break;
        case "protect-guest": {
          const t = this.npcs.find((n) => n.id === p.objectiveTarget);
          p.objectiveDone = !!t && !t.dead && t.panic < 0.6;
          break;
        }
        case "escort-escape": {
          const t = p.objectiveTarget ? this.players.get(p.objectiveTarget) : null;
          p.objectiveDone = !!t?.escaped;
          break;
        }
        case "frame-someone":
          p.objectiveDone = p.objectiveCount >= 1;
          break;
        case "earn-trust": {
          let c = 0;
          for (const v of Object.values(p.followMap)) if (v >= 15) c++;
          p.objectiveCount = c;
          p.objectiveDone = c >= 2;
          break;
        }
        default:
          break;
      }
    }

    for (const p of this.players.values()) {
      const teamWon = this.winnerTeams.includes(p.team);
      p.won = teamWon || p.objectiveDone;
    }

    const winners = [...this.players.values()].filter((p) => p.won);
    const satisfied = [...this.players.values()].filter((p) => p.objectiveDone);
    if (satisfied.length) {
      this.highlights.push(
        `${satisfied
          .slice(0, 3)
          .map((w) => `${w.name} (${ROLES[w.role].name})`)
          .join(", ")} got exactly what they came for.`,
      );
    }
    if (winners.length === 0) this.highlights.push("Nobody got what they wanted. Ashgrove keeps everything.");
    const shadow = [...this.players.values()].find((p) => p.role === "shadow");
    if (shadow) {
      this.highlights.push(
        `${shadow.name} was the Living Shadow all along — ${shadow.objectsHaunted} object(s) haunted, ${shadow.lightsSnuffed} light(s) smothered.`,
      );
    }
    const impostor = [...this.players.values()].find((p) => p.role === "impostor");
    if (impostor) {
      this.highlights.push(
        `${impostor.name} was never a ${impostor.coverRole ? ROLES[impostor.coverRole].name : "guest"} at all.`,
      );
    }
    const lightsOn = Math.round((this.lightsOnSec / Math.max(1, this.durationSec)) * 100);
    this.highlights.push(`The lights held for ${Math.round(this.lightsOnSec)}s (${lightsOn}% of the night).`);
    this.highlights.push(`Sixteen guests and ${this.players.size} liars shared the house.`);
    if (this.relicCarrier) {
      const c = this.players.get(this.relicCarrier);
      if (c) this.highlights.push(`${c.name} carried the Relic through the grounds.`);
    }
    const detained = [...this.players.values()].filter((p) => p.captured);
    if (detained.length) this.highlights.push(`${detained.length} guest(s) were detained by security.`);
    this.highlights.push(`${this.alarmsTriggered} alarm(s) tripped during the night.`);
  }

  // -----------------------------------------------------------------------
  // input + actions
  // -----------------------------------------------------------------------
  setInput(id: string, mx: number, my: number, sprint: boolean, facing: number) {
    const p = this.players.get(id);
    if (!p || p.escaped || p.detached) return;
    const m = Math.hypot(mx, my);
    const s = m > 1 ? 1 / m : 1;
    p.input.mx = mx * s;
    p.input.my = my * s;
    p.input.sprint = !!sprint;
    if (!Number.isFinite(facing)) return;
    p.input.facing = facing;
  }

  private nearestInteract(p: PEnt): { kind: string; id: string; label: string; prompt: string; x: number; y: number } | null {
    // hunters can detain nearby visible players directly
    if (p.role === "hunter" && this.now >= p.detainCooldownUntil) {
      let bestSus: { d: number; o: PEnt } | null = null;
      for (const o of this.players.values()) {
        if (o.id === p.id || o.escaped || o.detached || o.captured) continue;
        const d = dist(p.x, p.y, o.x, o.y);
        if (d > 48) continue;
        if (this.losBlocked(p.x, p.y, o.x, o.y)) continue;
        if (!o.marked && o.suspicion < 0.25 && o.carrying !== "relic") continue;
        if (!bestSus || d < bestSus.d) bestSus = { d, o };
      }
      if (bestSus) {
        return {
          kind: "detain",
          id: bestSus.o.id,
          label: bestSus.o.name,
          prompt: `Detain ${bestSus.o.name}`,
          x: bestSus.o.x,
          y: bestSus.o.y,
        };
      }
    }
    // gates
    for (const g of GATES) {
      const gx = (g.tx + 0.5) * TILE;
      const gy = (g.ty + 0.5) * TILE;
      if (dist(p.x, p.y, gx, gy) < 58) {
        return {
          kind: "gate",
          id: g.id,
          label: g.label,
          prompt: p.carrying === "relic" ? "ESCAPE WITH THE RELIC" : "Slip out of the grounds",
          x: gx,
          y: gy,
        };
      }
    }
    // items
    for (const it of this.items.values()) {
      if (it.taken || it.destroyed) continue;
      if (dist(p.x, p.y, it.x, it.y) < 46) {
        return { kind: "item", id: it.id, label: it.label, prompt: "Take", x: it.x, y: it.y };
      }
    }
    // interactables
    let best: { d: number; e: IntEnt } | null = null;
    for (const i of this.inters.values()) {
      const d = dist(p.x, p.y, i.x, i.y);
      if (d > 52) continue;
      if (!best || d < best.d) best = { d, e: i };
    }
    if (best) {
      const i = best.e;
      let prompt = "Use";
      switch (i.kind) {
        case "artifact":
          prompt = i.state === 0 ? "Take the Relic" : "Return the Relic";
          break;
        case "panel":
        case "camera":
          prompt = i.disabled ? (p.role === "hunter" ? "Repair" : "Disabled") : "Disable";
          break;
        case "fusebox":
          prompt = "Operate";
          break;
        case "switch":
          prompt = "Flip";
          break;
        case "radio":
          prompt = i.state === 1 ? "Turn off" : "Turn on";
          break;
        case "vent":
          prompt = "Crawl through";
          break;
        case "evidence":
          prompt = "Take";
          break;
        case "lockpick":
        case "keycard":
        case "jewel":
          prompt = "Take";
          break;
        default:
          prompt = "Inspect";
      }
      return { kind: "inter", id: i.id, label: i.label, prompt, x: i.x, y: i.y };
    }
    // doors
    for (const d of this.doors.values()) {
      const dx = (d.tx + 0.5) * TILE;
      const dy = (d.ty + 0.5) * TILE;
      if (dist(p.x, p.y, dx, dy) < 56) {
        if (d.open) return { kind: "door", id: d.id, label: d.label, prompt: "Close", x: dx, y: dy };
        if (d.locked) {
          const hasCard = p.carrying === "keycard";
          if (d.restricted && hasCard) return { kind: "door", id: d.id, label: d.label, prompt: "Swipe keycard", x: dx, y: dy };
          if (d.restricted) return { kind: "door", id: d.id, label: d.label, prompt: "Locked — needs keycard", x: dx, y: dy };
          if (p.role === "infiltrator" || p.role === "independent" || p.role === "impostor")
            return { kind: "door", id: d.id, label: d.label, prompt: "Pick lock", x: dx, y: dy };
          return { kind: "door", id: d.id, label: d.label, prompt: "Locked", x: dx, y: dy };
        }
        return { kind: "door", id: d.id, label: d.label, prompt: "Open", x: dx, y: dy };
      }
    }
    // hiding spots
    for (const h of this.hides.values()) {
      if (dist(p.x, p.y, h.x, h.y) < h.r + 8) {
        return { kind: "hide", id: h.id, label: h.kind, prompt: p.hideId === h.id ? "Come out" : "Hide", x: h.x, y: h.y };
      }
    }
    return null;
  }

  interact(id: string): string | null {
    const p = this.players.get(id);
    if (!p || p.escaped || p.detached || p.captured) return "You cannot do that right now.";
    const t = this.nearestInteract(p);
    if (!t) return "Nothing within reach.";
    switch (t.kind) {
      case "detain": {
        const target = this.players.get(t.id);
        if (!target || target.captured || target.escaped || target.detached) return "They slipped away.";
        if (dist(p.x, p.y, target.x, target.y) > 58) return "Too far to detain.";
        if (target.role === "hunter") {
          p.detainCooldownUntil = this.now + 10000;
          this.pushFeed(`${p.name} wrongly confronted fellow Hunter ${target.name}!`, "info");
          return `${target.name} flashes a Security badge! Wrong accusation (10s).`;
        }
        this.capture(target, { id: p.id, name: p.name }, p);
        p.detainCooldownUntil = this.now + 6000;
        return `You detained ${target.name}!`;
      }
      case "gate": {
        if (p.carrying === "relic") {
          this.relicEscaped = true;
          this.relicCarrier = p.id;
          p.escaped = true;
          this.pushFeed(`${p.name} vanished through ${t.label} with the Relic.`, "danger");
          this.systemChat(`The Ashgrove Relic has left the grounds.`);
          return "You disappear into the night with the Relic.";
        }
        if (p.role === "shadow") return "The Relic must stay inside Ashgrove. You are not leaving.";
        p.escaped = true;
        this.pushFeed(`${p.name} slipped out through ${t.label}.`, "info");
        return "You slip out of the grounds.";
      }
      case "item": {
        const it = this.items.get(t.id);
        if (!it || it.taken) return "Gone.";
        if (it.kind === "evidence") {
          it.destroyed = true;
          it.taken = true;
          this.noises.push({ x: it.x, y: it.y, r: 300, t: this.now, kind: "paper" });
          this.pushFeed("Paper burns somewhere in the Archive.", "info");
          return "You burn the Field Notes.";
        }
        it.taken = true;
        p.carrying = it.kind === "jewel" ? "jewel" : it.kind;
        this.noises.push({ x: it.x, y: it.y, r: 200, t: this.now, kind: "rustle" });
        return `Taken: ${it.label}`;
      }
      case "inter": {
        const i = this.inters.get(t.id);
        if (!i) return "Nothing happens.";
        return this.useInteract(p, i);
      }
      case "door": {
        const d = this.doors.get(t.id);
        if (!d) return "Nothing happens.";
        if (d.open) {
          d.open = false;
          return `${d.label} closed.`;
        }
        if (d.locked) {
          if (d.restricted && p.carrying === "keycard") {
            d.open = true;
            d.locked = false;
            p.carrying = null;
            this.noises.push({ x: p.x, y: p.y, r: 340, t: this.now, kind: "beep" });
            this.pushFeed("A vault door unlocks with a heavy clunk.", "info");
            return "The keycard works. The door swings open.";
          }
          if (d.restricted && p.carrying === "lockpick") {
            d.open = true;
            d.locked = false;
            p.carrying = null;
            this.noises.push({ x: p.x, y: p.y, r: 320, t: this.now, kind: "metal" });
            this.addSuspicion(p, 0.18, "lockpick");
            this.pushFeed("A lock snaps open somewhere inside the manor.", "info");
            return `Your lockpick set cracks ${d.label}!`;
          }
          if (d.restricted) return "Locked. Find the Vault Keycard, Lockpick Set, or a Vent.";
          if (p.role === "shadow") return "Locked tight. Possess it with [R] to swing it open.";
          if (p.carrying === "lockpick" || p.role !== "hunter") {
            if (this.cdReady(p, "lockpick")) {
              d.open = true;
              d.locked = false;
              this.setCd(p, "lockpick");
              this.noises.push({ x: p.x, y: p.y, r: 300, t: this.now, kind: "metal" });
              this.addSuspicion(p, 0.1, "lockpick");
              return `You pick ${d.label}.`;
            }
            return "Your hands are not steady enough yet.";
          }
          return "Locked tight. Find a keycard or lockpick.";
        }
        d.open = true;
        return `${d.label} opened.`;
      }
      case "hide": {
        if (p.hideId === t.id) {
          p.hideId = null;
          p.hidden = false;
          return "You step back into the room.";
        }
        p.hideId = t.id;
        p.hidden = true;
        return "You fold yourself into the dark.";
      }
      default:
        return "Nothing happens.";
    }
  }

  private useInteract(p: PEnt, i: IntEnt): string {
    switch (i.kind) {
      case "artifact": {
        if (i.state === 1) return "The pedestal is empty.";
        if (this.relicCarrier && this.relicCarrier !== p.id) return "Someone else has it.";
        i.state = 1;
        p.carrying = "relic";
        this.relicTaken = true;
        this.relicCarrier = p.id;
        this.noises.push({ x: i.x, y: i.y, r: 520, t: this.now, kind: "alarm" });
        this.alarmsTriggered++;
        this.addSuspicion(p, 0.4, "relic");
        this.pushFeed("The vault sensors scream. The Ashgrove Relic is gone.", "danger");
        this.systemChat("Security: the Vault has been breached.");
        return "You lift the Ashgrove Relic. Every alarm in the house remembers it.";
      }
      case "pedestal":
        return "An empty plinth. Cold to the touch.";
      case "panel":
      case "camera": {
        if (i.disabled) {
          if (p.role === "hunter") {
            i.disabled = false;
            this.pushFeed(`${p.name} repaired ${i.label}.`, "good");
            return `${i.label} is online again.`;
          }
          return `${i.label} is dead.`;
        }
        if (p.role === "shadow" || p.role === "hunter")
          return p.role === "hunter" ? `${i.label} is working fine.` : "You cannot work machines. You can only haunt them.";
        i.disabled = true;
        i.disturbedAt = this.now;
        p.objectiveCount += i.kind === "panel" || i.kind === "camera" ? 1 : 0;
        p.stats.disables++;
        this.noises.push({ x: i.x, y: i.y, r: 260, t: this.now, kind: "sparks" });
        this.addSuspicion(p, 0.08, "sabotage");
        return `${i.label} sparks and dies.`;
      }
      case "fusebox": {
        if (p.role === "hunter" || p.role === "independent") {
          let n = 0;
          for (const l of this.lights.values()) {
            if (!l.on) {
              l.on = true;
              l.base = true;
              l.snuffedUntil = 0;
              n++;
            }
          }
          this.pushFeed(`The generator roars. ${n} lights return.`, "good");
          return `Power restored — ${n} lights back on.`;
        }
        let n = 0;
        for (const l of this.lights.values()) {
          if (l.on && Math.random() < 0.7) {
            l.on = false;
            l.brokenBy = p.id;
            n++;
          }
        }
        this.noises.push({ x: i.x, y: i.y, r: 600, t: this.now, kind: "breaker" });
        this.addSuspicion(p, 0.15, "sabotage");
        this.pushFeed(`The breaker trips. ${n} lights die.`, "danger");
        return `You trip the breaker. ${n} lights die.`;
      }
      case "switch": {
        const room = i.id === "i_switch1" ? "westcorr" : i.id === "i_switch2" ? "gallery" : "maincorr";
        let on = false;
        for (const l of this.lights.values()) {
          if (l.room === room) {
            l.on = !l.on;
            l.base = l.on;
            l.snuffedUntil = 0;
            on = l.on;
          }
        }
        if (!on && p.role === "shadow") {
          p.lightsSnuffed++;
          if (p.objectiveId === "smother-lights") p.objectiveCount++;
        }
        this.noises.push({ x: i.x, y: i.y, r: 180, t: this.now, kind: "click" });
        return `${i.label}: ${on ? "lights on" : "lights off"}.`;
      }
      case "radio": {
        i.state = i.state === 1 ? 0 : 1;
        if (i.state === 1) {
          this.noises.push({ x: i.x, y: i.y, r: 420, t: this.now, kind: "radio" });
          for (const n of this.npcs) if (dist(n.x, n.y, i.x, i.y) < 400) n.alert = Math.min(1, n.alert + 0.4);
        }
        return i.state === 1 ? "Static floods the room." : "The radio goes quiet.";
      }
      case "vent": {
        const last = this.ventCooldown.get(p.id) ?? 0;
        if (this.now - last < 6000) return "You need a moment before crawling again.";
        const link = VENT_LINKS[i.id];
        const target = this.inters.get(link);
        if (!target) return "The vent is blocked.";
        this.ventCooldown.set(p.id, this.now);
        p.x = target.x;
        p.y = target.y;
        this.noises.push({ x: i.x, y: i.y, r: 220, t: this.now, kind: "clatter" });
        return "You crawl through the ventilation and drop out somewhere else.";
      }
      case "evidence":
        return "The notes are already gone.";
      default:
        return "Nothing happens.";
    }
  }

  useAbility(id: string, ability: string): string {
    const p = this.players.get(id);
    if (!p || p.escaped || p.detached || p.captured) return "Not now.";
    if (p.role !== "shadow" && ability === "possess") ability = "fake";
    if (!ROLES[p.role].abilities.some((a) => a.id === ability)) return "You cannot do that.";
    if (!this.cdReady(p, ability)) {
      const left = Math.ceil((p.cooldowns[ability] - this.now) / 1000);
      return `${ROLES[p.role].abilities.find((a) => a.id === ability)?.name} recharging (${left}s).`;
    }
    const msg = this.runAbility(p, ability);
    if (msg && !msg.startsWith("You need") && !msg.includes("recharging")) this.setCd(p, ability);
    return msg;
  }

  private cdReady(p: PEnt, ability: string) {
    return (p.cooldowns[ability] ?? 0) <= this.now;
  }

  private setCd(p: PEnt, ability: string) {
    const def = ROLES[p.role].abilities.find((a) => a.id === ability) ?? { cooldownMs: 10000 };
    p.cooldowns[ability] = this.now + def.cooldownMs;
  }

  private runAbility(p: PEnt, ability: string): string {
    switch (ability) {
      case "blend":
        p.stealthUntil = this.now + 9000;
        return "You melt into the background.";
      case "pebble": {
        const tx = p.x + Math.cos(p.facing) * 230;
        const ty = p.y + Math.sin(p.facing) * 230;
        this.noises.push({ x: tx, y: ty, r: 340, t: this.now, kind: "clatter" });
        for (const n of this.npcs) if (dist(n.x, n.y, tx, ty) < 380) n.alert = Math.min(1, n.alert + 0.5);
        return "Something clatters away from you.";
      }
      case "lockpick": {
        let best: DoorEnt | null = null;
        let bd = 68;
        for (const d of this.doors.values()) {
          if (!d.locked) continue;
          const dd = dist(p.x, p.y, (d.tx + 0.5) * TILE, (d.ty + 0.5) * TILE);
          if (dd < bd) {
            bd = dd;
            best = d;
          }
        }
        if (!best) return "You need to stand next to a locked door.";
        if (best.restricted && p.carrying !== "lockpick") {
          return "You need a Keycard or Lockpick Set for a restricted door.";
        }
        best.locked = false;
        best.open = true;
        if (best.restricted && p.carrying === "lockpick") p.carrying = null;
        this.noises.push({ x: p.x, y: p.y, r: 280, t: this.now, kind: "metal" });
        this.addSuspicion(p, 0.12, "lockpick");
        return `Picked open ${best.label}.`;
      }
      case "flashlight":
        p.flashlight = !p.flashlight;
        return p.flashlight ? "Torch on." : "Torch off.";
      case "illuminate": {
        let n = 0;
        for (const l of this.lights.values()) {
          if (dist(l.x, l.y, p.x, p.y) < 300 && (!l.on || l.snuffedUntil > this.now)) {
            l.on = true;
            l.base = true;
            l.snuffedUntil = 0;
            n++;
          }
        }
        this.noises.push({ x: p.x, y: p.y, r: 260, t: this.now, kind: "flare" });
        return n ? `Relit ${n} nearby lamp(s).` : "Nearby lamps are already burning.";
      }
      case "scan": {
        let found = 0;
        for (const o of this.players.values()) {
          if (o.id === p.id || o.escaped || o.detached) continue;
          if (dist(p.x, p.y, o.x, o.y) < 300) {
            o.marked = true;
            o.markedUntil = this.now + 20000;
            o.everMarked = true;
            o.suspicion = Math.min(1.5, o.suspicion + 0.08);
            found++;
          }
        }
        this.noises.push({ x: p.x, y: p.y, r: 300, t: this.now, kind: "pulse" });
        for (const n of this.npcs) if (dist(n.x, n.y, p.x, p.y) < 300) n.alert = Math.min(1, n.alert + 0.2);
        this.pushFeed(`${p.name} fires a sweep pulse.`, "info");
        return found ? `Pulse returned ${found} contact(s).` : "The pulse comes back empty.";
      }
      case "mark": {
        let best: PEnt | null = null;
        let bd = 220;
        for (const o of this.players.values()) {
          if (o.id === p.id || o.escaped || o.detached) continue;
          const d = dist(p.x, p.y, o.x, o.y);
          if (d < bd) {
            bd = d;
            best = o;
          }
        }
        if (!best) return "You need someone nearby to mark.";
        best.marked = true;
        best.markedUntil = this.now + 22000;
        best.everMarked = true;
        this.pushFeed(`${p.name} marked a suspect.`, "info");
        return `You marked ${best.name} for 22s.`;
      }
      case "blackout": {
        let n = 0;
        for (const l of this.lights.values()) {
          if (dist(l.x, l.y, p.x, p.y) < 300 && l.on && l.snuffedUntil <= this.now) {
            l.on = false;
            l.snuffedUntil = this.now + 14000;
            l.brokenBy = p.id;
            n++;
          }
        }
        p.lightsSnuffed += n;
        if (p.objectiveId === "smother-lights") p.objectiveCount += n;
        this.noises.push({ x: p.x, y: p.y, r: 280, t: this.now, kind: "hiss" });
        if (n) this.pushFeed(`${n} lamp(s) die at once.`, "danger");
        return n ? `${n} light(s) snuffed.` : "You need a lit lamp within reach.";
      }
      case "phase": {
        const tx = p.x + Math.cos(p.facing) * 240;
        const ty = p.y + Math.sin(p.facing) * 240;
        if (this.solidAt(tx, ty)) return "There is no shadow that way.";
        const lit = this.lightAt(tx, ty);
        if (lit > 0.25) return "Too bright that way.";
        p.x = tx;
        p.y = ty;
        p.phaseUntil = this.now + 1500;
        return "You slide through the dark.";
      }
      case "possess": {
        let best: IntEnt | null = null;
        let bd = 130;
        for (const i of this.inters.values()) {
          const d = dist(p.x, p.y, i.x, i.y);
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        if (!best) {
          let bd2 = 110;
          for (const d of this.doors.values()) {
            const dx = (d.tx + 0.5) * TILE;
            const dy = (d.ty + 0.5) * TILE;
            const dd = dist(p.x, p.y, dx, dy);
            if (dd < bd2) {
              bd2 = dd;
              d.open = !d.open;
              this.noises.push({ x: dx, y: dy, r: 300, t: this.now, kind: "creak" });
              this.pushFeed(`A door moves on its own.`, "event");
              return "The door groans and swings.";
            }
          }
          return "Nothing here answers you.";
        }
        best.possessedBy = p.id;
        best.possessedUntil = this.now + 15000;
        best.disturbedAt = this.now;
        if (best.kind === "camera" || best.kind === "panel") best.disabled = true;
        if (best.kind === "radio") best.state = 1;
        this.noises.push({ x: best.x, y: best.y, r: 380, t: this.now, kind: "unsettling" });
        this.pushFeed(`${best.label} behaves very strangely.`, "event");
        p.objectsHaunted++;
        if (p.objectiveId === "haunt-objects") p.objectiveCount++;
        return `You seep into ${best.label}.`;
      }
      case "mimic": {
        let best: PEnt | null = null;
        let bd = 240;
        for (const o of this.players.values()) {
          if (o.id === p.id || o.escaped || o.detached) continue;
          const d = dist(p.x, p.y, o.x, o.y);
          if (d < bd) {
            bd = d;
            best = o;
          }
        }
        if (!best) {
          const npc = this.npcs.find((n) => dist(n.x, n.y, p.x, p.y) < 240);
          if (npc) {
            p.mimicCosmetic = cosmeticFromSeed(npc.skin + 3);
            p.mimicUntil = this.now + 22000;
            return `You wear ${npc.name}'s look for a while.`;
          }
          return "No face to borrow nearby.";
        }
        p.mimicCosmetic = best.cosmetic;
        p.mimicUntil = this.now + 22000;
        return `You borrow ${best.name}'s face for 22 seconds.`;
      }
      case "falseclue": {
        const spot = this.pickSpot();
        const x = (spot[0] + 0.5) * TILE;
        const y = (spot[1] + 0.5) * TILE;
        this.noises.push({ x, y, r: 500, t: this.now, kind: "whisper" });
        this.pushFeed("A guest reports hearing footsteps where nobody stands.", "info");
        for (const n of this.npcs) if (dist(n.x, n.y, x, y) < 500) n.alert = Math.min(1, n.alert + 0.3);
        return "You plant a false lead.";
      }
      case "fake": {
        let best: IntEnt | null = null;
        let bd = 60;
        for (const i of this.inters.values()) {
          const d = dist(p.x, p.y, i.x, i.y);
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        if (!best) return "Nothing here to pretend with.";
        best.disturbedAt = this.now;
        this.noises.push({ x: best.x, y: best.y, r: 240, t: this.now, kind: "beep" });
        this.pushFeed(`Someone is working at ${best.label}.`, "info");
        return `You mime using ${best.label}. Very convincing.`;
      }
      case "adrenaline":
        p.speedUntil = this.now + 5000;
        p.stealthUntil = this.now + 5000;
        return "Everything goes sharp and quiet.";
      case "smoke":
        this.smokes.push({ x: p.x, y: p.y, until: this.now + 8000 });
        this.noises.push({ x: p.x, y: p.y, r: 300, t: this.now, kind: "hiss" });
        return "A smoke veil blooms.";
      case "pocket": {
        for (const it of this.items.values()) {
          if (it.taken || it.destroyed) continue;
          if (dist(p.x, p.y, it.x, it.y) < 150) {
            it.taken = true;
            p.carrying = it.kind === "jewel" ? "jewel" : it.kind;
            return `Light fingers: ${it.label}.`;
          }
        }
        return "Nothing worth taking nearby.";
      }
      default:
        return "Nothing happens.";
    }
  }

  toggleFlashlight(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    p.flashlight = !p.flashlight;
  }

  sendChat(id: string, text: string, channel: "all" | "team"): string | null {
    const p = this.players.get(id) ?? [...this.players.values()].find((x) => x.id === id);
    if (!p) return null;
    const clean = text.trim().slice(0, 160);
    if (!clean) return null;
    const last = this.lastChatAt.get(id) ?? 0;
    if (Date.now() - last < 900) return "Slow down.";
    this.lastChatAt.set(id, Date.now());
    this.chatLog.push({ id: ++this.lastChatId, from: p.id, name: p.name, text: clean, t: Date.now(), channel });
    if (this.chatLog.length > 60) this.chatLog = this.chatLog.slice(-60);
    return null;
  }

  systemChat(text: string) {
    this.chatLog.push({ id: ++this.lastChatId, from: "system", name: "Ashgrove", text, t: Date.now(), channel: "system" });
  }

  pushFeed(text: string, kind: FeedItem["kind"]) {
    this.feed.push({ id: ++this.lastFeedId, text, t: Date.now(), kind });
    if (this.feed.length > 40) this.feed = this.feed.slice(-40);
  }

  // -----------------------------------------------------------------------
  // logging disturbances (hunters investigating)
  // -----------------------------------------------------------------------
  logDisturbance(hunterId: string, interId: string): string {
    const p = this.players.get(hunterId);
    const i = this.inters.get(interId);
    if (!p || !i) return "Nothing to log.";
    if (p.role !== "hunter") return "You have nothing to log with.";
    const recent = this.now - i.disturbedAt < 30000;
    if (!recent && !i.possessedBy) return "Nothing unusual about it.";
    if (i.loggedBy.has(hunterId)) return "You already logged this one.";
    i.loggedBy.add(hunterId);
    p.objectiveCount++;
    this.pushFeed(`${p.name} logs a disturbance at ${i.label}.`, "info");
    return `Logged: ${i.label}.`;
  }

  // -----------------------------------------------------------------------
  // visibility + snapshots
  // -----------------------------------------------------------------------
  private visibilityOf(
    observer: PEnt,
    tx: number,
    ty: number,
    lit: number,
    hidden: boolean,
    isShadow: boolean,
    marked: boolean,
    blending = false,
  ): number {
    const d = dist(observer.x, observer.y, tx, ty);
    if (d > 660) return 0;
    const markedForObserver = marked && observer.role === "hunter";
    if (!markedForObserver && this.losBlocked(observer.x, observer.y, tx, ty)) return 0;
    if (hidden && d > 72 && !markedForObserver) return 0;
    let l = lit;
    if (observer.flashlight && d > 2 && d < 350) {
      const ang = Math.atan2(ty - observer.y, tx - observer.x);
      const diff = angleDiff(ang, observer.facing);
      if (diff < 0.6) {
        const cone = 1 - diff / 0.6;
        l += Math.pow(1 - d / 350, 1.25) * cone * 1.15;
      }
    }
    if (markedForObserver) l += 1.2;
    if (blending) l *= 0.55;
    if (!isShadow) l += Math.max(0, 1 - d / 210) * 0.55;
    if (isShadow) {
      if (l >= 0.52) return 2;
      if (l >= 0.26) return 1;
      return 0;
    }
    if (l >= 0.34) return 2;
    if (l >= 0.12) return 1;
    return 0;
  }

  snapshotFor(pid: string): Snapshot {
    const me = this.players.get(pid);
    const base: Snapshot = {
      t: this.now,
      tick: this.tick,
      seq: 0,
      phase: this.phase,
      code: "",
      hostId: "",
      isPublic: true,
      training: this.training,
      timeLeftMs: this.timeLeftMs(),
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
      event: this.event
        ? {
            id: this.event.id,
            name: this.event.name,
            blurb: this.event.blurb,
            leftMs: Math.max(0, this.event.until - this.now),
          }
        : null,
      feed: this.feed.slice(-12),
      chat: this.chatLog,
      lobby: [],
      alerts: { level: 0, suspicionLabel: "Calm" },
      results: null,
      settings: { minPlayers: 2, maxPlayers: 12, durationSec: this.durationSec },
      mapSeed: this.mapSeed,
    };
    if (!me) return base;

    const players: PublicPlayerView[] = [];
    for (const o of this.players.values()) {
      if (o.id === me.id || o.escaped || o.detached) continue;
      const blending = o.stealthUntil > this.now;
      const vis = this.visibilityOf(me, o.x, o.y, o.lit, o.hidden, o.role === "shadow", o.marked, blending);
      if (vis === 0) continue;
      const cos = o.mimicUntil > this.now && o.mimicCosmetic ? o.mimicCosmetic : o.cosmetic;
      players.push({
        i: o.id,
        n: o.name,
        x: Math.round(o.x),
        y: Math.round(o.y),
        f: Math.round(o.facing * 100) / 100,
        m: o.moveState,
        vis,
        fl: o.flashlight ? 1 : 0,
        c: cos,
        hz: o.hidden ? 1 : 0,
        cap: o.captured ? 1 : 0,
        sh: o.role === "shadow" && (this.phase === "results" || o.lit >= 0.72) ? 1 : 0,
        mk: o.marked && me.role === "hunter" ? 1 : 0,
        st: blending ? 1 : 0,
        rel: o.carrying === "relic" && vis === 2 ? 1 : 0,
        tag: vis === 2 && !blending ? o.name : undefined,
      });
    }

    const npcs: NpcView[] = [];
    for (const n of this.npcs) {
      const vis = this.visibilityOf(me, n.x, n.y, n.lit, false, false, false);
      if (vis === 0) continue;
      npcs.push({
        i: n.id,
        x: Math.round(n.x),
        y: Math.round(n.y),
        f: Math.round(n.facing * 100) / 100,
        m: n.moveState,
        k: n.kind,
        s: n.skin,
        vis,
        al: Math.round(n.alert * 100) / 100,
      });
    }

    const lights: LightView[] = [];
    for (const l of this.lights.values()) {
      if (dist(me.x, me.y, l.x, l.y) > 1600) continue;
      lights.push({
        i: l.id,
        x: Math.round(l.x),
        y: Math.round(l.y),
        r: l.r,
        on: l.on && l.snuffedUntil < this.now ? 1 : 0,
        k: Math.round(l.flickerPhase * 100) / 100,
        hue: l.hue,
      });
    }

    const doors: DoorView[] = [];
    for (const d of this.doors.values()) {
      const dx = (d.tx + 0.5) * TILE;
      const dy = (d.ty + 0.5) * TILE;
      if (dist(me.x, me.y, dx, dy) > 1600) continue;
      doors.push({
        i: d.id,
        x: Math.round(dx),
        y: Math.round(dy),
        ax: d.axis,
        o: d.open ? 1 : 0,
        locked: d.locked ? 1 : 0,
        restricted: d.restricted ? 1 : 0,
      });
    }

    const items: Snapshot["items"] = [];
    for (const it of this.items.values()) {
      if (it.taken || it.destroyed) continue;
      if (dist(me.x, me.y, it.x, it.y) > 1100) continue;
      items.push({ i: it.id, x: Math.round(it.x), y: Math.round(it.y), k: it.kind, taken: 0 });
    }
    if (this.relicTaken === false) {
      const art = this.inters.get("i_artifact");
      if (art && art.state === 0 && dist(me.x, me.y, art.x, art.y) < 1200)
        items.push({ i: "i_artifact", x: Math.round(art.x), y: Math.round(art.y), k: "artifact", taken: 0 });
    }

    const inters: InteractableView[] = [];
    for (const i of this.inters.values()) {
      if (i.kind === "artifact" || i.kind === "pedestal") continue;
      if (dist(me.x, me.y, i.x, i.y) > 1100) continue;
      inters.push({
        i: i.id,
        x: Math.round(i.x),
        y: Math.round(i.y),
        k: i.kind,
        s: i.state,
        pos: i.possessedBy ? 1 : 0,
        dis: i.disabled ? 1 : 0,
      });
    }

    const ripples: RippleView[] = [];
    for (const n of this.noises) {
      const ageMs = this.now - n.t;
      if (ageMs < 0 || ageMs > 1600) continue;
      if (dist(me.x, me.y, n.x, n.y) > n.r + 360) continue;
      ripples.push({
        x: Math.round(n.x),
        y: Math.round(n.y),
        r: Math.min(320, Math.round(n.r * 0.55)),
        age: Math.round((ageMs / 1600) * 100) / 100,
        kind: n.kind,
      });
    }

    const smokes: SmokeView[] = this.smokes
      .filter((s) => s.until > this.now && dist(me.x, me.y, s.x, s.y) < 900)
      .map((s) => ({ x: Math.round(s.x), y: Math.round(s.y), r: 85 }));

    const near = this.phase === "playing" ? this.nearestInteract(me) : null;

    const cd: CooldownView[] = ROLES[me.role].abilities.map((a) => ({
      id: a.id,
      readyInMs: Math.max(0, (me.cooldowns[a.id] ?? 0) - this.now),
    }));

    const obj = this.objectiveView(me);
    const activeCosmetic = me.mimicUntil > this.now && me.mimicCosmetic ? me.mimicCosmetic : me.cosmetic;

    base.you = {
      i: me.id,
      x: Math.round(me.x),
      y: Math.round(me.y),
      f: Math.round(me.facing * 100) / 100,
      m: me.moveState,
      cosmetic: activeCosmetic,
      role: me.role,
      team: me.team,
      coverRole: me.coverRole,
      roleName: ROLES[me.role].name,
      roleBlurb: ROLES[me.role].blurb,
      abilities: ROLES[me.role].abilities.map((a) => ({ id: a.id, name: a.name, key: a.key, desc: a.desc })),
      objective: obj,
      noise: Math.round(me.noise * 100) / 100,
      lit: Math.round(me.lit * 100) / 100,
      hidden: me.hidden,
      stealth: me.stealthUntil > this.now,
      speed: me.speedUntil > this.now,
      marked: me.marked,
      suspicion: Math.round(me.suspicion * 100) / 100,
      stamina: Math.round(me.stamina),
      carrying: me.carrying,
      carryingLabel: me.carrying
        ? me.carrying === "relic"
          ? "Ashgrove Relic"
          : me.carrying === "jewel"
            ? "Silver Locket"
            : me.carrying === "keycard"
              ? "Vault Keycard"
              : "Lockpick Set"
        : null,
      captured: me.captured,
      detainLeftMs: Math.max(0, me.detainUntil - this.now),
      flashlight: me.flashlight,
      cooldowns: cd,
      roomName: me.lastRoom === "grounds" ? "Ashgrove Grounds" : ROOM_INDEX[me.lastRoom]?.name ?? "Ashgrove Manor",
      alive: true,
      escaped: me.escaped,
      won: me.won,
      score: 0,
      nearInteract: near
        ? { id: near.id, label: near.label, prompt: near.prompt, x: Math.round(near.x), y: Math.round(near.y) }
        : null,
      visionRadius: 660,
    };
    base.players = players;
    base.npcs = npcs;
    base.lights = lights;
    base.doors = doors;
    base.items = items;
    base.interactables = inters;
    base.ripples = ripples;
    base.smokes = smokes;

    const alertLevel =
      this.npcs.reduce((a, n) => Math.max(a, n.kind === 1 ? n.alert : 0), 0) * 0.6 + Math.min(1, this.alarmsTriggered / 4) * 0.4;
    base.alerts = {
      level: Math.round(alertLevel * 100) / 100,
      suspicionLabel: me.suspicion > 0.9 ? "WANTED" : me.suspicion > 0.55 ? "Suspect" : me.suspicion > 0.25 ? "Noticed" : "Unremarkable",
    };

    if (this.phase === "results") base.results = this.resultsView();
    return base;
  }

  private objectiveView(p: PEnt): ObjectiveView {
    const tpl = OBJECTIVES.find((o) => o.id === p.objectiveId) ?? OBJECTIVES[0];
    let progress = "";
    let pct = p.objectiveDone ? 1 : 0;
    switch (tpl.id) {
      case "hold-the-lights":
        progress = `${Math.min(150, Math.floor(this.lightsOnSec))} / 150 s of light`;
        pct = Math.min(1, this.lightsOnSec / 150);
        break;
      case "detain-intruders":
        progress = `${p.objectiveCount} / 2 detained`;
        pct = Math.min(1, p.objectiveCount / 2);
        break;
      case "smother-lights":
        progress = `${p.objectiveCount} / 6 lights snuffed`;
        pct = Math.min(1, p.objectiveCount / 6);
        break;
      case "haunt-objects":
        progress = `${p.objectiveCount} / 4 objects haunted`;
        pct = Math.min(1, p.objectiveCount / 4);
        break;
      case "disable-security":
        progress = `${p.objectiveCount} / 3 devices disabled`;
        pct = Math.min(1, p.objectiveCount / 3);
        break;
      case "log-the-entity":
        progress = `${p.objectiveCount} / 3 disturbances logged`;
        pct = Math.min(1, p.objectiveCount / 3);
        break;
      case "earn-trust":
        progress = `${p.objectiveCount} / 2 guests following you`;
        pct = Math.min(1, p.objectiveCount / 2);
        break;
      case "escort-escape": {
        const t = p.objectiveTarget ? this.players.get(p.objectiveTarget) : null;
        progress = t ? `Waiting on ${t.name}` : "No target";
        pct = t?.escaped ? 1 : 0;
        break;
      }
      case "protect-guest": {
        const t = this.npcs.find((n) => n.id === p.objectiveTarget);
        const calm = t ? Math.round((1 - t.panic) * 100) : 0;
        progress = t ? `${t.name} — calm ${calm}%` : "No target";
        pct = calm / 100;
        break;
      }
      default:
        progress = p.objectiveDone ? "complete" : "in progress";
        pct = p.objectiveDone ? 1 : 0.08;
    }
    return { id: tpl.id, title: tpl.title, hint: tpl.hint, progress, pct: Math.round(pct * 100) / 100, done: p.objectiveDone };
  }

  resultsView(): ResultsView {
    const players: ResultsPlayer[] = this.order
      .map((id) => this.players.get(id))
      .filter((p): p is PEnt => !!p)
      .map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        roleName: ROLES[p.role].name,
        objective: OBJECTIVES.find((o) => o.id === p.objectiveId)?.title ?? "",
        objectiveDone: p.objectiveDone,
        won: p.won,
        escaped: p.escaped,
        captured: p.captured,
        survived: !p.captured && !p.detached,
        stats: {
          captures: p.stats.captures,
          disables: p.stats.disables,
          noises: p.stats.noises,
          distance: Math.round(p.stats.distance),
        },
      }));
    return {
      outcome: this.outcome,
      outcomeBlurb: this.outcomeBlurb,
      winnerTeams: this.winnerTeams,
      players,
      highlights: this.highlights,
      durationSec: Math.round(((this.endedAt ?? Date.now()) - this.startedAt) / 1000),
    };
  }

  // used by the log-disturbance action path
  handleInvestigate(pid: string, interId: string): string {
    return this.logDisturbance(pid, interId);
  }

  attachPlayer(seed: EnginePlayerSeed): boolean {
    if (this.phase === "results") return false;
    const existing = this.players.get(seed.id);
    if (existing) {
      existing.detached = false;
      existing.name = seed.name;
      existing.cosmetic = seed.cosmetic;
      return true;
    }
    if (this.players.size >= 12) return false;
    const rng = mulberry32(this.mapSeed ^ (Date.now() & 0xffff));
    const sp = SPAWN_POINTS[Math.floor(rng() * SPAWN_POINTS.length)];
    const role: RoleId = "independent";
    const sx = (sp[0] + 0.5) * TILE;
    const sy = (sp[1] + 0.5) * TILE;
    const p: PEnt = {
      id: seed.id,
      name: seed.name,
      cosmetic: seed.cosmetic,
      role,
      team: "solo",
      coverRole: null,
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      facing: -Math.PI / 2,
      moveState: 0,
      input: { mx: 0, my: 0, sprint: false, facing: -Math.PI / 2 },
      stamina: 100,
      lit: 0.4,
      noise: 0,
      suspicion: 0,
      hidden: false,
      hideId: null,
      flashlight: false,
      carrying: null,
      captured: false,
      detainUntil: 0,
      escaped: false,
      marked: false,
      markedUntil: 0,
      everMarked: false,
      cooldowns: {},
      stealthUntil: 0,
      speedUntil: 0,
      phaseUntil: 0,
      mimicUntil: 0,
      mimicCosmetic: null,
      detainCooldownUntil: 0,
      objectiveId: "survive-unseen",
      objectiveCount: 0,
      lightsSnuffed: 0,
      objectsHaunted: 0,
      objectiveTarget: null,
      objectiveDone: false,
      followMap: {},
      capturedBy: null,
      stats: { captures: 0, disables: 0, noises: 0, distance: 0 },
      lastRoom: roomAtWorld(sx, sy),
      detached: false,
      won: false,
    };
    this.players.set(seed.id, p);
    this.order.push(seed.id);
    if (this.players.size >= 2) this.training = false;
    this.pushFeed(`${seed.name} slipped into the manor late.`, "info");
    return true;
  }

  detachPlayer(pid: string) {
    const p = this.players.get(pid);
    if (!p) return;
    p.detached = true;
    p.input.mx = 0;
    p.input.my = 0;
    this.pushFeed(`${p.name} lost their nerve and left.`, "info");
  }
}
