import type { RoleId, TeamId, Cosmetic } from "./types";

export interface AbilityDef {
  id: string;
  name: string;
  key: string;
  cooldownMs: number;
  desc: string;
}

export interface RoleDef {
  id: RoleId;
  name: string;
  team: TeamId;
  blurb: string;
  winText: string;
  abilities: AbilityDef[];
  walkSpeed: number;
  sprintSpeed: number;
  noiseMul: number;
  palette: string;
  icon: string;
}

export const ROLES: Record<RoleId, RoleDef> = {
  infiltrator: {
    id: "infiltrator",
    name: "Infiltrator",
    team: "infiltrators",
    blurb:
      "You slipped in before the blackout. Steal the Ashgrove Relic, keep your head down, and get out through any gate before dawn.",
    winText: "Escape the grounds with the Relic (or complete your private objective).",
    abilities: [
      { id: "blend", name: "Blend In", key: "SPACE", cooldownMs: 14000, desc: "Fade into the crowd: greatly lowers your noise and silhouette for 9s." },
      { id: "pebble", name: "Pebble Toss", key: "Q", cooldownMs: 7000, desc: "Throw a distracting noise away from you in your facing direction." },
      { id: "lockpick", name: "Lockpick", key: "R", cooldownMs: 9000, desc: "Pick a nearby locked door without needing a keycard." },
    ],
    walkSpeed: 108,
    sprintSpeed: 196,
    noiseMul: 0.9,
    palette: "#5ad1c0",
    icon: "🕶️",
  },
  hunter: {
    id: "hunter",
    name: "Hunter",
    team: "hunters",
    blurb:
      "Ashgrove Security. Someone in this house is not a guest. Find them, detain them, keep the lights burning until dawn.",
    winText: "Detain the required intruders, or hold the grounds until dawn.",
    abilities: [
      { id: "scan", name: "Sweep Pulse", key: "SPACE", cooldownMs: 20000, desc: "Emit a pulse that briefly exposes and marks hidden figures within 9 metres." },
      { id: "mark", name: "Mark Suspect", key: "Q", cooldownMs: 8000, desc: "Tag a nearby figure. Marked suspects stay visible and can be detained with [E]." },
      { id: "illuminate", name: "Relight", key: "R", cooldownMs: 18000, desc: "Surge power to nearby dark lamps within 9 metres." },
    ],
    walkSpeed: 112,
    sprintSpeed: 190,
    noiseMul: 1.0,
    palette: "#e0a53a",
    icon: "🔎",
  },
  shadow: {
    id: "shadow",
    name: "Living Shadow",
    team: "shadows",
    blurb:
      "You were here long before the family. The Relic must not leave Ashgrove. Light is agony; darkness is home.",
    winText: "Keep the Relic inside, smother the lights, and endure until dawn.",
    abilities: [
      { id: "blackout", name: "Snuff", key: "SPACE", cooldownMs: 20000, desc: "Extinguish every light within 9 metres for 14 seconds." },
      { id: "phase", name: "Shadow Walk", key: "Q", cooldownMs: 10000, desc: "Slide silently through the dark to a shadowed spot ahead of you." },
      { id: "possess", name: "Possess", key: "R", cooldownMs: 14000, desc: "Haunt a nearby lamp, radio, camera, panel or door. It misbehaves loudly." },
    ],
    walkSpeed: 128,
    sprintSpeed: 208,
    noiseMul: 0.35,
    palette: "#a06bff",
    icon: "🌑",
  },
  impostor: {
    id: "impostor",
    name: "Impostor",
    team: "solo",
    blurb:
      "You have someone else's badge, someone else's face, and someone else's orders. Nobody in this room should trust you.",
    winText: "Complete your private objective while keeping your cover intact.",
    abilities: [
      { id: "mimic", name: "Borrowed Face", key: "SPACE", cooldownMs: 24000, desc: "Copy the appearance of the nearest figure for 22 seconds." },
      { id: "falseclue", name: "False Lead", key: "Q", cooldownMs: 14000, desc: "Plant a misleading sound and rumor elsewhere in the house." },
      { id: "fake", name: "Fake Task", key: "R", cooldownMs: 9000, desc: "Pretend to use a nearby device. Looks identical to the real thing." },
    ],
    walkSpeed: 110,
    sprintSpeed: 192,
    noiseMul: 0.95,
    palette: "#e2547a",
    icon: "🎭",
  },
  independent: {
    id: "independent",
    name: "Independent",
    team: "solo",
    blurb:
      "You are not on anybody's side. You have your own reasons for being in Ashgrove tonight, and you intend to see them through.",
    winText: "Complete your private objective. Alliances optional. Loyalty unwise.",
    abilities: [
      { id: "adrenaline", name: "Adrenaline", key: "SPACE", cooldownMs: 18000, desc: "A burst of speed and total silence for 5 seconds." },
      { id: "smoke", name: "Smoke Veil", key: "Q", cooldownMs: 16000, desc: "Drop a smoke cloud that blocks line-of-sight for 8 seconds." },
      { id: "pocket", name: "Light Fingers", key: "R", cooldownMs: 8000, desc: "Snatch an unattended item from a short distance." },
    ],
    walkSpeed: 112,
    sprintSpeed: 200,
    noiseMul: 0.85,
    palette: "#8fd14f",
    icon: "🗝️",
  },
};

export const ROLE_LIST: RoleDef[] = Object.values(ROLES);

