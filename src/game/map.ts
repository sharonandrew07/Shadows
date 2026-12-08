/**
 * ASHGROVE MANOR - the launch map for SHADOWS.
 * Pure deterministic data shared by client + server (no randomness at import time).
 */

export const TILE = 32;
export const MAP_W = 64;
export const MAP_H = 48;

export const TILE_VOID = 0;
export const TILE_FLOOR = 1;
export const TILE_WALL = 2;
export const TILE_GRASS = 3;
export const TILE_BUSH = 4;
export const TILE_DOOR = 5;

export interface RoomDef {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style: "wood" | "carpet" | "tile" | "concrete" | "metal" | "stone" | "marble" | "grass";
  restricted?: boolean;
  ambience?: string;
}

export const ROOMS: RoomDef[] = [
  // ---- north wing ----
  { id: "library", name: "Library", x: 6, y: 6, w: 13, h: 8, style: "wood", ambience: "Dust and old paper." },
  { id: "quarters", name: "Living Quarters", x: 6, y: 15, w: 13, h: 8, style: "carpet", ambience: "Someone was sleeping here." },
  { id: "lab", name: "Laboratory", x: 25, y: 6, w: 15, h: 8, style: "tile", ambience: "Something is still warm." },
  { id: "storage", name: "Storage Room", x: 25, y: 15, w: 15, h: 8, style: "concrete", ambience: "Crates stacked to the ceiling." },
  { id: "security", name: "Security Room", x: 46, y: 6, w: 12, h: 8, style: "metal", restricted: true, ambience: "Screens glow in the dark." },
  { id: "archive", name: "Archive", x: 46, y: 15, w: 12, h: 8, style: "wood", ambience: "Filing cabinets, locked drawers." },
  // ---- corridors ----
  { id: "westcorr", name: "West Corridor", x: 20, y: 6, w: 4, h: 33, style: "stone" },
  { id: "gallery", name: "Gallery", x: 41, y: 6, w: 4, h: 33, style: "marble" },
  { id: "maincorr", name: "Main Corridor", x: 6, y: 24, w: 52, h: 3, style: "stone" },
  // ---- south wing ----
  { id: "study", name: "Study", x: 6, y: 28, w: 13, h: 6, style: "carpet", ambience: "A chess game, unfinished." },
  { id: "basement", name: "Basement", x: 6, y: 35, w: 13, h: 4, style: "concrete", ambience: "The fusebox hums down here." },
  { id: "ballroom", name: "Ballroom", x: 25, y: 28, w: 15, h: 6, style: "marble", ambience: "Chandeliers sway with no wind." },
  { id: "hall", name: "Entrance Hall", x: 25, y: 35, w: 15, h: 4, style: "marble", ambience: "The front doors are chained." },
  { id: "vault", name: "Restricted Vault", x: 46, y: 28, w: 12, h: 6, style: "metal", restricted: true, ambience: "The Ashgrove Relic rests here." },
  { id: "catacombs", name: "Hidden Passage", x: 46, y: 35, w: 12, h: 4, style: "stone", ambience: "Cold air, wet stone." },
];

export const ROOM_INDEX: Record<string, RoomDef> = Object.fromEntries(ROOMS.map((r) => [r.id, r]));

export interface DoorDef {
  id: string;
  tx: number;
  ty: number;
  axis: "h" | "v";
  label: string;
  locked?: boolean;
  restricted?: boolean;
  secret?: boolean;
}

