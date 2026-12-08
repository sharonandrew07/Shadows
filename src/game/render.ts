"use client";

import {
  TILE,
  MAP_W,
  MAP_H,
  TILE_WALL,
  TILE_VOID,
  TILE_GRASS,
  TILE_BUSH,
  TILE_DOOR,
  ROOMS,
  FURNITURE,
  HIDES,
  GATES,
  GRID,
} from "@/game/map";
import { BODY_COLORS, HAIR_COLORS, ACCENT_COLORS, HAT_KINDS, MASK_KINDS } from "@/game/roles";
import type { Cosmetic, Snapshot } from "@/game/types";

export interface Entity {
  x: number;
  y: number;
  f: number;
  m: number;
  cos: Cosmetic;
  vis: number;
  kind: "you" | "player" | "npc" | "guard";
  name?: string;
  hidden?: boolean;
  stealth?: boolean;
  speed?: boolean;
  captured?: boolean;
  shadow?: boolean;
  marked?: boolean;
  relic?: boolean;
  alert?: number;
}

const FLOOR_STYLES: Record<string, [string, string]> = {
  wood: ["#4d3a29", "#433122"],
  carpet: ["#4b2f45", "#40273b"],
  tile: ["#324552", "#2b3c48"],
  concrete: ["#393e4a", "#333843"],
  metal: ["#333b4d", "#2c3343"],
  stone: ["#3a3b47", "#333440"],
  marble: ["#454154", "#3b3749"],
  grass: ["#1f3528", "#1a2d22"],
};

const BLANK: Cosmetic = { body: 0, hair: 0, hat: 0, accent: 0, mask: 0 };

