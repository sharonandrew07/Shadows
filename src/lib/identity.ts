"use client";

import type { Cosmetic } from "@/game/types";

const KEY = "shadows.identity.v1";
const PREFS = "shadows.prefs.v1";

export interface Identity {
  playerId: string;
  token: string;
  name: string;
  cosmetic: Cosmetic;
}

function rid(prefix: string) {
  return prefix + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 8);
}

const DEFAULT_COSMETIC: Cosmetic = { body: 0, hair: 0, hat: 0, accent: 0, mask: 0 };

export function loadIdentity(): Identity {
  if (typeof window === "undefined") {
    return { playerId: "srv", token: "srv", name: "Guest", cosmetic: DEFAULT_COSMETIC };
  }
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Identity;
      if (parsed.playerId && parsed.token) return parsed;
    }
  } catch {
    /* ignore */
  }
  const fresh: Identity = {
    playerId: rid("p_"),
    token: rid("t_"),
    name: "Guest " + Math.floor(100 + Math.random() * 899),
    cosmetic: {
      body: Math.floor(Math.random() * 7),
      hair: Math.floor(Math.random() * 7),
      hat: Math.floor(Math.random() * 5),
      accent: Math.floor(Math.random() * 6),
      mask: Math.floor(Math.random() * 4),
    },
  };
  saveIdentity(fresh);
  return fresh;
}

export function saveIdentity(id: Identity) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(id));
  } catch {
    /* ignore */
  }
}

/** How on-screen controls are chosen: detected from the last input used, or forced. */
export type ControlPref = "auto" | "touch" | "keyboard";

export interface Prefs {
  volume: number;
  muted: boolean;
  showMinimap: boolean;
  showNames: boolean;
  controls: ControlPref;
}

export const DEFAULT_PREFS: Prefs = {
  volume: 0.6,
  muted: false,
  showMinimap: true,
  showNames: true,
  controls: "auto",
};

export function loadPrefs(): Prefs {
  if (typeof window === "undefined") return { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(PREFS);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Prefs>;
      const merged: Prefs = { ...DEFAULT_PREFS, ...parsed };
      if (merged.controls !== "auto" && merged.controls !== "touch" && merged.controls !== "keyboard") {
        merged.controls = "auto";
      }
      return merged;
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_PREFS };
}

export function savePrefs(p: Prefs) {
  try {
    window.localStorage.setItem(PREFS, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