export const DOORS: DoorDef[] = [
  { id: "d_lib_w", tx: 19, ty: 9, axis: "v", label: "Library door" },
  { id: "d_lib_q", tx: 12, ty: 14, axis: "h", label: "Library inner door" },
  { id: "d_q_w", tx: 19, ty: 18, axis: "v", label: "Quarters door" },
  { id: "d_q_m", tx: 12, ty: 23, axis: "h", label: "Quarters corridor door" },
  { id: "d_lab_w", tx: 24, ty: 9, axis: "v", label: "Laboratory door" },
  { id: "d_lab_g", tx: 40, ty: 9, axis: "v", label: "Laboratory east door" },
  { id: "d_lab_s", tx: 32, ty: 14, axis: "h", label: "Lab storage door" },
  { id: "d_s_w", tx: 24, ty: 18, axis: "v", label: "Storage door" },
  { id: "d_s_m", tx: 32, ty: 23, axis: "h", label: "Storage corridor door" },
  { id: "d_sec_g", tx: 45, ty: 9, axis: "v", label: "Security door", locked: true, restricted: true },
  { id: "d_sec_a", tx: 51, ty: 14, axis: "h", label: "Security archive door" },
  { id: "d_a_g", tx: 45, ty: 18, axis: "v", label: "Archive door" },
  { id: "d_a_m", tx: 51, ty: 23, axis: "h", label: "Archive corridor door" },
  { id: "d_st_w", tx: 19, ty: 30, axis: "v", label: "Study door" },
  { id: "d_st_b", tx: 12, ty: 34, axis: "h", label: "Basement stairs" },
  { id: "d_b_w", tx: 19, ty: 37, axis: "v", label: "Basement corridor door" },
  { id: "d_b_out", tx: 8, ty: 39, axis: "h", label: "Cellar hatch" },
  { id: "d_bal_w", tx: 24, ty: 30, axis: "v", label: "Ballroom door" },
  { id: "d_bal_m", tx: 32, ty: 27, axis: "h", label: "Ballroom corridor door" },
  { id: "d_bal_h", tx: 32, ty: 34, axis: "h", label: "Hall archway" },
  { id: "d_h_w", tx: 24, ty: 37, axis: "v", label: "Entrance side door" },
  { id: "d_h_main1", tx: 31, ty: 39, axis: "h", label: "Main entrance" },
  { id: "d_h_main2", tx: 33, ty: 39, axis: "h", label: "Main entrance" },
  { id: "d_v_g", tx: 45, ty: 30, axis: "v", label: "Vault door", locked: true, restricted: true },
  { id: "d_v_c", tx: 51, ty: 34, axis: "h", label: "Vault inner hatch", locked: true, secret: true },
  { id: "d_c_g", tx: 45, ty: 37, axis: "v", label: "Passage door" },
  { id: "d_c_out", tx: 52, ty: 39, axis: "h", label: "Passage hatch" },
  // garden access doors punched through the manor shell
  { id: "d_q_garden", tx: 5, ty: 20, axis: "v", label: "West window door" },
  { id: "d_sec_garden", tx: 58, ty: 9, axis: "v", label: "Security fire exit" },
  { id: "d_st_garden", tx: 5, ty: 30, axis: "v", label: "Study window door" },
  { id: "d_a_garden", tx: 58, ty: 20, axis: "v", label: "Archive fire exit" },
  { id: "d_lab_garden", tx: 31, ty: 5, axis: "h", label: "Lab fire exit" },
];

export interface LightDef {
  id: string;
  tx: number;
  ty: number;
  radius: number;
  hue: number;
  room: string;
  kind: "lamp" | "window" | "emergency" | "chandelier" | "screen";
}

