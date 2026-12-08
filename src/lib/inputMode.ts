"use client";

import { useSyncExternalStore } from "react";
import type { ControlPref } from "@/lib/identity";

export type InputMode = "touch" | "keyboard";

/** Keys that only a physical keyboard produces while no text field is focused. */
const GAME_KEYS = new Set([
  "w", "a", "s", "d", "e", "q", "r", "f",
  "arrowup", "arrowdown", "arrowleft", "arrowright",
  " ", "shift", "tab", "enter", "escape",
]);

export function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
}

/** Best guess before the player has touched anything. */
export function detectInputMode(): InputMode {
  if (typeof window === "undefined") return "keyboard";
  const mq = (q: string) => typeof window.matchMedia === "function" && window.matchMedia(q).matches;
  // Phones and tablets report a coarse primary pointer.
  if (mq("(pointer: coarse)")) return "touch";
  // Touch-only devices that do not report pointer media queries reliably.
  if ((navigator.maxTouchPoints ?? 0) > 0 && !mq("(any-pointer: fine)")) return "touch";
  return "keyboard";
}

let detected: InputMode | null = null;
let attached = false;
const listeners = new Set<() => void>();

function setDetected(mode: InputMode) {
  if (detected === mode) return;
  detected = mode;
  listeners.forEach((l) => l());
}

function attach() {
  if (attached || typeof window === "undefined") return;
  attached = true;
  window.addEventListener(
    "pointerdown",
    (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.pointerType === "pen") setDetected("touch");
    },
    { capture: true, passive: true },
  );
  window.addEventListener("touchstart", () => setDetected("touch"), { capture: true, passive: true });
  window.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      // On-screen keyboards report "Unidentified" / keyCode 229 and only appear inside text fields.
      if (!e.isTrusted || e.key === "Unidentified" || e.keyCode === 229) return;
      if (isTypingTarget(e.target)) return;
      if (!GAME_KEYS.has(e.key.toLowerCase())) return;
      setDetected("keyboard");
    },
    true,
  );
}

function subscribe(listener: () => void) {
  attach();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): InputMode {
  if (detected === null) detected = detectInputMode();
  return detected;
}

const getServerSnapshot = (): InputMode => "keyboard";

/**
 * Resolves which control scheme to draw.
 *
 * In "auto" the most recently used input wins: touching the screen brings up the
 * touch controls, pressing a game key on a physical keyboard swaps to the key bar.
 * That is what lets a tablet with a keyboard attached move between the two.
 * Both input paths stay live at all times; the mode only decides what is shown.
 */
export function useInputMode(pref: ControlPref): InputMode {
  const auto = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return pref === "auto" ? auto : pref;
}