function hash(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function shadeColor(hex: string, factor: number) {
  if (!hex.startsWith("#")) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function lerpAngle(a: number, b: number, t: number) {
  const diff = ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

export class GameRenderer {
  private staticCanvas: HTMLCanvasElement | null = null;
  private lightCanvas: HTMLCanvasElement | null = null;
  private lctx: CanvasRenderingContext2D | null = null;
  private particles: { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; hue: string }[] = [];
  private interp = new Map<string, { x: number; y: number; f: number }>();
  camX = 0;
  camY = 0;
  camInit = false;
  scale = 1;
  shake = 0;
  viewW = 1280;
  viewH = 720;
  private lastFeedId = 0;
  private t0 = performance.now();
  dpr = 1;
  /** When true, world prompts are worded for tapping instead of the E key. */
  touchMode = false;
  // Camera actually used for the last frame (after clamping to the map edges).
  private viewCamX = 0;
  private viewCamY = 0;
  private viewScale = 1;

  constructor(private canvas: HTMLCanvasElement) {}

  resetCamera() {
    this.camInit = false;
    this.interp.clear();
  }

  /** World position -> CSS pixel position inside the canvas, for the last rendered frame. */
  worldToScreen(wx: number, wy: number) {
    return {
      x: (wx - this.viewCamX) * this.viewScale + this.viewW / 2,
      y: (wy - this.viewCamY) * this.viewScale + this.viewH / 2,
    };
  }

  private buildStatic() {
    const c = document.createElement("canvas");
    c.width = MAP_W * TILE;
    c.height = MAP_H * TILE;
    const g = c.getContext("2d");
    if (!g) return;

    // outer midnight border
    g.fillStyle = "#080b14";
    g.fillRect(0, 0, c.width, c.height);

    // lookup room per tile fast
    const roomGrid: (typeof ROOMS[number] | null)[] = new Array(MAP_W * MAP_H).fill(null);
    for (const r of ROOMS) {
      for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) {
          if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) roomGrid[y * MAP_W + x] = r;
        }
      }
    }

    // 1. floor & grass tiles
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const t = GRID[y * MAP_W + x];
        const px = x * TILE;
        const py = y * TILE;
        const h = hash(x, y);
        if (t === TILE_GRASS || t === TILE_BUSH) {
          const base = 0.82 + h * 0.34;
          g.fillStyle = `rgb(${Math.floor(26 * base)},${Math.floor(46 * base)},${Math.floor(35 * base)})`;
          g.fillRect(px, py, TILE, TILE);
          // garden stone walkways leading to gates & front doors
          const onSouthPath = x >= 30 && x <= 34 && y >= 39 && y <= 45;
          const onNorthPath = x >= 30 && x <= 32 && y >= 2 && y <= 5;
          const onWestPath = y >= 19 && y <= 21 && x >= 2 && x <= 5;
          const onEastPath = y >= 19 && y <= 21 && x >= 58 && x <= 61;
          if (onSouthPath || onNorthPath || onWestPath || onEastPath) {
            g.fillStyle = (x + y) % 2 === 0 ? "#363a47" : "#2f3340";
            g.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
          } else if (h > 0.35) {
            g.strokeStyle = "rgba(86,145,104,0.22)";
            g.lineWidth = 1;
            const gx = px + 6 + (h * 18);
            const gy = py + 12 + ((h * 53) % 14);
            g.beginPath();
            g.moveTo(gx, gy);
            g.lineTo(gx + 1.5, gy - 5);
            g.stroke();
          }
          continue;
        }
        if (t === TILE_VOID || t === TILE_WALL) continue;

        const room = roomGrid[y * MAP_W + x];
        const style = room ? FLOOR_STYLES[room.style] ?? FLOOR_STYLES.stone : FLOOR_STYLES.stone;
        const alt = (x + y) % 2 === 0;
        g.fillStyle = shadeColor(alt ? style[0] : style[1], 0.92 + h * 0.16);
        g.fillRect(px, py, TILE, TILE);

        // subtle surface detail by material
        if (room?.style === "wood") {
          g.fillStyle = "rgba(0,0,0,0.16)";
          g.fillRect(px, py + 10, TILE, 1);
          g.fillRect(px, py + 22, TILE, 1);
        } else if (room?.style === "tile" || room?.style === "marble") {
          g.strokeStyle = "rgba(255,255,255,0.05)";
          g.lineWidth = 1;
          g.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
        } else if (room?.style === "metal") {
          g.strokeStyle = "rgba(130,160,200,0.06)";
          g.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
        }

        if (t === TILE_DOOR) {
          g.fillStyle = "#3f3023";
          g.fillRect(px, py, TILE, TILE);
        }
      }
    }

    // 2. ornate room border trims & vault pedestal ring
    for (const r of ROOMS) {
      const rx = r.x * TILE;
      const ry = r.y * TILE;
      const rw = r.w * TILE;
      const rh = r.h * TILE;
      if (r.style === "carpet") {
        g.strokeStyle = "rgba(255,207,122,0.18)";
        g.lineWidth = 2;
        g.strokeRect(rx + 10, ry + 10, rw - 20, rh - 20);
      }
      if (r.restricted) {
        g.strokeStyle = "rgba(224,50,75,0.28)";
        g.lineWidth = 2;
        g.setLineDash([8, 6]);
        g.strokeRect(rx + 6, ry + 6, rw - 12, rh - 12);
        g.setLineDash([]);
      }
      if (r.id === "hall") {
        // grand crimson runner rug from entrance toward ballroom
        g.fillStyle = "rgba(125,36,54,0.52)";
        g.fillRect(30.5 * TILE, 35 * TILE, 3 * TILE, 4 * TILE);
        g.strokeStyle = "rgba(255,207,122,0.32)";
        g.lineWidth = 1.5;
        g.strokeRect(30.5 * TILE + 3, 35 * TILE + 2, 3 * TILE - 6, 4 * TILE - 4);
      }
    }

    // relic arcane pedestal floor sigil in vault (52, 31)
    {
      const vx = 52.5 * TILE;
      const vy = 31.5 * TILE;
      g.save();
      g.strokeStyle = "rgba(169,125,255,0.45)";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(vx, vy, 24, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = "#2b253f";
      g.beginPath();
      g.arc(vx, vy, 15, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(255,207,122,0.4)";
      g.lineWidth = 1.5;
      g.stroke();
      g.restore();
    }

    // 3. walls with 2.5D south face & ambient drop shadow
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const t = GRID[y * MAP_W + x];
        if (t !== TILE_WALL && t !== TILE_VOID) continue;
        const px = x * TILE;
        const py = y * TILE;
        const below = y + 1 < MAP_H ? GRID[(y + 1) * MAP_W + x] : TILE_WALL;
        const above = y - 1 >= 0 ? GRID[(y - 1) * MAP_W + x] : TILE_WALL;
        const openBelow = below !== TILE_WALL && below !== TILE_VOID;
        const openAbove = above !== TILE_WALL && above !== TILE_VOID;
        const isPerimeter = x < 2 || y < 2 || x > 61 || y > 45;

        if (isPerimeter) {
          g.fillStyle = "#101420";
          g.fillRect(px, py, TILE, TILE);
          if (openBelow) {
            g.fillStyle = "#242c42";
            g.fillRect(px, py + TILE - 6, TILE, 6);
          }
          continue;
        }

        // top cap of wall
        g.fillStyle = shadeColor("#1e2334", 0.92 + hash(x * 3.1, y * 1.7) * 0.16);
        g.fillRect(px, py, TILE, TILE);

        // crisp molding along exposed edges
        if (openAbove) {
          g.fillStyle = "rgba(180,195,235,0.14)";
          g.fillRect(px, py, TILE, 2);
        }
        if (openBelow) {
          g.fillStyle = "#2c334a";
          g.fillRect(px, py + TILE - 11, TILE, 9);
          g.fillStyle = "rgba(255,230,190,0.12)";
          g.fillRect(px, py + TILE - 11, TILE, 2);
          g.fillStyle = "#141824";
          g.fillRect(px, py + TILE - 2, TILE, 2);
          // drop shadow cast onto floor below
          g.fillStyle = "rgba(0,0,0,0.34)";
          g.fillRect(px, py + TILE, TILE, 7);
        }
      }
    }

    // 4. outdoor bushes (leafy clusters)
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (GRID[y * MAP_W + x] !== TILE_BUSH) continue;
        const cx = x * TILE + TILE / 2;
        const cy = y * TILE + TILE / 2;
        g.fillStyle = "rgba(0,0,0,0.35)";
        g.beginPath();
        g.ellipse(cx + 2, cy + 5, 14, 10, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#1c422c";
        g.beginPath();
        g.arc(cx - 5, cy, 9, 0, Math.PI * 2);
        g.arc(cx + 5, cy + 1, 9, 0, Math.PI * 2);
        g.arc(cx, cy - 4, 10, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#295c3e";
        g.beginPath();
        g.arc(cx - 2, cy - 5, 6, 0, Math.PI * 2);
        g.fill();
      }
    }

    // 5. subtle etched room names
    g.save();
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const r of ROOMS) {
      const cx = (r.x + r.w / 2) * TILE;
      const cy = (r.y + r.h / 2) * TILE;
      const fs = r.id === "westcorr" || r.id === "gallery" ? 10 : Math.max(11, Math.min(16, r.w * 1.1));
      g.font = `700 ${fs}px ui-sans-serif, system-ui, sans-serif`;
      g.fillStyle = r.restricted ? "rgba(240,80,105,0.26)" : "rgba(225,232,248,0.18)";
      g.fillText(r.name.toUpperCase(), cx, cy);
    }
    g.restore();

    // 6. furniture
    for (const f of FURNITURE) this.drawFurniture(g, f.tx * TILE, f.ty * TILE, f.tw * TILE, f.th * TILE, f.kind);

    // 7. hiding spot markers
    for (const hd of HIDES) {
      const x = hd.tx * TILE + TILE / 2;
      const y = hd.ty * TILE + TILE / 2;
      g.save();
      g.fillStyle = "rgba(89,227,214,0.10)";
      g.beginPath();
      g.arc(x, y, 13, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(89,227,214,0.48)";
      g.setLineDash([3, 3]);
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(x, y, 13, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = "rgba(180,248,242,0.55)";
      g.font = "700 8px ui-sans-serif, system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("HIDE", x, y);
      g.restore();
    }

    // 8. exit gates
    for (const gate of GATES) {
      const x = gate.tx * TILE + TILE / 2;
      const y = gate.ty * TILE + TILE / 2;
      g.save();
      g.fillStyle = "rgba(143,209,79,0.14)";
      g.beginPath();
      g.arc(x, y, 30, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(143,209,79,0.68)";
      g.lineWidth = 2.2;
      g.setLineDash([6, 4]);
      g.beginPath();
      g.arc(x, y, 28, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = "#b8f285";
      g.font = "700 10px ui-sans-serif, system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("EXIT GATE", x, y);
      g.restore();
    }

    this.staticCanvas = c;
  }

  private drawFurniture(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, kind: string) {
    g.save();
    g.fillStyle = "rgba(0,0,0,0.45)";
    g.fillRect(x + 3, y + 5, w, h);
    switch (kind) {
      case "shelf":
        g.fillStyle = "#5c422c";
        g.fillRect(x + 1, y + 1, w - 2, h - 2);
        g.strokeStyle = "#2b1d12";
        g.lineWidth = 1.5;
        g.strokeRect(x + 1, y + 1, w - 2, h - 2);
        // colorful book spines
        for (let i = 4; i < w - 6; i += 7) {
          g.fillStyle = i % 2 === 0 ? "rgba(215,165,90,0.35)" : "rgba(155,75,90,0.35)";
          g.fillRect(x + i, y + 4, 4, h - 8);
        }
        break;
      case "table":
      case "desk":
      case "counter":
        g.fillStyle = "#664c38";
        g.fillRect(x + 1, y + 1, w - 2, h - 2);
        g.fillStyle = "rgba(255,240,210,0.12)";
        g.fillRect(x + 2, y + 2, w - 4, 4);
        g.strokeStyle = "#2d2016";
        g.lineWidth = 1.5;
        g.strokeRect(x + 1, y + 1, w - 2, h - 2);
        break;
      case "crate":
        g.fillStyle = "#6b5332";
        g.fillRect(x + 1, y + 1, w - 2, h - 2);
        g.strokeStyle = "#332514";
        g.lineWidth = 2;
        g.strokeRect(x + 2, y + 2, w - 4, h - 4);
        g.beginPath();
        g.moveTo(x + 4, y + 4);
        g.lineTo(x + w - 4, y + h - 4);
        g.stroke();
        break;
      case "bed":
        g.fillStyle = "#5d3b59";
        g.fillRect(x + 2, y + 2, w - 4, h - 4);
        g.fillStyle = "#e6dfee";
        g.fillRect(x + 5, y + 5, w - 10, Math.min(18, h * 0.28));
        g.strokeStyle = "#2d1a2c";
        g.lineWidth = 1.5;
        g.strokeRect(x + 2, y + 2, w - 4, h - 4);
        break;
      case "machine":
        g.fillStyle = "#364056";
        g.fillRect(x + 1, y + 1, w - 2, h - 2);
        g.strokeStyle = "#19202e";
        g.lineWidth = 1.5;
        g.strokeRect(x + 1, y + 1, w - 2, h - 2);
        for (let i = 6; i < w - 6; i += 10) {
          for (let j = 6; j < h - 6; j += 10) {
            g.fillStyle = (i + j) % 20 === 0 ? "rgba(89,227,214,0.65)" : "rgba(255,207,122,0.5)";
            g.fillRect(x + i, y + j, 5, 4);
          }
        }
        break;
      case "statue": {
        const cx = x + w / 2;
        const cy = y + h / 2;
        const rad = Math.min(w, h) * 0.45;
        g.fillStyle = "#686a7c";
        g.beginPath();
        g.arc(cx, cy, rad, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = "#2c2d38";
        g.lineWidth = 2;
        g.stroke();
        g.fillStyle = "#9598b0";
        g.beginPath();
        g.arc(cx - 1, cy - 1, rad * 0.58, 0, Math.PI * 2);
        g.fill();
        break;
      }
      case "pillar":
        g.fillStyle = "#514e63";
        g.fillRect(x + 2, y + 2, w - 4, h - 4);
        g.fillStyle = "rgba(255,255,255,0.14)";
        g.fillRect(x + 2, y + 2, (w - 4) * 0.45, h - 4);
        g.strokeStyle = "#242230";
        g.lineWidth = 1.5;
        g.strokeRect(x + 2, y + 2, w - 4, h - 4);
        break;
      case "sofa":
        g.fillStyle = "#6c3952";
        g.fillRect(x + 2, y + 2, w - 4, h - 4);
        g.fillStyle = "rgba(255,220,235,0.14)";
        g.fillRect(x + 5, y + 5, w - 10, h - 10);
        g.strokeStyle = "#2e1623";
        g.lineWidth = 1.5;
        g.strokeRect(x + 2, y + 2, w - 4, h - 4);
        break;
      default:
        g.fillStyle = "#4d4d5c";
        g.fillRect(x, y, w, h);
    }
    g.restore();
  }

  resize(w: number, h: number) {
    const safeW = Math.max(1, Math.floor(w));
    const safeH = Math.max(1, Math.floor(h));
    this.viewW = safeW;
    this.viewH = safeH;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.canvas.width = Math.floor(safeW * dpr);
    this.canvas.height = Math.floor(safeH * dpr);
    this.canvas.style.width = safeW + "px";
    this.canvas.style.height = safeH + "px";
    const ctx = this.canvas.getContext("2d");
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.lightCanvas) {
      this.lightCanvas = document.createElement("canvas");
      this.lctx = this.lightCanvas.getContext("2d");
    }
    this.lightCanvas.width = safeW;
    this.lightCanvas.height = safeH;
    // keep view comfortable on desktop, tablets and phones
    this.scale = Math.max(0.75, Math.min(1.55, Math.max(safeW, safeH) / 960));
  }

  /** Renders a subtle live preview pan of Ashgrove Manor behind the lobby. */
  renderAmbient(dt: number) {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const W = this.viewW;
    const H = this.viewH;
    if (W < 2 || H < 2) return;
    if (!this.staticCanvas) this.buildStatic();
    const now = (performance.now() - this.t0) / 1000;
    const cx = (32 + Math.sin(now * 0.08) * 11) * TILE;
    const cy = (24 + Math.cos(now * 0.06) * 8) * TILE;
    const sc = this.scale * 0.9;
    ctx.save();
    ctx.fillStyle = "#05060b";
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2);
    ctx.scale(sc, sc);
    ctx.translate(-cx, -cy);
    if (this.staticCanvas) ctx.drawImage(this.staticCanvas, 0, 0);
    ctx.restore();
    ctx.fillStyle = "rgba(5, 6, 14, 0.72)";
    ctx.fillRect(0, 0, W, H);
    this.drawParticles(ctx, W, H, dt);
  }

  private smooth(id: string, tx: number, ty: number, tf: number, dt: number) {
    const prev = this.interp.get(id);
    if (!prev || Math.hypot(tx - prev.x, ty - prev.y) > 220) {
      const next = { x: tx, y: ty, f: tf };
      this.interp.set(id, next);
      return next;
    }
    const alpha = Math.min(1, dt * 14);
    prev.x += (tx - prev.x) * alpha;
    prev.y += (ty - prev.y) * alpha;
    prev.f = lerpAngle(prev.f, tf, Math.min(1, dt * 16));
    return prev;
  }

  render(snap: Snapshot, local: { x: number; y: number; facing: number; move: number }, dt: number, zoom = 1) {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const W = this.viewW;
    const H = this.viewH;
    if (W < 2 || H < 2) return;
    if (!this.staticCanvas) this.buildStatic();
    const now = (performance.now() - this.t0) / 1000;
    const scale = this.scale * zoom;

    // Ensure camera snaps on initial spawn or teleport (vents / capture)
    if (!this.camInit || Math.hypot(local.x - this.camX, local.y - this.camY) > 360) {
      this.camX = local.x;
      this.camY = local.y;
      this.camInit = true;
    } else {
      this.camX += (local.x - this.camX) * Math.min(1, dt * 10);
      this.camY += (local.y - this.camY) * Math.min(1, dt * 10);
    }

    const viewW = W / scale;
    const viewH = H / scale;
    const mapW = MAP_W * TILE;
    const mapH = MAP_H * TILE;
    const camX = viewW > mapW ? mapW / 2 : Math.max(viewW / 2, Math.min(mapW - viewW / 2, this.camX));
    const camY = viewH > mapH ? mapH / 2 : Math.max(viewH / 2, Math.min(mapH - viewH / 2, this.camY));
    this.viewCamX = camX;
    this.viewCamY = camY;
    this.viewScale = scale;

    const sh = this.shake;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.4);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.save();
    ctx.fillStyle = "#060811";
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2 + (Math.random() - 0.5) * sh * 10, H / 2 + (Math.random() - 0.5) * sh * 10);
    ctx.scale(scale, scale);
    ctx.translate(-camX, -camY);

    // 1. static map
    if (this.staticCanvas) ctx.drawImage(this.staticCanvas, 0, 0);

    // 2. noise & ability ripples on the floor
    for (const rp of snap.ripples ?? []) {
      const rad = 14 + rp.r * rp.age;
      const alpha = Math.max(0, (1 - rp.age) * (rp.kind === "pulse" || rp.kind === "alarm" ? 0.72 : 0.45));
      ctx.save();
      ctx.strokeStyle =
        rp.kind === "alarm"
          ? `rgba(224,50,75,${alpha})`
          : rp.kind === "pulse"
            ? `rgba(89,227,214,${alpha})`
            : rp.kind === "flare"
              ? `rgba(255,207,122,${alpha})`
              : rp.kind === "hiss" || rp.kind === "unsettling"
                ? `rgba(169,125,255,${alpha})`
                : `rgba(255,207,122,${alpha * 0.8})`;
      ctx.lineWidth = rp.kind === "pulse" || rp.kind === "alarm" ? 2.6 : 1.5;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. axis-aware doors
    for (const d of snap.doors) {
      ctx.save();
      ctx.translate(d.x, d.y);
      const isHoriz = d.ax === "h";
      const wood = d.locked ? "#8e2d40" : d.restricted ? "#735a2f" : "#785a3d";
      const frame = "#261d15";
      if (isHoriz) {
        // jambs on left & right
        ctx.fillStyle = frame;
        ctx.fillRect(-16, -6, 4, 12);
        ctx.fillRect(12, -6, 4, 12);
        if (d.o === 1) {
          // swung open panel
          ctx.fillStyle = wood;
          ctx.fillRect(-14, -18, 6, 18);
        } else {
          ctx.fillStyle = wood;
          ctx.fillRect(-13, -5, 26, 10);
          ctx.fillStyle = "rgba(255,235,200,0.18)";
          ctx.fillRect(-12, -4, 24, 2);
          ctx.fillStyle = d.locked ? "#ff4763" : "#ffcf7a";
          ctx.beginPath();
          ctx.arc(7, 0, d.locked ? 3 : 2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // vertical door (jambs top & bottom)
        ctx.fillStyle = frame;
        ctx.fillRect(-6, -16, 12, 4);
        ctx.fillRect(-6, 12, 12, 4);
        if (d.o === 1) {
          ctx.fillStyle = wood;
          ctx.fillRect(-18, -14, 18, 6);
        } else {
          ctx.fillStyle = wood;
          ctx.fillRect(-5, -13, 10, 26);
          ctx.fillStyle = "rgba(255,235,200,0.18)";
          ctx.fillRect(-4, -12, 2, 24);
          ctx.fillStyle = d.locked ? "#ff4763" : "#ffcf7a";
          ctx.beginPath();
          ctx.arc(0, 7, d.locked ? 3 : 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 4. lamp fixtures (visible even when snuffed)
    for (const l of snap.lights) {
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.fillStyle = l.on === 1 ? `hsla(${l.hue}, 95%, 78%, 0.92)` : "rgba(95,105,130,0.35)";
      ctx.beginPath();
      ctx.arc(0, 0, l.on === 1 ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = l.on === 1 ? `hsla(${l.hue}, 90%, 60%, 0.4)` : "rgba(20,24,36,0.5)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 5. collectible items & the Ashgrove Relic
    for (const it of snap.items) {
      const bob = Math.sin(now * 2.8 + it.x * 0.02) * 2.5;
      ctx.save();
      ctx.translate(it.x, it.y + bob);
      const glow =
        it.k === "artifact"
          ? "#b88cff"
          : it.k === "keycard"
            ? "#59e3d6"
            : it.k === "jewel"
              ? "#ffcf7a"
              : it.k === "lockpick"
                ? "#8fd14f"
                : "#dbe3f5";
      ctx.globalAlpha = 0.32 + Math.sin(now * 4) * 0.08;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, it.k === "artifact" ? 21 : 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      if (it.k === "artifact") {
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(10, 0);
        ctx.lineTo(0, 13);
        ctx.lineTo(-10, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (it.k === "keycard") {
        ctx.fillRect(-6, -9, 12, 18);
        ctx.fillStyle = "#0d1a20";
        ctx.fillRect(-4, -4, 8, 3);
      } else if (it.k === "jewel") {
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (it.k === "evidence") {
        ctx.fillStyle = "#efe6d0";
        ctx.fillRect(-7, -8, 14, 16);
        ctx.fillStyle = "#5c4a35";
        ctx.fillRect(-4, -4, 8, 2);
        ctx.fillRect(-4, 0, 8, 2);
        ctx.fillRect(-4, 4, 6, 2);
      } else {
        ctx.fillRect(-8, -2, 16, 4);
        ctx.fillRect(4, -6, 4, 8);
      }
      ctx.restore();
    }

    // 6. interactive machinery
    for (const i of snap.interactables) {
      ctx.save();
      ctx.translate(i.x, i.y);
      const disturbed = i.pos === 1;
      const disabled = i.dis === 1;
      if (disturbed) {
        ctx.save();
        ctx.globalAlpha = 0.55 + Math.sin(now * 8) * 0.25;
        ctx.strokeStyle = "#b88cff";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, 19 + Math.sin(now * 6) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      switch (i.k) {
        case "camera": {
          if (!disabled) {
            const sweep = Math.sin(now * 0.9 + i.x * 0.01) * 0.45 + Math.PI * 0.5;
            ctx.fillStyle = disturbed ? "rgba(169,125,255,0.16)" : "rgba(224,50,75,0.14)";
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, 78, sweep - 0.35, sweep + 0.35);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = disabled ? "#22252f" : "#3a4357";
          ctx.fillRect(-8, -6, 16, 12);
          ctx.fillStyle = disabled ? "#4e5263" : disturbed ? "#a97dff" : "#ff4560";
          ctx.beginPath();
          ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case "panel":
          ctx.fillStyle = "#262d3d";
          ctx.fillRect(-9, -11, 18, 22);
          ctx.strokeStyle = "#111520";
          ctx.strokeRect(-9, -11, 18, 22);
          ctx.fillStyle = disabled ? "#4e5363" : "#59e3d6";
          ctx.fillRect(-6, -7, 12, 6);
          ctx.fillStyle = disabled ? "#e0324b" : "#8fd14f";
          ctx.fillRect(-4, 3, 3, 3);
          ctx.fillRect(1, 3, 3, 3);
          break;
        case "switch":
          ctx.fillStyle = "#3a3d4d";
          ctx.fillRect(-6, -8, 12, 16);
          ctx.fillStyle = "#ffcf7a";
          ctx.fillRect(-3, -4, 6, 8);
          break;
        case "radio":
          ctx.fillStyle = "#5c4632";
          ctx.fillRect(-10, -7, 20, 14);
          ctx.fillStyle = i.s === 1 ? "#ffcf7a" : "#2e241b";
          ctx.beginPath();
          ctx.arc(4, 0, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(0,0,0,0.45)";
          ctx.fillRect(-7, -4, 7, 8);
          break;
        case "vent":
          ctx.fillStyle = "#232a36";
          ctx.fillRect(-12, -9, 24, 18);
          ctx.strokeStyle = "rgba(160,175,205,0.65)";
          ctx.lineWidth = 1.4;
          ctx.strokeRect(-12, -9, 24, 18);
          for (let k = -5; k <= 5; k += 4) {
            ctx.beginPath();
            ctx.moveTo(-9, k);
            ctx.lineTo(9, k);
            ctx.stroke();
          }
          break;
        case "fusebox":
          ctx.fillStyle = "#353c4d";
          ctx.fillRect(-11, -13, 22, 26);
          ctx.strokeStyle = "#ffcf7a";
          ctx.lineWidth = 1.2;
          ctx.strokeRect(-11, -13, 22, 26);
          ctx.fillStyle = "#ffcf7a";
          ctx.beginPath();
          ctx.moveTo(2, -7);
          ctx.lineTo(-4, 1);
          ctx.lineTo(0, 1);
          ctx.lineTo(-2, 7);
          ctx.lineTo(4, -1);
          ctx.lineTo(0, -1);
          ctx.closePath();
          ctx.fill();
          break;
        default:
          ctx.fillStyle = "rgba(139,147,173,0.45)";
          ctx.fillRect(-6, -6, 12, 12);
      }
      ctx.restore();
    }

    // 7. characters (sorted by y for depth)
    const activeIds = new Set<string>();
    const entities: Entity[] = [];
    if (snap.you && !snap.you.escaped) {
      entities.push({
        x: local.x,
        y: local.y,
        f: local.facing,
        m: local.move,
        cos: snap.you.cosmetic ?? BLANK,
        vis: 2,
        kind: "you",
        hidden: snap.you.hidden,
        stealth: snap.you.stealth,
        speed: snap.you.speed,
        captured: snap.you.captured,
        shadow: snap.you.role === "shadow",
        marked: snap.you.marked,
        relic: snap.you.carrying === "relic",
      });
    }
    for (const p of snap.players) {
      activeIds.add(p.i);
      const sm = this.smooth(p.i, p.x, p.y, p.f, dt);
      entities.push({
        x: sm.x,
        y: sm.y,
        f: sm.f,
        m: p.m,
        cos: p.c,
        vis: p.vis,
        kind: "player",
        name: p.tag,
        hidden: p.hz === 1,
        stealth: p.st === 1,
        captured: p.cap === 1,
        shadow: p.sh === 1,
        marked: p.mk === 1,
        relic: p.rel === 1,
      });
    }
    for (const n of snap.npcs) {
      activeIds.add(n.i);
      const sm = this.smooth(n.i, n.x, n.y, n.f, dt);
      entities.push({
        x: sm.x,
        y: sm.y,
        f: sm.f,
        m: n.m,
        cos: { body: (n.s * 3) % BODY_COLORS.length, hair: (n.s * 5) % HAIR_COLORS.length, hat: n.s % 2 === 0 ? 0 : (n.s % 3), accent: n.s % ACCENT_COLORS.length, mask: 0 },
        vis: n.vis,
        kind: n.k === 1 ? "guard" : "npc",
        alert: n.al,
      });
    }
    for (const key of this.interp.keys()) {
      if (!activeIds.has(key)) this.interp.delete(key);
    }

    entities.sort((a, b) => a.y - b.y);
    for (const e of entities) this.drawEntity(ctx, e, now, scale);

    // 8. smoke veil clouds
    for (const sm of snap.smokes ?? []) {
      const g = ctx.createRadialGradient(sm.x, sm.y, 12, sm.x, sm.y, sm.r);
      g.addColorStop(0, "rgba(185,198,220,0.72)");
      g.addColorStop(0.55, "rgba(110,124,150,0.48)");
      g.addColorStop(1, "rgba(40,48,65,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sm.x, sm.y, sm.r + Math.sin(now * 2 + sm.x) * 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 9. interaction target highlight ring
    if (snap.you?.nearInteract) {
      const ni = snap.you.nearInteract;
      ctx.save();
      ctx.strokeStyle = "rgba(255,207,122,0.85)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(ni.x, ni.y, 22 + Math.sin(now * 4) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // 10. dynamic atmospheric lighting pass
    this.drawLighting(ctx, snap, camX, camY, scale, W, H, now, local);

    // 11. floating ambient particles
    this.drawParticles(ctx, W, H, dt);

    // 12. crisp diegetic world-space labels (drawn over lighting so always readable)
    const toScreen = (wx: number, wy: number) => ({
      x: (wx - camX) * scale + W / 2,
      y: (wy - camY) * scale + H / 2,
    });

    if (snap.you?.nearInteract && snap.phase === "playing" && !snap.you.captured) {
      const ni = snap.you.nearInteract;
      const pt = toScreen(ni.x, ni.y - 28);
      const label = this.touchMode ? `Tap · ${ni.prompt}` : `[E] ${ni.prompt}`;
      ctx.save();
      ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
      const tw = ctx.measureText(label).width;
      const pw = tw + 16;
      const ph = 22;
      const rx = Math.max(10, Math.min(W - pw - 10, pt.x - pw / 2));
      const ry = Math.max(10, Math.min(H - ph - 10, pt.y - ph / 2));
      ctx.fillStyle = "rgba(10, 12, 22, 0.88)";
      ctx.strokeStyle = "rgba(255, 207, 122, 0.75)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(rx, ry, pw, ph, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffdf9e";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, rx + pw / 2, ry + ph / 2 + 0.5);
      ctx.restore();
    }

    // Relic carrier compass pointer to nearest exit gate
    if (snap.you?.carrying === "relic" && !snap.you.escaped && snap.phase === "playing") {
      let bestGate = GATES[0];
      let bestD = Infinity;
      for (const g of GATES) {
        const d = Math.hypot((g.tx + 0.5) * TILE - local.x, (g.ty + 0.5) * TILE - local.y);
        if (d < bestD) {
          bestD = d;
          bestGate = g;
        }
      }
      const ang = Math.atan2((bestGate.ty + 0.5) * TILE - local.y, (bestGate.tx + 0.5) * TILE - local.x);
      const me = toScreen(local.x, local.y);
      const distPx = 56;
      ctx.save();
      ctx.translate(me.x + Math.cos(ang) * distPx, me.y + Math.sin(ang) * distPx);
      ctx.rotate(ang);
      ctx.fillStyle = "#8fd14f";
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-6, -5);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 13. soft cinematic vignette
    const grd = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.38, W / 2, H / 2, Math.max(W, H) * 0.78);
    grd.addColorStop(0, "rgba(0,0,0,0)");
    grd.addColorStop(1, "rgba(2,3,9,0.50)");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);

    const latest = snap.feed[snap.feed.length - 1];
    if (latest && latest.id !== this.lastFeedId) {
      this.lastFeedId = latest.id;
      if (latest.kind === "danger" || latest.kind === "event") this.shake = 0.7;
    }
  }

  private drawEntity(ctx: CanvasRenderingContext2D, e: Entity, now: number, scale: number) {
    if (e.vis === 0 && e.kind !== "you") return;
    let alpha = e.kind === "you" ? 1 : e.vis === 2 ? 1 : 0.45;
    if (e.hidden) alpha *= e.kind === "you" ? 0.55 : 0.3;
    if (e.stealth) alpha *= e.kind === "you" ? 0.65 : 0.45;

    const walking = e.m > 0;
    const rate = e.m === 2 ? 14 : 8;
    const bob = walking ? Math.sin(now * rate + e.x * 0.01) * 1.8 : Math.sin(now * 2 + e.x * 0.01) * 0.6;
    const swing = walking ? Math.sin(now * rate + e.x * 0.01) * 4.5 : 0;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(e.x, e.y + bob);

    // ground shadow
    ctx.save();
    ctx.globalAlpha = alpha * 0.55;
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.beginPath();
    ctx.ellipse(0, 8, 12, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (e.speed) {
      ctx.strokeStyle = "rgba(89,227,214,0.75)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (e.relic) {
      ctx.fillStyle = "rgba(184,140,255,0.34)";
      ctx.beginPath();
      ctx.arc(0, 0, 19 + Math.sin(now * 5) * 2, 0, Math.PI * 2);
      ctx.fill();
    }

    const bodyCol = BODY_COLORS[e.cos.body % BODY_COLORS.length];
    const hairCol = HAIR_COLORS[e.cos.hair % HAIR_COLORS.length];
    const accentCol = ACCENT_COLORS[e.cos.accent % ACCENT_COLORS.length];

    if (e.kind === "guard") {
      ctx.save();
      ctx.rotate(e.f);
      ctx.fillStyle = "#2b3248";
      ctx.beginPath();
      ctx.ellipse(0, 0, 11.5, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffcf7a";
      ctx.fillRect(-9, -4, 18, 8);
      ctx.fillStyle = "#181d2c";
      ctx.beginPath();
      ctx.arc(1, 0, 6.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e0a53a";
      ctx.fillRect(5, -4, 4, 8);
      ctx.restore();
      if ((e.alert ?? 0) > 0.35) {
        ctx.fillStyle = (e.alert ?? 0) > 0.75 ? "#ff4560" : "#ffcf7a";
        ctx.font = "800 13px ui-sans-serif, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText((e.alert ?? 0) > 0.75 ? "!" : "?", 0, -17);
      }
    } else if (e.shadow) {
      ctx.save();
      ctx.rotate(e.f);
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 19);
      g.addColorStop(0, "rgba(22,10,48,0.96)");
      g.addColorStop(0.65, "rgba(92,48,170,0.45)");
      g.addColorStop(1, "rgba(20,10,40,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#120921";
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      // glowing twin eyes
      ctx.fillStyle = "#c9a6ff";
      ctx.beginPath();
      ctx.arc(4.5, -2.8, 1.8, 0, Math.PI * 2);
      ctx.arc(4.5, 2.8, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.rotate(e.f);
      // subtle feet swing
      ctx.fillStyle = shadeColor(bodyCol, 0.55);
      ctx.fillRect(-4 + swing * 0.5, -6, 5, 4);
      ctx.fillRect(-4 - swing * 0.5, 2, 5, 4);
      // shoulders / coat
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.ellipse(0, 0, 10.5, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // scarf / accent stripe
      ctx.fillStyle = accentCol;
      ctx.fillRect(-3, -9, 5, 18);
      // head
      ctx.fillStyle = "#d4ad88";
      ctx.beginPath();
      ctx.arc(2, 0, 6.6, 0, Math.PI * 2);
      ctx.fill();
      // hair
      ctx.fillStyle = hairCol;
      ctx.beginPath();
      ctx.arc(0.4, 0, 6.8, Math.PI * 0.45, Math.PI * 1.55);
      ctx.fill();
      const hat = HAT_KINDS[e.cos.hat % HAT_KINDS.length];
      if (hat === "cap") {
        ctx.fillStyle = shadeColor(accentCol, 0.78);
        ctx.beginPath();
        ctx.arc(1.2, 0, 6.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(6, -4.5, 5, 9);
      } else if (hat === "wide") {
        ctx.fillStyle = "#262834";
        ctx.beginPath();
        ctx.ellipse(1, 0, 10.5, 10.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(1, 0, 6.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (hat === "beanie") {
        ctx.fillStyle = shadeColor(accentCol, 0.65);
        ctx.beginPath();
        ctx.arc(1, 0, 6.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (hat === "hood") {
        ctx.fillStyle = shadeColor(bodyCol, 0.7);
        ctx.beginPath();
        ctx.arc(0, 0, 8.6, Math.PI * 0.28, Math.PI * 1.72);
        ctx.fill();
      }
      const mask = MASK_KINDS[e.cos.mask % MASK_KINDS.length];
      if (mask === "bandana") {
        ctx.fillStyle = "#963347";
        ctx.fillRect(3, -5, 4.5, 10);
      } else if (mask === "visor") {
        ctx.fillStyle = "rgba(89,227,214,0.85)";
        ctx.fillRect(5, -5, 3, 10);
      } else if (mask === "glasses") {
        ctx.strokeStyle = "#e6ebf5";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(5.5, -4.5, 2.5, 3.6);
        ctx.strokeRect(5.5, 0.9, 2.5, 3.6);
      }
      ctx.restore();
    }

    if (e.kind === "you") {
      ctx.save();
      ctx.strokeStyle = e.hidden ? "rgba(89,227,214,0.85)" : "rgba(255,207,122,0.75)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 1, 16 + Math.sin(now * 2.5) * 1.3, 0, Math.PI * 2);
      ctx.stroke();
      // small forward facing chevron
      ctx.setLineDash([]);
      ctx.rotate(e.f);
      ctx.fillStyle = "rgba(255,207,122,0.9)";
      ctx.beginPath();
      ctx.moveTo(21, 0);
      ctx.lineTo(16, -3.5);
      ctx.lineTo(16, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (e.marked) {
      ctx.save();
      ctx.strokeStyle = "#ff4560";
      ctx.lineWidth = 2;
      const r = 18 + Math.sin(now * 6) * 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (e.name && e.kind === "player" && e.vis === 2) {
      ctx.save();
      ctx.globalAlpha = 0.95;
      ctx.font = `600 ${Math.round(10.5 * Math.max(0.85, 1 / Math.max(0.8, scale)))}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = "center";
      const w = ctx.measureText(e.name).width;
      ctx.fillStyle = "rgba(6,8,16,0.78)";
      ctx.fillRect(-w / 2 - 5, -30, w + 10, 14);
      ctx.fillStyle = e.marked ? "#ff95a6" : "#edf1f9";
      ctx.fillText(e.name, 0, -20);
      ctx.restore();
    }
    if (e.captured) {
      ctx.save();
      ctx.strokeStyle = "rgba(224,50,75,0.95)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawLighting(
    ctx: CanvasRenderingContext2D,
    snap: Snapshot,
    camX: number,
    camY: number,
    scale: number,
    W: number,
    H: number,
    now: number,
    local: { x: number; y: number; facing: number },
  ) {
    const lc = this.lightCanvas;
    const lctx = this.lctx;
    if (!lc || !lctx) return;
    if (lc.width !== W || lc.height !== H) {
      lc.width = Math.max(1, W);
      lc.height = Math.max(1, H);
    }

    const isBlackout = snap.event?.id === "blackout";
    const isShadowSelf = snap.you?.role === "shadow";
    // Deep moody midnight darkness that keeps unlit walls readable
    const shadowAlpha = isBlackout ? (isShadowSelf ? 0.72 : 0.88) : isShadowSelf ? 0.56 : 0.72;

    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalCompositeOperation = "source-over";
    lctx.clearRect(0, 0, lc.width, lc.height);
    lctx.fillStyle = `rgba(5, 7, 17, ${shadowAlpha})`;
    lctx.fillRect(0, 0, lc.width, lc.height);
    lctx.globalCompositeOperation = "destination-out";

    const sx = (wx: number) => (wx - camX) * scale + W / 2;
    const sy = (wy: number) => (wy - camY) * scale + H / 2;

    for (const l of snap.lights) {
      if (l.on !== 1) continue;
      const px = sx(l.x);
      const py = sy(l.y);
      const r = l.r * 1.18 * scale * (1 + Math.sin(now * 6 + l.k * 5) * 0.015);
      if (px < -r || py < -r || px > W + r || py > H + r) continue;
      const flick = 0.88 + 0.12 * Math.sin(now * 8 + l.k * 7);
      const g = lctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(0,0,0,${1 * flick})`);
      g.addColorStop(0.5, `rgba(0,0,0,${0.72 * flick})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(px, py, r, 0, Math.PI * 2);
      lctx.fill();
    }

    // Player personal awareness pool so your immediate area is always clear
    const meX = sx(local.x);
    const meY = sy(local.y);
    const pr = (isBlackout ? 175 : isShadowSelf ? 320 : 250) * scale;
    const pg = lctx.createRadialGradient(meX, meY, 0, meX, meY, pr);
    pg.addColorStop(0, "rgba(0,0,0,0.92)");
    pg.addColorStop(0.5, "rgba(0,0,0,0.58)");
    pg.addColorStop(1, "rgba(0,0,0,0)");
    lctx.fillStyle = pg;
    lctx.beginPath();
    lctx.arc(meX, meY, pr, 0, Math.PI * 2);
    lctx.fill();

    // Flashlight cones
    const cone = (wx: number, wy: number, dir: number, strength: number) => {
      const px = sx(wx);
      const py = sy(wy);
      const len = 350 * scale;
      const g = lctx.createRadialGradient(px, py, 0, px, py, len);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(0.65, `rgba(0,0,0,${strength * 0.72})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.moveTo(px, py);
      lctx.arc(px, py, len, dir - 0.56, dir + 0.56);
      lctx.closePath();
      lctx.fill();
    };
    if (snap.you?.flashlight) cone(local.x, local.y, local.facing, 1);
    for (const p of snap.players) {
      if (p.fl === 1 && p.vis > 0) {
        const sm = this.interp.get(p.i);
        cone(sm ? sm.x : p.x, sm ? sm.y : p.y, sm ? sm.f : p.f, 0.9);
      }
    }

    // Composite carved darkness mask cleanly over the scene
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(lc, 0, 0, W, H);
    ctx.restore();

    // Warm / cyan / violet additive atmospheric light pools
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const l of snap.lights) {
      if (l.on !== 1) continue;
      const px = sx(l.x);
      const py = sy(l.y);
      const r = l.r * scale * 0.72;
      if (px < -r || py < -r || px > W + r || py > H + r) continue;
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `hsla(${l.hue}, 90%, 62%, 0.16)`);
      g.addColorStop(0.5, `hsla(${l.hue}, 80%, 50%, 0.06)`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (snap.you?.flashlight) {
      const px = sx(local.x);
      const py = sy(local.y);
      const len = 350 * scale;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, len, local.facing - 0.56, local.facing + 0.56);
      ctx.closePath();
      const g = ctx.createRadialGradient(px, py, 0, px, py, len);
      g.addColorStop(0, "rgba(255,238,195,0.22)");
      g.addColorStop(0.6, "rgba(255,220,160,0.08)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, W: number, H: number, dt: number) {
    if (this.particles.length < 75 && Math.random() < 0.6) {
      this.particles.push({
        x: Math.random() * W,
        y: Math.random() * H,
        vx: (Math.random() - 0.5) * 8,
        vy: -5 - Math.random() * 9,
        life: 0,
        max: 4 + Math.random() * 5,
        r: 0.9 + Math.random() * 1.2,
        hue:
          Math.random() > 0.72
            ? "rgba(169,125,255,0.45)"
            : Math.random() > 0.5
              ? "rgba(255,207,122,0.4)"
              : "rgba(200,207,221,0.3)",
      });
    }
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life > p.max) {
        p.life = 0;
        p.x = Math.random() * W;
        p.y = Math.random() * H;
      }
      ctx.globalAlpha = Math.sin((p.life / p.max) * Math.PI) * 0.45;
      ctx.fillStyle = p.hue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawMinimap(mctx: CanvasRenderingContext2D, snap: Snapshot, local: { x: number; y: number }, w: number, h: number) {
    const sx = w / (MAP_W * TILE);
    const sy = h / (MAP_H * TILE);
    const s = Math.min(sx, sy);
    const offX = (w - MAP_W * TILE * s) / 2;
    const offY = (h - MAP_H * TILE * s) / 2;

    mctx.clearRect(0, 0, w, h);
    mctx.fillStyle = "rgba(6,8,16,0.92)";
    mctx.fillRect(0, 0, w, h);

    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const t = GRID[y * MAP_W + x];
        if (t === TILE_WALL || t === TILE_VOID) continue;
        mctx.fillStyle = t === TILE_GRASS || t === TILE_BUSH ? "rgba(35,70,48,0.65)" : "rgba(85,98,132,0.58)";
        mctx.fillRect(offX + x * TILE * s, offY + y * TILE * s, Math.ceil(TILE * s), Math.ceil(TILE * s));
      }
    }

    // Highlight restricted Vault & Security subtly
    for (const r of ROOMS) {
      if (!r.restricted) continue;
      mctx.strokeStyle = r.id === "vault" ? "rgba(169,125,255,0.65)" : "rgba(224,50,75,0.55)";
      mctx.lineWidth = 1;
      mctx.strokeRect(offX + r.x * TILE * s, offY + r.y * TILE * s, r.w * TILE * s, r.h * TILE * s);
    }

    // Exit gates
    mctx.fillStyle = "#8fd14f";
    for (const g of GATES) {
      mctx.beginPath();
      mctx.arc(offX + (g.tx + 0.5) * TILE * s, offY + (g.ty + 0.5) * TILE * s, 2.5, 0, Math.PI * 2);
      mctx.fill();
    }

    // Lit lamps
    for (const l of snap.lights) {
      if (l.on !== 1) continue;
      mctx.fillStyle = "rgba(255,207,122,0.42)";
      mctx.fillRect(offX + l.x * s - 1, offY + l.y * s - 1, 2, 2);
    }

    // Open doors
    for (const d of snap.doors) {
      if (d.o !== 1) continue;
      mctx.fillStyle = "rgba(255,207,122,0.85)";
      mctx.fillRect(offX + d.x * s - 1, offY + d.y * s - 1, 2, 2);
    }

    // Visible NPCs
    for (const n of snap.npcs) {
      mctx.fillStyle = n.k === 1 ? "rgba(255,207,122,0.9)" : "rgba(200,207,221,0.45)";
      mctx.beginPath();
      mctx.arc(offX + n.x * s, offY + n.y * s, n.k === 1 ? 2.1 : 1.5, 0, Math.PI * 2);
      mctx.fill();
    }

    // Visible players
    for (const p of snap.players) {
      if (p.vis === 0) continue;
      mctx.fillStyle = p.mk === 1 ? "#ff4560" : p.vis === 2 ? "#ff7d5c" : "rgba(255,125,92,0.5)";
      mctx.beginPath();
      mctx.arc(offX + p.x * s, offY + p.y * s, 2.6, 0, Math.PI * 2);
      mctx.fill();
    }

    // You
    mctx.fillStyle = "#ffdf8c";
    mctx.beginPath();
    mctx.arc(offX + local.x * s, offY + local.y * s, 3.3, 0, Math.PI * 2);
    mctx.fill();

    mctx.strokeStyle = "rgba(139,147,173,0.35)";
    mctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  }
}