export const LIGHTS: LightDef[] = [
  // library
  { id: "l_lib1", tx: 9, ty: 8, radius: 170, hue: 34, room: "library", kind: "lamp" },
  { id: "l_lib2", tx: 15, ty: 11, radius: 170, hue: 34, room: "library", kind: "lamp" },
  { id: "l_libw", tx: 7, ty: 7, radius: 120, hue: 45, room: "library", kind: "window" },
  // quarters
  { id: "l_q1", tx: 10, ty: 17, radius: 165, hue: 30, room: "quarters", kind: "lamp" },
  { id: "l_q2", tx: 16, ty: 20, radius: 165, hue: 30, room: "quarters", kind: "lamp" },
  // lab
  { id: "l_lab1", tx: 30, ty: 8, radius: 200, hue: 185, room: "lab", kind: "lamp" },
  { id: "l_lab2", tx: 37, ty: 11, radius: 180, hue: 185, room: "lab", kind: "lamp" },
  { id: "l_lab3", tx: 26, ty: 12, radius: 140, hue: 190, room: "lab", kind: "screen" },
  // storage
  { id: "l_st1", tx: 30, ty: 17, radius: 150, hue: 40, room: "storage", kind: "lamp" },
  { id: "l_st2", tx: 37, ty: 20, radius: 130, hue: 40, room: "storage", kind: "lamp" },
  // security
  { id: "l_sec1", tx: 50, ty: 8, radius: 165, hue: 200, room: "security", kind: "screen" },
  { id: "l_sec2", tx: 54, ty: 12, radius: 150, hue: 200, room: "security", kind: "emergency" },
  // archive
  { id: "l_ar1", tx: 50, ty: 17, radius: 155, hue: 33, room: "archive", kind: "lamp" },
  { id: "l_ar2", tx: 54, ty: 20, radius: 155, hue: 33, room: "archive", kind: "lamp" },
  // corridors
  { id: "l_wc1", tx: 21, ty: 8, radius: 130, hue: 28, room: "westcorr", kind: "lamp" },
  { id: "l_wc2", tx: 21, ty: 17, radius: 130, hue: 28, room: "westcorr", kind: "lamp" },
  { id: "l_wc3", tx: 21, ty: 26, radius: 130, hue: 28, room: "westcorr", kind: "lamp" },
  { id: "l_wc4", tx: 21, ty: 34, radius: 130, hue: 28, room: "westcorr", kind: "lamp" },
  { id: "l_ga1", tx: 42, ty: 8, radius: 130, hue: 30, room: "gallery", kind: "chandelier" },
  { id: "l_ga2", tx: 42, ty: 17, radius: 130, hue: 30, room: "gallery", kind: "chandelier" },
  { id: "l_ga3", tx: 42, ty: 26, radius: 130, hue: 30, room: "gallery", kind: "chandelier" },
  { id: "l_ga4", tx: 42, ty: 34, radius: 130, hue: 30, room: "gallery", kind: "chandelier" },
  { id: "l_mc1", tx: 12, ty: 25, radius: 140, hue: 26, room: "maincorr", kind: "lamp" },
  { id: "l_mc2", tx: 28, ty: 25, radius: 140, hue: 26, room: "maincorr", kind: "lamp" },
  { id: "l_mc3", tx: 44, ty: 25, radius: 140, hue: 26, room: "maincorr", kind: "lamp" },
  { id: "l_mc4", tx: 55, ty: 25, radius: 140, hue: 26, room: "maincorr", kind: "lamp" },
  // study / basement
  { id: "l_stu1", tx: 10, ty: 30, radius: 160, hue: 32, room: "study", kind: "lamp" },
  { id: "l_stu2", tx: 16, ty: 32, radius: 150, hue: 32, room: "study", kind: "lamp" },
  { id: "l_base1", tx: 10, ty: 36, radius: 140, hue: 18, room: "basement", kind: "emergency" },
  { id: "l_base2", tx: 15, ty: 38, radius: 120, hue: 18, room: "basement", kind: "emergency" },
  // ballroom / hall
  { id: "l_bal1", tx: 29, ty: 30, radius: 210, hue: 44, room: "ballroom", kind: "chandelier" },
  { id: "l_bal2", tx: 37, ty: 32, radius: 200, hue: 44, room: "ballroom", kind: "chandelier" },
  { id: "l_hall1", tx: 28, ty: 36, radius: 170, hue: 38, room: "hall", kind: "chandelier" },
  { id: "l_hall2", tx: 37, ty: 38, radius: 170, hue: 38, room: "hall", kind: "chandelier" },
  // vault / catacombs
  { id: "l_v1", tx: 50, ty: 30, radius: 190, hue: 275, room: "vault", kind: "lamp" },
  { id: "l_v2", tx: 55, ty: 32, radius: 165, hue: 275, room: "vault", kind: "emergency" },
  { id: "l_c1", tx: 50, ty: 36, radius: 155, hue: 190, room: "catacombs", kind: "emergency" },
  { id: "l_c2", tx: 55, ty: 38, radius: 145, hue: 190, room: "catacombs", kind: "emergency" },
  // outdoor streetlights & gate lanterns
  { id: "l_out_s1", tx: 29, ty: 41, radius: 160, hue: 36, room: "grounds", kind: "lamp" },
  { id: "l_out_s2", tx: 35, ty: 41, radius: 160, hue: 36, room: "grounds", kind: "lamp" },
  { id: "l_out_n", tx: 31, ty: 3, radius: 150, hue: 120, room: "grounds", kind: "lamp" },
  { id: "l_out_w", tx: 3, ty: 20, radius: 150, hue: 120, room: "grounds", kind: "lamp" },
  { id: "l_out_e", tx: 60, ty: 20, radius: 150, hue: 120, room: "grounds", kind: "lamp" },
  { id: "l_out_sg", tx: 32, ty: 44, radius: 150, hue: 120, room: "grounds", kind: "lamp" },
];