export const HAIR_COLORS = ["#1b1b22", "#3b2a1d", "#6b4a2a", "#a8763c", "#c9c3b8", "#5b1f1f", "#243b4a"];
export const BODY_COLORS = ["#2f3550", "#413049", "#3a4a3c", "#5a3f3f", "#2c3c50", "#4d4436", "#3d3d47"];
export const ACCENT_COLORS = ["#e0a53a", "#5ad1c0", "#e2547a", "#a06bff", "#8fd14f", "#f0e6d2"];
export const HAT_KINDS = ["none", "cap", "wide", "beanie", "hood"];
export const MASK_KINDS = ["none", "bandana", "visor", "glasses"];

export function cosmeticFromSeed(seed: number): Cosmetic {
  const r = (n: number) => {
    const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return {
    body: Math.floor(r(1) * BODY_COLORS.length),
    hair: Math.floor(r(2) * HAIR_COLORS.length),
    hat: Math.floor(r(3) * HAT_KINDS.length),
    accent: Math.floor(r(4) * ACCENT_COLORS.length),
    mask: Math.floor(r(5) * MASK_KINDS.length),
  };
}

export const NPC_NAMES = [
  "Agnes", "Bram", "Cora", "Denton", "Elva", "Foster", "Greta", "Hollis", "Ivo",
  "June", "Kessler", "Lorna", "Merrick", "Nell", "Ottoline", "Pike", "Quinn", "Ruth",
  "Sable", "Tobias", "Una", "Vesper", "Wren", "Xan", "Ysolde", "Zeke",
];

// ---------------------------------------------------------------------------
// Objectives
// ---------------------------------------------------------------------------

export interface ObjectiveTemplate {
  id: string;
  title: string;
  hint: string;
  roles: RoleId[];
  /** Rough difficulty weight used for balance. */
  weight: number;
}

export const OBJECTIVES: ObjectiveTemplate[] = [
  {
    id: "steal-relic",
    title: "Steal the Ashgrove Relic",
    hint: "The Vault is in the south-east wing. A keycard, a lockpick or a vent will get you in.",
    roles: ["infiltrator", "independent", "impostor"],
    weight: 3,
  },
  {
    id: "escape-grounds",
    title: "Leave Ashgrove before dawn",
    hint: "Any of the four grounds gates counts. Getting out unseen is worth more.",
    roles: ["infiltrator", "independent", "impostor"],
    weight: 3,
  },
  {
    id: "escape-unidentified",
    title: "Escape without ever being marked",
    hint: "Never let a guard or hunter mark you. Stay out of torchlight.",
    roles: ["infiltrator", "independent", "impostor"],
    weight: 2,
  },
  {
    id: "detain-intruders",
    title: "Detain two intruders",
    hint: "Sweep, mark, and corner them. Guards will help you if you raise the alarm.",
    roles: ["hunter"],
    weight: 3,
  },
  {
    id: "hold-the-lights",
    title: "Keep the lights alive for 150 seconds",
    hint: "Protect the fuse box in the basement and the light switches in the corridors.",
    roles: ["hunter"],
    weight: 2,
  },
  {
    id: "log-the-entity",
    title: "Record three supernatural disturbances",
    hint: "Investigate possessed or flickering objects before someone else resets them.",
    roles: ["hunter"],
    weight: 2,
  },
  {
    id: "smother-lights",
    title: "Extinguish six light sources",
    hint: "Snuff, switches, sabotage. The dark is your ally.",
    roles: ["shadow"],
    weight: 3,
  },
  {
    id: "keep-relic",
    title: "Ensure the Relic never leaves Ashgrove",
    hint: "Guard the Vault. Stop any carrier at a gate. You do not need to kill anyone.",
    roles: ["shadow"],
    weight: 3,
  },
  {
    id: "haunt-objects",
    title: "Haunt four different objects",
    hint: "Possess lamps, radios, cameras and doors. Spread the wrong kind of panic.",
    roles: ["shadow"],
    weight: 2,
  },
  {
    id: "protect-guest",
    title: "Keep one civilian alive and calm",
    hint: "Scares raise their panic. Stay close, keep the lights on around them.",
    roles: ["shadow", "independent"],
    weight: 2,
  },
  {
    id: "steal-locket",
    title: "Steal the Silver Locket",
    hint: "It is hidden in the Library. Someone else may be looking for it too.",
    roles: ["independent", "impostor", "infiltrator"],
    weight: 2,
  },
  {
    id: "burn-the-notes",
    title: "Destroy the Field Notes",
    hint: "The Archive holds them. Nobody must prove what happened here.",
    roles: ["impostor", "independent"],
    weight: 2,
  },
  {
    id: "frame-someone",
    title: "Make another guest trigger an alarm",
    hint: "Lead them into a camera, or lock a door behind them.",
    roles: ["impostor"],
    weight: 3,
  },
  {
    id: "earn-trust",
    title: "Get two different players to follow you",
    hint: "Stay close to two separate guests for 15 seconds each. Charm is a weapon.",
    roles: ["impostor", "independent"],
    weight: 2,
  },
  {
    id: "survive-unseen",
    title: "Survive the night unmarked and uncaptured",
    hint: "Be boring. Be forgettable. Be somewhere else.",
    roles: ["independent", "infiltrator"],
    weight: 2,
  },
  {
    id: "escort-escape",
    title: "See one specific guest safely out of the grounds",
    hint: "They must escape, and they must still be alive when they do.",
    roles: ["independent"],
    weight: 2,
  },
  {
    id: "disable-security",
    title: "Disable three security devices",
    hint: "Panels and cameras. The house is watching; make it blind.",
    roles: ["infiltrator", "impostor", "independent"],
    weight: 2,
  },
];

export function objectivesForRole(role: RoleId): ObjectiveTemplate[] {
  return OBJECTIVES.filter((o) => o.roles.includes(role));
}

export const EMOTES = ["👋", "❓", "❗", "😏", "😱", "🙏", "👀", "💀", "🤐", "🔥"];
