/** Shared client/server wire + world types for SHADOWS. */

export type RoleId = "infiltrator" | "hunter" | "shadow" | "impostor" | "independent";
export type TeamId = "infiltrators" | "hunters" | "shadows" | "solo";
export type Phase = "lobby" | "briefing" | "playing" | "results";

export interface Cosmetic {
  body: number;
  hair: number;
  hat: number;
  accent: number;
  mask: number;
}

export interface LobbyPlayerView {
  id: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  cosmetic: Cosmetic;
  connected: boolean;
}

export interface PublicPlayerView {
  i: string;
  n: string;
  x: number;
  y: number;
  f: number; // facing radians
  m: number; // move state 0 idle 1 walk 2 run
  /** 0 invisible, 1 silhouette, 2 fully visible */
  vis: number;
  fl: 0 | 1; // flashlight on
  c: Cosmetic;
  hz: 0 | 1; // hidden in a hiding spot
  cap: 0 | 1; // captured / detained
  sh: 0 | 1; // shadow entity appearance (post-match or exposed)
  mk: 0 | 1; // marked by hunter (shown to hunters)
  st: 0 | 1; // blending / stealth active
  rel: 0 | 1; // visibly carrying the Relic
  tag?: string; // name tag shown when visible enough
}

export interface NpcView {
  i: string;
  x: number;
  y: number;
  f: number;
  m: number;
  k: 0 | 1; // 0 civilian, 1 guard
  s: number; // skin palette
  vis: number;
  al: number; // alert level 0..1
}

export interface LightView {
  i: string;
  x: number;
  y: number;
  r: number;
  on: 0 | 1;
  k: number; // flicker phase
  hue: number;
}

export interface DoorView {
  i: string;
  x: number;
  y: number;
  ax: "h" | "v";
  o: 0 | 1; // open
  locked: 0 | 1;
  restricted: 0 | 1;
}

export interface InteractableView {
  i: string;
  x: number;
  y: number;
  k: string; // kind
  s: number; // state 0/1
  pos: 0 | 1; // possessed by a shadow
  dis: 0 | 1; // disabled (camera / security panel)
}

export interface RippleView {
  x: number;
  y: number;
  r: number;
  age: number; // 0..1
  kind: string;
}

export interface SmokeView {
  x: number;
  y: number;
  r: number;
}

export interface WorldEventView {
  id: string;
  name: string;
  blurb: string;
  leftMs: number;
}

export interface ChatMsg {
  id: number;
  from: string;
  name: string;
  text: string;
  t: number;
  channel: "all" | "team" | "system";
}

export interface FeedItem {
  id: number;
  text: string;
  t: number;
  kind: "info" | "danger" | "good" | "event";
}

export interface ObjectiveView {
  id: string;
  title: string;
  hint: string;
  progress: string;
  pct: number; // 0..1
  done: boolean;
}

export interface CooldownView {
  id: string;
  readyInMs: number;
}

export interface SelfView {
  i: string;
  x: number;
  y: number;
  f: number;
  m: number;
  cosmetic: Cosmetic;
  role: RoleId;
  team: TeamId;
  coverRole: RoleId | null;
  roleName: string;
  roleBlurb: string;
  abilities: { id: string; name: string; key: string; desc: string }[];
  objective: ObjectiveView;
  noise: number;
  lit: number;
  hidden: boolean;
  stealth: boolean;
  speed: boolean;
  marked: boolean;
  suspicion: number;
  stamina: number;
  carrying: string | null;
  carryingLabel: string | null;
  captured: boolean;
  detainLeftMs: number;
  flashlight: boolean;
  cooldowns: CooldownView[];
  roomName: string;
  alive: boolean;
  escaped: boolean;
  won: boolean;
  score: number;
  nearInteract: { id: string; label: string; prompt: string; x: number; y: number } | null;
  visionRadius: number;
}

export interface ResultsPlayer {
  id: string;
  name: string;
  role: RoleId;
  roleName: string;
  objective: string;
  objectiveDone: boolean;
  won: boolean;
  escaped: boolean;
  captured: boolean;
  survived: boolean;
  stats: { captures: number; disables: number; noises: number; distance: number };
}

export interface ResultsView {
  outcome: string;
  outcomeBlurb: string;
  winnerTeams: string[];
  players: ResultsPlayer[];
  highlights: string[];
  durationSec: number;
}

export interface Snapshot {
  t: number;
  tick: number;
  /** Per-room counter, increases with every snapshot built. Lets clients drop out-of-order frames. */
  seq: number;
  phase: Phase;
  code: string;
  hostId: string;
  isPublic: boolean;
  training: boolean;
  timeLeftMs: number;
  phaseEndsMs: number;
  you: SelfView | null;
  players: PublicPlayerView[];
  npcs: NpcView[];
  lights: LightView[];
  doors: DoorView[];
  items: { i: string; x: number; y: number; k: string; taken: 0 | 1 }[];
  interactables: InteractableView[];
  ripples: RippleView[];
  smokes: SmokeView[];
  event: WorldEventView | null;
  feed: FeedItem[];
  chat: ChatMsg[];
  lobby: LobbyPlayerView[];
  alerts: { level: number; suspicionLabel: string };
  results: ResultsView | null;
  settings: { minPlayers: number; maxPlayers: number; durationSec: number; preferredRole?: RoleId | "random" };
  mapSeed: number;
}

/**
 * Sections that change rarely (lamps, doors, roster, chat...). The live stream leaves a
 * section out when it is identical to the copy that client was last sent; the client
 * keeps its previous copy. Responses to POST requests are always complete snapshots.
 */
export const SLOW_SECTIONS = [
  "lights",
  "doors",
  "interactables",
  "items",
  "lobby",
  "chat",
  "feed",
  "settings",
] as const;

type SlowSection = (typeof SLOW_SECTIONS)[number];
type StaticSelfField = "abilities" | "roleBlurb";

/** One frame of the live stream: a snapshot whose slow sections may be absent. */
export type SnapshotFrame = Omit<Snapshot, SlowSection | "you"> &
  Partial<Pick<Snapshot, SlowSection>> & {
    you: (Omit<SelfView, StaticSelfField> & Partial<Pick<SelfView, StaticSelfField>>) | null;
  };

export interface ClientInput {
  mx: number;
  my: number;
  sprint: boolean;
  facing: number;
}

export type ActionKind =
  | "interact"
  | "ability"
  | "flashlight"
  | "chat"
  | "emote"
  | "ready"
  | "start"
  | "skip"
  | "again"
  | "leave"
  | "abort"
  | "profile"
  | "settings";

export interface ClientAction {
  kind: ActionKind;
  arg?: string;
}