export interface FurnDef {
  id: string;
  room: string;
  tx: number;
  ty: number;
  tw: number;
  th: number;
  kind: "table" | "shelf" | "crate" | "bed" | "machine" | "statue" | "sofa" | "desk" | "pillar" | "counter";
}

export const FURNITURE: FurnDef[] = [
  // library - shelves along the top wall
  { id: "f_lib1", room: "library", tx: 7, ty: 6, tw: 4, th: 1, kind: "shelf" },
  { id: "f_lib2", room: "library", tx: 12, ty: 6, tw: 4, th: 1, kind: "shelf" },
  { id: "f_lib3", room: "library", tx: 6, ty: 10, tw: 1, th: 3, kind: "shelf" },
  { id: "f_lib4", room: "library", tx: 17, ty: 9, tw: 1, th: 3, kind: "shelf" },
  { id: "f_lib5", room: "library", tx: 10, ty: 11, tw: 3, th: 2, kind: "table" },
  // quarters - beds
  { id: "f_q1", room: "quarters", tx: 7, ty: 16, tw: 2, th: 3, kind: "bed" },
  { id: "f_q2", room: "quarters", tx: 7, ty: 20, tw: 2, th: 3, kind: "bed" },
  { id: "f_q3", room: "quarters", tx: 15, ty: 16, tw: 3, th: 1, kind: "sofa" },
  { id: "f_q4", room: "quarters", tx: 15, ty: 21, tw: 3, th: 1, kind: "desk" },
  // laboratory
  { id: "f_lab1", room: "lab", tx: 26, ty: 7, tw: 4, th: 2, kind: "counter" },
  { id: "f_lab2", room: "lab", tx: 35, ty: 7, tw: 4, th: 2, kind: "counter" },
  { id: "f_lab3", room: "lab", tx: 30, ty: 10, tw: 2, th: 2, kind: "machine" },
  { id: "f_lab4", room: "lab", tx: 26, ty: 12, tw: 2, th: 1, kind: "table" },
  { id: "f_lab5", room: "lab", tx: 37, ty: 11, tw: 2, th: 2, kind: "machine" },
  // storage
  { id: "f_s1", room: "storage", tx: 26, ty: 16, tw: 3, th: 2, kind: "crate" },
  { id: "f_s2", room: "storage", tx: 30, ty: 16, tw: 3, th: 2, kind: "crate" },
  { id: "f_s3", room: "storage", tx: 26, ty: 20, tw: 2, th: 2, kind: "crate" },
  { id: "f_s4", room: "storage", tx: 34, ty: 18, tw: 3, th: 2, kind: "shelf" },
  { id: "f_s5", room: "storage", tx: 38, ty: 18, tw: 2, th: 2, kind: "crate" },
  // security
  { id: "f_sec1", room: "security", tx: 47, ty: 7, tw: 4, th: 2, kind: "desk" },
  { id: "f_sec2", room: "security", tx: 53, ty: 7, tw: 4, th: 2, kind: "machine" },
  { id: "f_sec3", room: "security", tx: 47, ty: 12, tw: 3, th: 1, kind: "counter" },
  // archive
  { id: "f_ar1", room: "archive", tx: 47, ty: 16, tw: 1, th: 4, kind: "shelf" },
  { id: "f_ar2", room: "archive", tx: 50, ty: 16, tw: 1, th: 4, kind: "shelf" },
  { id: "f_ar3", room: "archive", tx: 53, ty: 16, tw: 1, th: 4, kind: "shelf" },
  { id: "f_ar4", room: "archive", tx: 56, ty: 16, tw: 1, th: 4, kind: "shelf" },
  // study
  { id: "f_stu1", room: "study", tx: 8, ty: 29, tw: 3, th: 2, kind: "desk" },
  { id: "f_stu2", room: "study", tx: 15, ty: 29, tw: 2, th: 3, kind: "shelf" },
  { id: "f_stu3", room: "study", tx: 11, ty: 32, tw: 3, th: 1, kind: "sofa" },
  // basement
  { id: "f_b1", room: "basement", tx: 8, ty: 36, tw: 3, th: 2, kind: "machine" },
  { id: "f_b2", room: "basement", tx: 16, ty: 36, tw: 2, th: 2, kind: "crate" },
  // ballroom
  { id: "f_bal1", room: "ballroom", tx: 27, ty: 29, tw: 1, th: 2, kind: "pillar" },
  { id: "f_bal2", room: "ballroom", tx: 37, ty: 29, tw: 1, th: 2, kind: "pillar" },
  { id: "f_bal3", room: "ballroom", tx: 32, ty: 30, tw: 2, th: 2, kind: "statue" },
  { id: "f_bal4", room: "ballroom", tx: 26, ty: 33, tw: 3, th: 1, kind: "sofa" },
  { id: "f_bal5", room: "ballroom", tx: 36, ty: 33, tw: 3, th: 1, kind: "sofa" },
  // hall
  { id: "f_h1", room: "hall", tx: 26, ty: 36, tw: 1, th: 2, kind: "statue" },
  { id: "f_h2", room: "hall", tx: 38, ty: 36, tw: 1, th: 2, kind: "statue" },
  { id: "f_h3", room: "hall", tx: 28, ty: 35, tw: 2, th: 1, kind: "counter" },
  // vault
  { id: "f_v1", room: "vault", tx: 56, ty: 32, tw: 2, th: 2, kind: "statue" },
  { id: "f_v2", room: "vault", tx: 47, ty: 29, tw: 2, th: 2, kind: "machine" },
  { id: "f_v3", room: "vault", tx: 56, ty: 29, tw: 2, th: 2, kind: "crate" },
  // catacombs
  { id: "f_c1", room: "catacombs", tx: 47, ty: 36, tw: 1, th: 3, kind: "pillar" },
  { id: "f_c2", room: "catacombs", tx: 51, ty: 36, tw: 2, th: 2, kind: "crate" },
  { id: "f_c3", room: "catacombs", tx: 55, ty: 37, tw: 2, th: 2, kind: "crate" },
];

export interface HideDef {
  id: string;
  tx: number;
  ty: number;
  room: string;
  kind: "closet" | "crate" | "bush" | "curtain" | "under";
}

export const HIDES: HideDef[] = [
  { id: "h_lib1", tx: 6, ty: 13, room: "library", kind: "closet" },
  { id: "h_lib2", tx: 18, ty: 6, room: "library", kind: "closet" },
  { id: "h_q1", tx: 18, ty: 16, room: "quarters", kind: "closet" },
  { id: "h_q2", tx: 18, ty: 21, room: "quarters", kind: "under" },
  { id: "h_lab1", tx: 39, ty: 13, room: "lab", kind: "under" },
  { id: "h_lab2", tx: 25, ty: 13, room: "lab", kind: "closet" },
  { id: "h_s1", tx: 39, ty: 22, room: "storage", kind: "crate" },
  { id: "h_s2", tx: 26, ty: 19, room: "storage", kind: "crate" },
  { id: "h_sec1", tx: 57, ty: 12, room: "security", kind: "under" },
  { id: "h_sec2", tx: 47, ty: 10, room: "security", kind: "closet" },
  { id: "h_ar1", tx: 56, ty: 22, room: "archive", kind: "closet" },
  { id: "h_ar2", tx: 48, ty: 20, room: "archive", kind: "under" },
  { id: "h_stu1", tx: 18, ty: 28, room: "study", kind: "curtain" },
  { id: "h_stu2", tx: 6, ty: 33, room: "study", kind: "under" },
  { id: "h_b1", tx: 18, ty: 38, room: "basement", kind: "crate" },
  { id: "h_bal1", tx: 25, ty: 28, room: "ballroom", kind: "curtain" },
  { id: "h_bal2", tx: 39, ty: 28, room: "ballroom", kind: "curtain" },
  { id: "h_h1", tx: 25, ty: 38, room: "hall", kind: "curtain" },
  { id: "h_h2", tx: 39, ty: 35, room: "hall", kind: "under" },
  { id: "h_v1", tx: 54, ty: 33, room: "vault", kind: "crate" },
  { id: "h_v2", tx: 46, ty: 33, room: "vault", kind: "under" },
  { id: "h_c1", tx: 50, ty: 38, room: "catacombs", kind: "crate" },
  { id: "h_c2", tx: 46, ty: 38, room: "catacombs", kind: "crate" },
];

export interface InterDef {
  id: string;
  kind: string;
  tx: number;
  ty: number;
  room: string;
  label: string;
}

export const INTERACTABLES: InterDef[] = [
  { id: "i_artifact", kind: "artifact", tx: 52, ty: 31, room: "vault", label: "Ashgrove Relic" },
  { id: "i_pedestal", kind: "pedestal", tx: 52, ty: 30, room: "vault", label: "Relic Pedestal" },
  { id: "i_keycard", kind: "keycard", tx: 55, ty: 8, room: "security", label: "Vault Keycard" },
  { id: "i_lockpick", kind: "lockpick", tx: 27, ty: 21, room: "storage", label: "Lockpick Set" },
  { id: "i_evidence", kind: "evidence", tx: 49, ty: 18, room: "archive", label: "Field Notes" },
  { id: "i_jewel", kind: "jewel", tx: 11, ty: 12, room: "library", label: "Silver Locket" },
  { id: "i_fuse", kind: "fusebox", tx: 12, ty: 37, room: "basement", label: "Fuse Box" },
  { id: "i_panel1", kind: "panel", tx: 48, ty: 6, room: "security", label: "Security Panel A" },
  { id: "i_panel2", kind: "panel", tx: 34, ty: 6, room: "lab", label: "Security Panel B" },
  { id: "i_panel3", kind: "panel", tx: 52, ty: 6, room: "security", label: "Security Panel C" },
  { id: "i_cam1", kind: "camera", tx: 21, ty: 6, room: "westcorr", label: "Corridor Camera" },
  { id: "i_cam2", kind: "camera", tx: 42, ty: 6, room: "gallery", label: "Gallery Camera" },
  { id: "i_cam3", kind: "camera", tx: 6, ty: 24, room: "maincorr", label: "West Camera" },
  { id: "i_cam4", kind: "camera", tx: 57, ty: 24, room: "maincorr", label: "East Camera" },
  { id: "i_radio1", kind: "radio", tx: 16, ty: 17, room: "quarters", label: "Old Radio" },
  { id: "i_radio2", kind: "radio", tx: 37, ty: 36, room: "hall", label: "Hall Radio" },
  { id: "i_switch1", kind: "switch", tx: 20, ty: 12, room: "westcorr", label: "West Light Switch" },
  { id: "i_switch2", kind: "switch", tx: 44, ty: 12, room: "gallery", label: "Gallery Light Switch" },
  { id: "i_switch3", kind: "switch", tx: 16, ty: 24, room: "maincorr", label: "Main Light Switch" },
  { id: "i_vent1", kind: "vent", tx: 39, ty: 15, room: "storage", label: "Storage Vent" },
  { id: "i_vent2", kind: "vent", tx: 46, ty: 29, room: "vault", label: "Vault Vent" },
  { id: "i_vent3", kind: "vent", tx: 18, ty: 15, room: "quarters", label: "Quarters Vent" },
  { id: "i_vent4", kind: "vent", tx: 57, ty: 35, room: "catacombs", label: "Passage Vent" },
  { id: "i_vent5", kind: "vent", tx: 57, ty: 6, room: "security", label: "Security Vent" },
];

export const VENT_LINKS: Record<string, string> = {
  i_vent1: "i_vent2",
  i_vent2: "i_vent1",
  i_vent3: "i_vent4",
  i_vent4: "i_vent3",
  i_vent5: "i_vent1",
};

/** Escape gates out in the grounds. */
export const GATES: { id: string; tx: number; ty: number; label: string }[] = [
  { id: "g_north", tx: 31, ty: 3, label: "North Gate" },
  { id: "g_west", tx: 3, ty: 20, label: "West Gate" },
  { id: "g_east", tx: 60, ty: 20, label: "East Gate" },
  { id: "g_south", tx: 32, ty: 44, label: "South Gate" },
];

/** Guard patrol loops (tile waypoints). */
export const PATROLS: { id: string; name: string; loop: [number, number][] }[] = [
  {
    id: "p_west",
    name: "Patrol Ashwood",
    loop: [
      [21, 8],
      [21, 20],
      [12, 25],
      [12, 17],
      [11, 31],
      [21, 34],
      [21, 25],
      [30, 25],
    ],
  },
  {
    id: "p_east",
    name: "Patrol Brightwell",
    loop: [
      [42, 8],
      [42, 20],
      [55, 25],
      [42, 30],
      [42, 36],
      [53, 37],
      [42, 25],
      [30, 25],
    ],
  },
  {
    id: "p_main",
    name: "Patrol Corvin",
    loop: [
      [8, 25],
      [30, 25],
      [50, 25],
      [55, 12],
      [33, 12],
      [13, 10],
      [30, 25],
      [31, 36],
    ],
  },
  {
    id: "p_grounds",
    name: "Groundskeeper",
    loop: [
      [31, 42],
      [8, 43],
      [3, 30],
      [3, 10],
      [30, 3],
      [55, 3],
      [60, 12],
      [60, 36],
      [52, 43],
    ],
  },
];

/** Civilian idle waypoints (room anchors, picked at random by the AI). */
export const CIVILIAN_SPOTS: [number, number][] = [
  [10, 10], [15, 12], [30, 9], [36, 12], [50, 10], [54, 18],
  [10, 18], [16, 20], [30, 18], [36, 20], [50, 21], [54, 21],
  [11, 31], [15, 32], [12, 36], [14, 37], [30, 30], [37, 31],
  [31, 37], [36, 37], [50, 30], [55, 32], [50, 37], [54, 36],
  [21, 12], [21, 30], [42, 12], [42, 30], [30, 25], [46, 25],
];

// ---------------------------------------------------------------------------
// Grid construction
// ---------------------------------------------------------------------------

function buildGrid(): Uint8Array {
  const g = new Uint8Array(MAP_W * MAP_H);
  const set = (x: number, y: number, v: number) => {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return;
    g[y * MAP_W + x] = v;
  };
  // 1. start with everything solid
  g.fill(TILE_WALL);
  // 2. carve the grounds (garden ring)
  for (let y = 2; y <= 45; y++) for (let x = 2; x <= 61; x++) set(x, y, TILE_GRASS);
  // 3. manor shell becomes solid again (y=5..39 encloses south exterior wall cleanly)
  for (let y = 5; y <= 39; y++) for (let x = 5; x <= 58; x++) set(x, y, TILE_WALL);
  // 4. carve rooms + corridors
  for (const r of ROOMS) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) set(x, y, TILE_FLOOR);
    }
  }
  // 5. doors
  for (const d of DOORS) set(d.tx, d.ty, TILE_DOOR);
  // 6. decorative outdoor bushes (block sight, not movement)
  const bushes: [number, number][] = [
    [6, 43], [7, 43], [8, 42], [12, 44], [13, 43], [20, 42], [21, 43],
    [40, 43], [41, 42], [46, 44], [50, 43], [55, 42], [56, 43],
    [3, 8], [3, 9], [3, 26], [3, 27], [3, 40], [59, 8], [60, 9], [59, 26],
    [60, 27], [59, 40], [8, 3], [9, 3], [26, 3], [27, 3], [40, 3], [41, 3],
    [52, 3], [53, 3], [14, 41], [15, 41], [34, 41], [35, 41], [48, 41],
  ];
  for (const [x, y] of bushes) set(x, y, TILE_BUSH);
  return g;
}

export const GRID: Uint8Array = buildGrid();

export function tileAt(tx: number, ty: number): number {
  if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return TILE_WALL;
  return GRID[ty * MAP_W + tx];
}

/** Furniture footprints in world pixels; solid for players. */
export const COLLIDERS: { x: number; y: number; w: number; h: number }[] = FURNITURE.map((f) => ({
  x: f.tx * TILE,
  y: f.ty * TILE,
  w: f.tw * TILE,
  h: f.th * TILE,
}));

/** Tiles occupied by furniture (used for NPC pathing so AI never walks through tables). */
export const FURN_TILES: Set<number> = (() => {
  const s = new Set<number>();
  for (const f of FURNITURE) {
    for (let y = f.ty; y < f.ty + f.th; y++) {
      for (let x = f.tx; x < f.tx + f.tw; x++) s.add(y * MAP_W + x);
    }
  }
  return s;
})();

export function roomAtWorld(x: number, y: number): string {
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  for (const r of ROOMS) {
    if (tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h) return r.id;
  }
  return "grounds";
}

export const SPAWN_POINTS: [number, number][] = [
  [31, 37], [33, 37], [29, 37], [35, 36], [28, 37], [36, 37],
  [31, 25], [28, 25], [34, 25], [21, 25], [42, 25], [46, 25],
];

export const PLAYER_RADIUS = 10;

export function collidesWorld(
  x: number,
  y: number,
  isDoorClosed: (tx: number, ty: number) => boolean,
  r = PLAYER_RADIUS,
): boolean {
  const inset = r - 1;
  const pts: [number, number][] = [
    [x - inset, y - inset],
    [x + inset, y - inset],
    [x - inset, y + inset],
    [x + inset, y + inset],
  ];
  for (const [px, py] of pts) {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    const t = tileAt(tx, ty);
    if (t === TILE_WALL || t === TILE_VOID) return true;
    if (t === TILE_DOOR && isDoorClosed(tx, ty)) return true;
  }
  for (const c of COLLIDERS) {
    if (x > c.x - r && x < c.x + c.w + r && y > c.y - r && y < c.y + c.h + r) {
      return true;
    }
  }
  return false;
}
