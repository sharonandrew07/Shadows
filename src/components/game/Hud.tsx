"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { ClientAction, SelfView, Snapshot } from "@/game/types";
import { ROLES, EMOTES } from "@/game/roles";
import type { ControlPref, Prefs } from "@/lib/identity";
import { useMediaQuery } from "@/lib/store";

export interface HudProps {
  snap: Snapshot;
  timeLabel: string;
  toast: string | null;
  tab: "none" | "objectives" | "chat" | "settings";
  setTab: (t: "none" | "objectives" | "chat" | "settings") => void;
  chatText: string;
  setChatText: (t: string) => void;
  sendChat: (t: string) => void;
  chatLog: Snapshot["chat"];
  prefs: Prefs;
  updatePrefs: (p: Partial<Prefs>) => void;
  /** True when on-screen touch controls should be shown instead of the key bar. */
  touch: boolean;
  /** Locally predicted flashlight state, so the torch button reacts on the same frame. */
  flashlight: boolean;
  onAction: (a: ClientAction) => void;
  onLeave: () => void;
  miniRef: RefObject<HTMLCanvasElement | null>;
  onStick: (x: number, y: number, active: boolean) => void;
  onSprint: (v: boolean) => void;
  briefing: boolean;
}

/** Icon + short label for each ability on the round touch buttons. */
const ABILITY_TOUCH: Record<string, [string, string]> = {
  blend: ["👥", "Blend"],
  pebble: ["🔊", "Pebble"],
  lockpick: ["🔓", "Pick"],
  scan: ["📡", "Sweep"],
  mark: ["🎯", "Mark"],
  illuminate: ["💡", "Relight"],
  blackout: ["🌑", "Snuff"],
  phase: ["👣", "Walk"],
  possess: ["👻", "Possess"],
  mimic: ["🎭", "Mimic"],
  falseclue: ["❓", "Lead"],
  fake: ["🔧", "Fake"],
  adrenaline: ["⚡", "Rush"],
  smoke: ["💨", "Smoke"],
  pocket: ["✋", "Snatch"],
};

const CONTROL_OPTIONS: { id: ControlPref; label: string }[] = [
  { id: "auto", label: "Auto-detect" },
  { id: "touch", label: "Touch" },
  { id: "keyboard", label: "Keyboard" },
];

function Meter({ value, color, label }: { value: number; color: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-[9px] uppercase tracking-[0.18em] text-ash">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/60">
        <div
          className="h-full rounded-full transition-all duration-150"
          style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, background: color }}
        />
      </div>
    </div>
  );
}

function MiniMeter({ value, color, label }: { value: number; color: string; label: string }) {
  return (
    <div>
      <div className="mb-0.5 text-[7px] uppercase tracking-[0.16em] text-ash">{label}</div>
      <div className="h-1 overflow-hidden rounded-full bg-black/60">
        <div
          className="h-full rounded-full transition-all duration-150"
          style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, background: color }}
        />
      </div>
    </div>
  );
}

function TouchButton({
  icon,
  label,
  aria,
  size,
  tone = "default",
  dim = false,
  cooldownSec = 0,
  onPress,
}: {
  icon?: string;
  label: string;
  aria: string;
  size: string;
  tone?: "default" | "primary";
  dim?: boolean;
  cooldownSec?: number;
  onPress: () => void;
}) {
  const blocked = cooldownSec > 0;
  return (
    <button
      type="button"
      aria-label={aria}
      // pointerdown (not click) so a button responds instantly while another finger holds the stick
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!blocked) onPress();
      }}
      className={`touch-ctl relative flex shrink-0 flex-col items-center justify-center overflow-hidden rounded-full ${size} ${
        tone === "primary" ? "btn-primary" : "btn-shadow"
      } ${dim || blocked ? "opacity-45" : ""}`}
    >
      {icon && <span className="text-lg leading-none">{icon}</span>}
      <span className="mt-0.5 line-clamp-2 max-w-full px-1.5 text-center text-[8px] font-medium uppercase leading-[1.1] tracking-wide text-[#e6ebf5]">
        {label}
      </span>
      {blocked && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/70 text-base tabular-nums text-lantern">
          {cooldownSec}
        </span>
      )}
    </button>
  );
}

/**
 * Touch scheme: a floating thumb-stick (press anywhere on the left side and drag)
 * plus a thumb cluster on the right. Built on Pointer Events so several fingers
 * work at once, and mounted only while touch mode is active.
 */
function TouchControls({
  you,
  flashlight,
  compact,
  onStick,
  onSprint,
  onAction,
}: {
  you: SelfView;
  flashlight: boolean;
  compact: boolean;
  onStick: (x: number, y: number, active: boolean) => void;
  onSprint: (v: boolean) => void;
  onAction: (a: ClientAction) => void;
}) {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const [running, setRunning] = useState(false);

  // Leaving touch mode must never leave the player sprinting or drifting.
  useEffect(
    () => () => {
      onSprint(false);
      onStick(0, 0, false);
    },
    [onSprint, onStick],
  );

  useEffect(() => {
    const zone = zoneRef.current;
    const base = baseRef.current;
    const knob = knobRef.current;
    if (!zone || !base || !knob) return;

    let pointerId: number | null = null;
    let cx = 0;
    let cy = 0;
    let radius = 56;
    const diameter = () => radius * 2 + 20;

    const place = (x: number, y: number) => {
      cx = x;
      cy = y;
      const d = diameter();
      base.style.transform = `translate3d(${x - d / 2}px, ${y - d / 2}px, 0)`;
    };
    const rest = () => {
      const rect = zone.getBoundingClientRect();
      const d = diameter();
      place(20 + d / 2, rect.height - 20 - d / 2);
      knob.style.transform = "translate3d(0, 0, 0)";
      base.style.opacity = "0.6";
    };
    const measure = () => {
      const vmin = Math.min(window.innerWidth, window.innerHeight);
      radius = Math.max(44, Math.min(70, vmin * 0.09));
      const d = diameter();
      base.style.width = `${d}px`;
      base.style.height = `${d}px`;
      const k = Math.round(radius * 0.95);
      knob.style.width = `${k}px`;
      knob.style.height = `${k}px`;
      knob.style.margin = `${-k / 2}px 0 0 ${-k / 2}px`;
      if (pointerId === null) rest();
    };
    const update = (e: PointerEvent) => {
      const rect = zone.getBoundingClientRect();
      let dx = e.clientX - rect.left - cx;
      let dy = e.clientY - rect.top - cy;
      const d = Math.hypot(dx, dy);
      if (d > radius) {
        dx = (dx / d) * radius;
        dy = (dy / d) * radius;
      }
      knob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      if (d < radius * 0.16) onStick(0, 0, true);
      else onStick(dx / radius, dy / radius, true);
    };
    const down = (e: PointerEvent) => {
      if (pointerId !== null) return;
      pointerId = e.pointerId;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        /* capture is best-effort */
      }
      // The stick re-centres under the thumb so there is no fixed spot to hunt for.
      const rect = zone.getBoundingClientRect();
      const half = diameter() / 2 + 4;
      const x = Math.max(half, Math.min(rect.width - half, e.clientX - rect.left));
      const y = Math.max(half, Math.min(rect.height - half, e.clientY - rect.top));
      place(x, y);
      base.style.opacity = "1";
      update(e);
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      update(e);
      e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      try {
        zone.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      rest();
      onStick(0, 0, false);
    };

    zone.addEventListener("pointerdown", down);
    zone.addEventListener("pointermove", move);
    zone.addEventListener("pointerup", up);
    zone.addEventListener("pointercancel", up);
    zone.addEventListener("lostpointercapture", up);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      zone.removeEventListener("pointerdown", down);
      zone.removeEventListener("pointermove", move);
      zone.removeEventListener("pointerup", up);
      zone.removeEventListener("pointercancel", up);
      zone.removeEventListener("lostpointercapture", up);
      window.removeEventListener("resize", measure);
      onStick(0, 0, false);
    };
  }, [onStick]);

  const size = compact ? "h-14 w-14" : "h-14 w-14 md:h-[72px] md:w-[72px]";
  const gap = compact ? "gap-2.5" : "gap-2.5 md:gap-3.5";
  const near = you.nearInteract;

  return (
    <>
      <div
        ref={zoneRef}
        aria-label="movement stick"
        className="touch-ctl pointer-events-auto absolute bottom-0 left-0 h-[62%] w-[46%]"
      >
        <div
          ref={baseRef}
          className="absolute left-0 top-0 rounded-full border border-white/20 bg-black/40 transition-opacity duration-150"
        >
          <div className="absolute inset-0 flex items-end justify-center pb-1.5 text-[8px] tracking-[0.3em] text-ash/50">
            MOVE
          </div>
          <div
            ref={knobRef}
            className="absolute left-1/2 top-1/2 rounded-full border border-[#ffcf7a]/60 bg-[#ffcf7a]/25"
          />
        </div>
      </div>

      <div
        className={`pointer-events-auto absolute flex flex-col items-end ${gap}`}
        style={{
          right: "calc(14px + env(safe-area-inset-right, 0px))",
          bottom: "calc(14px + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <div className={`flex ${gap}`}>
          {you.abilities.slice(0, 3).map((a) => {
            const cd = you.cooldowns.find((c) => c.id === a.id);
            const [icon, label] = ABILITY_TOUCH[a.id] ?? ["✦", a.name.split(" ")[0]];
            return (
              <TouchButton
                key={a.id}
                icon={icon}
                label={label}
                aria={a.name}
                size={size}
                cooldownSec={cd && cd.readyInMs > 0 ? Math.ceil(cd.readyInMs / 1000) : 0}
                onPress={() => onAction({ kind: "ability", arg: a.id })}
              />
            );
          })}
        </div>
        <div className={`flex ${gap}`}>
          <TouchButton
            icon="🏃"
            label={running ? "Running" : "Run"}
            aria="run"
            size={size}
            tone={running ? "primary" : "default"}
            onPress={() => {
              const next = !running;
              setRunning(next);
              onSprint(next);
            }}
          />
          <TouchButton
            icon="🔦"
            label="Torch"
            aria="flashlight"
            size={size}
            tone={flashlight ? "primary" : "default"}
            onPress={() => onAction({ kind: "flashlight" })}
          />
          <TouchButton
            label={near ? near.prompt : "Use"}
            aria="interact"
            size={size}
            tone={near ? "primary" : "default"}
            dim={!near}
            onPress={() => onAction({ kind: "interact" })}
          />
        </div>
      </div>
    </>
  );
}

export function Hud(props: HudProps) {
  const {
    snap,
    timeLabel,
    toast,
    tab,
    setTab,
    chatText,
    setChatText,
    sendChat,
    chatLog,
    prefs,
    updatePrefs,
    touch,
    flashlight,
    onAction,
    onLeave,
    miniRef,
    onStick,
    onSprint,
  } = props;
  const you = snap.you;
  // Landscape phones are wide but very short; treat them as compact regardless of width.
  const short = useMediaQuery("(max-height: 560px)");
  const [goalOpen, setGoalOpen] = useState<boolean | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const compactChatRef = useRef<HTMLDivElement | null>(null);
  const modalChatRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (tab === "chat") chatInputRef.current?.focus();
  }, [tab]);

  useEffect(() => {
    if (compactChatRef.current) compactChatRef.current.scrollTop = compactChatRef.current.scrollHeight;
    if (modalChatRef.current) modalChatRef.current.scrollTop = modalChatRef.current.scrollHeight;
  }, [chatLog.length, tab]);

  if (!you) return null;
  const rd = ROLES[you.role];
  const goalCollapsed = goalOpen === null ? short : !goalOpen;
  const statusLabel = you.escaped
    ? "ESCAPED"
    : you.hidden
      ? "CONCEALED"
      : you.stealth
        ? "BLENDING"
        : you.lit < 0.14
          ? "IN DARKNESS"
          : you.lit < 0.42
            ? "DIM"
            : "EXPOSED";
  const statusColor = you.escaped
    ? "#8fd14f"
    : you.hidden || you.stealth
      ? "#59e3d6"
      : you.lit < 0.14
        ? "#8fd14f"
        : you.lit < 0.42
          ? "#ffcf7a"
          : "#e0324b";

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    const request = document.documentElement.requestFullscreen?.();
    if (request) request.catch(() => undefined);
  };

  // Latest chat lines. With touch controls they flow under the objective card, clear of the thumbs.
  const chatLines = (
    <div
      ref={compactChatRef}
      className={`no-scrollbar pointer-events-none max-h-24 overflow-hidden ${
        touch ? "mt-2 px-1" : "absolute bottom-28 left-4 w-80 xl:bottom-4"
      }`}
    >
      {chatLog.slice(touch ? -3 : -4).map((c) => (
        <div key={c.id} className="mb-0.5 text-[11px] leading-snug drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
          <span className="text-ash/90">{c.channel === "system" ? "Ashgrove" : c.name}</span>
          <span className="mx-1 text-ash/50">·</span>
          <span className={c.channel === "system" ? "text-lantern" : "text-[#e6ecf7]"}>{c.text}</span>
        </div>
      ))}
    </div>
  );

  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none text-[#c8cfdd]">
      {/* Touch controls come first in the DOM so every panel below stacks above the stick zone. */}
      {touch && !props.briefing && (
        <TouchControls
          you={you}
          flashlight={flashlight}
          compact={short}
          onStick={onStick}
          onSprint={onSprint}
          onAction={onAction}
        />
      )}

      {/* ---------- top bar ---------- */}
      <div
        className="absolute inset-x-0 top-0 flex items-start justify-between gap-1.5 p-2 md:gap-2 md:p-4"
        style={{ paddingTop: "calc(8px + env(safe-area-inset-top, 0px))" }}
      >
        <div className="panel anim-slide pointer-events-auto flex min-w-0 items-center gap-2 rounded-xl px-2.5 py-1.5 md:gap-3 md:px-3 md:py-2">
          <div className="hidden flex-col sm:flex">
            <span className="text-[9px] uppercase tracking-[0.22em] text-ash">
              {snap.training ? "Training" : "Room"}
            </span>
            <span className="display text-sm tracking-[0.18em] text-lantern md:text-base">{snap.code}</span>
          </div>
          <div className="hidden h-8 w-px bg-white/10 sm:block" />
          <div className="flex min-w-0 flex-col">
            <span className="max-w-[104px] truncate text-[8px] uppercase tracking-[0.18em] text-ash md:max-w-[140px] md:text-[9px] md:tracking-[0.22em]">
              {you.roomName}
            </span>
            <span className="truncate text-[11px] font-medium md:text-sm" style={{ color: statusColor }}>
              {statusLabel}
            </span>
            <span className="display text-[9px] tracking-[0.16em] text-lantern/80 sm:hidden">{snap.code}</span>
          </div>
        </div>

        <div className="panel anim-rise pointer-events-auto flex shrink-0 flex-col items-center rounded-xl px-3 py-1.5 md:px-4 md:py-2">
          <span className="text-[8px] uppercase tracking-[0.22em] text-ash md:text-[9px] md:tracking-[0.25em]">
            {props.briefing ? "Briefing" : "Dawn in"}
          </span>
          <span className="display text-lg tabular-nums text-lantern glow-text md:text-2xl">{timeLabel}</span>
          <div className="mt-1 h-1 w-16 overflow-hidden rounded-full bg-black/60 md:w-24">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#a97dff] to-[#ffcf7a]"
              style={{
                width: `${Math.max(0, Math.min(100, (snap.timeLeftMs / Math.max(1, snap.settings.durationSec * 1000)) * 100))}%`,
              }}
            />
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <div className="panel pointer-events-auto flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 md:gap-2 md:px-3 md:py-2">
            <span className="text-[8px] uppercase tracking-[0.18em] text-ash md:text-[9px] md:tracking-[0.25em]">
              Alert
            </span>
            <div className="h-1.5 w-10 overflow-hidden rounded-full bg-black/60 md:w-16">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.round(snap.alerts.level * 100)}%`,
                  background: snap.alerts.level > 0.6 ? "#e0324b" : "#ffcf7a",
                }}
              />
            </div>
          </div>
          <div className="pointer-events-auto flex gap-1.5">
            {touch && (
              <>
                <button
                  onClick={() => setTab(tab === "chat" ? "none" : "chat")}
                  className="btn-shadow h-9 w-9 rounded-lg text-sm"
                  aria-label="chat"
                >
                  💬
                </button>
                <button
                  onClick={() => setTab(tab === "objectives" ? "none" : "objectives")}
                  className="btn-shadow h-9 w-9 rounded-lg text-sm"
                  aria-label="dossier"
                >
                  📋
                </button>
              </>
            )}
            <button
              onClick={() => setTab(tab === "settings" ? "none" : "settings")}
              className={`btn-shadow rounded-lg text-sm ${touch ? "h-9 w-9" : "px-2.5 py-1"}`}
              aria-label="settings"
            >
              ⚙
            </button>
          </div>
        </div>
      </div>

      {/* ---------- active world event banner + event feed ---------- */}
      <div className="pointer-events-none absolute left-1/2 top-[76px] flex w-[min(440px,90vw)] -translate-x-1/2 flex-col items-center gap-1.5 md:top-24">
        {snap.event && (
          <div className="anim-rise rounded-xl border border-[#a97dff]/45 bg-[#1b1235]/85 px-4 py-1.5 text-center backdrop-blur-md">
            <div className="display text-[11px] tracking-[0.28em] text-[#e1d0ff]">
              {snap.event.name} · {Math.max(1, Math.ceil(snap.event.leftMs / 1000))}s
            </div>
            <div className="text-[10px] text-[#c8cfdd]/80">{snap.event.blurb}</div>
          </div>
        )}
        <div className={`flex-col items-center gap-1 ${short ? "hidden" : "hidden md:flex"}`}>
          {snap.feed.slice(-3).map((f) => (
            <div
              key={f.id}
              className="anim-rise rounded-md px-3 py-1 text-center text-[11px] backdrop-blur-sm"
              style={{
                background:
                  f.kind === "danger"
                    ? "rgba(120,20,40,0.68)"
                    : f.kind === "good"
                      ? "rgba(25,85,55,0.62)"
                      : f.kind === "event"
                        ? "rgba(60,40,120,0.68)"
                        : "rgba(10,12,20,0.65)",
                color:
                  f.kind === "danger"
                    ? "#ffb4c0"
                    : f.kind === "good"
                      ? "#b8f0cd"
                      : f.kind === "event"
                        ? "#dcc9ff"
                        : "#c8cfdd",
              }}
            >
              {f.text}
            </div>
          ))}
        </div>
      </div>

      {/* ---------- role + secret objective card ---------- */}
      <div className="absolute left-2 top-[72px] max-w-[235px] md:left-4 md:top-24 md:max-w-[265px]">
        <div className="panel anim-slide pointer-events-auto rounded-xl p-2.5 md:p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-base leading-none">{rd.icon}</span>
              <div className="flex min-w-0 flex-col">
                <span className="text-[8px] uppercase tracking-[0.25em] text-ash">Role</span>
                <span className="truncate text-xs font-semibold md:text-sm" style={{ color: rd.palette }}>
                  {you.coverRole ? `${rd.name} (${ROLES[you.coverRole].name})` : rd.name}
                </span>
              </div>
            </div>
            <button
              onClick={() => setGoalOpen(goalCollapsed)}
              className="h-7 w-7 rounded-md text-[11px] text-ash hover:text-lantern"
              aria-label={goalCollapsed ? "expand objective" : "minimise objective"}
            >
              {goalCollapsed ? "▾" : "▴"}
            </button>
          </div>
          {!goalCollapsed && (
            <>
              <div className="my-2 h-px bg-white/10" />
              <div className="text-[9px] uppercase tracking-[0.2em] text-ash">Secret objective</div>
              <div
                className={`text-xs leading-snug md:text-sm ${you.objective.done ? "text-[#8fd14f]" : "text-[#e6ebf5]"}`}
              >
                {you.objective.title} {you.objective.done ? "✓" : ""}
              </div>
              <div className="mt-1 hidden text-[11px] leading-snug text-ash/85 md:block">{you.objective.hint}</div>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-black/60">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.round(Math.max(0.05, Math.min(1, you.objective.done ? 1 : you.objective.pct)) * 100)}%`,
                      background: you.objective.done ? "#8fd14f" : "#ffcf7a",
                    }}
                  />
                </div>
                <span className="text-[10px] text-lantern">{you.objective.progress}</span>
              </div>
            </>
          )}
          {you.carryingLabel && (
            <div className="chip mt-2 rounded-md px-2 py-1 text-[11px] text-lantern">Holding: {you.carryingLabel}</div>
          )}
          {you.marked && (
            <div className="mt-1.5 rounded-md border border-[#e0324b]/50 bg-[#e0324b]/15 px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-[#ff9aab]">
              Marked by security
            </div>
          )}
          {/* compact vitals for phones, where the full meter panel is hidden */}
          <div className={`mt-2 grid grid-cols-3 gap-2 ${short ? "" : "md:hidden"}`}>
            <MiniMeter label="Noise" value={you.noise} color="#e0324b" />
            <MiniMeter label="Suspect" value={Math.min(1, you.suspicion)} color="#ff6b4a" />
            <MiniMeter label="Stamina" value={you.stamina / 100} color="#59e3d6" />
          </div>
        </div>

        <div className={`panel anim-slide mt-2 space-y-1.5 rounded-xl p-3 ${short ? "hidden" : "hidden md:block"}`}>
          <Meter label="Noise" value={you.noise} color="#e0324b" />
          <Meter label="Suspicion" value={Math.min(1, you.suspicion)} color="#ff6b4a" />
          <Meter label="Stamina" value={you.stamina / 100} color="#59e3d6" />
          <div
            className="pt-0.5 text-[10px] uppercase tracking-[0.2em]"
            style={{ color: snap.alerts.suspicionLabel === "WANTED" ? "#e0324b" : "#8b93ad" }}
          >
            {snap.alerts.suspicionLabel}
          </div>
        </div>
        {touch && chatLines}
      </div>

      {/* ---------- minimap ---------- */}
      {prefs.showMinimap && !short && (
        <div className="absolute right-3 top-24 hidden md:block">
          <div className="panel rounded-xl p-1.5">
            <canvas ref={miniRef} width={184} height={138} className="block rounded-lg" />
            <div className="mt-1 flex items-center justify-between px-1 text-[8px] uppercase tracking-[0.18em] text-ash/75">
              <span>● Exit</span>
              <span className="text-[#b88cff]">□ Vault</span>
              <span className="text-lantern">● You</span>
            </div>
          </div>
        </div>
      )}

      {/* ---------- compact chat log (keyboard layout: bottom-left corner) ---------- */}
      {!touch && chatLines}

      {/* ---------- which control scheme is live (re-plays whenever it changes) ---------- */}
      {!props.briefing && (
        <div
          key={touch ? "touch" : "keys"}
          className="mode-pill pointer-events-none absolute left-1/2 top-[34%] rounded-full border border-white/15 bg-black/70 px-4 py-1.5 text-[10px] uppercase tracking-[0.24em] text-lantern"
        >
          {touch ? "Touch controls" : "Keyboard controls"}
        </div>
      )}

      {/* ---------- toast ---------- */}
      {toast && (
        <div
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 ${
            touch ? "top-[60%] w-max max-w-[86vw]" : "bottom-32 w-max max-w-[90vw]"
          }`}
        >
          <div className="panel anim-rise rounded-lg border-[#ffcf7a]/40 px-4 py-2 text-center text-sm text-lantern">
            {toast}
          </div>
        </div>
      )}

      {/* ---------- captured banner ---------- */}
      {you.captured && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/45">
          <div className="panel anim-rise rounded-2xl border-[#e0324b]/40 px-8 py-6 text-center">
            <div className="mb-2 text-3xl">⛓️</div>
            <div className="display text-xl text-[#e0324b]">DETAINED</div>
            <p className="mt-2 max-w-xs text-sm text-ash">
              Ashgrove security is holding you in the Security Room while they check your story.
            </p>
            <div className="mt-3 text-lg tabular-nums text-lantern">{Math.ceil(you.detainLeftMs / 1000)}s</div>
          </div>
        </div>
      )}

      {/* ---------- escaped banner ---------- */}
      {you.escaped && !you.captured && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center px-4">
          <div className="panel anim-rise rounded-2xl border-[#8fd14f]/45 px-8 py-5 text-center">
            <div className="display text-xl text-[#8fd14f]">YOU ESCAPED</div>
            <p className="mt-1 max-w-xs text-xs text-ash">
              You slipped out past the gates. Waiting for dawn to reveal every mask.
            </p>
          </div>
        </div>
      )}

      {/* ---------- quick emotes (touch) ---------- */}
      {touch && !short && !props.briefing && (
        <div
          className="pointer-events-auto absolute top-[46%] flex flex-col gap-1.5"
          style={{ right: "calc(12px + env(safe-area-inset-right, 0px))" }}
        >
          {EMOTES.slice(0, 4).map((e) => (
            <button
              key={e}
              onClick={() => onAction({ kind: "emote", arg: e })}
              className="btn-shadow h-9 w-9 rounded-lg text-sm"
              aria-label={`emote ${e}`}
            >
              {e}
            </button>
          ))}
        </div>
      )}

      {/* ---------- keyboard ability bar ---------- */}
      {!touch && (
        <div className="pointer-events-none absolute inset-x-2 bottom-3 flex flex-col items-center gap-1.5">
          <div className="pointer-events-auto flex flex-wrap items-end justify-center gap-2 md:gap-3">
            <div className="panel flex items-end gap-2 rounded-xl p-2">
              {you.abilities.map((a) => {
                const cd = you.cooldowns.find((c) => c.id === a.id);
                const ready = !cd || cd.readyInMs <= 0;
                return (
                  <button
                    key={a.id}
                    onClick={() => onAction({ kind: "ability", arg: a.id })}
                    disabled={!ready}
                    title={a.desc}
                    className={`relative h-13 w-22 overflow-hidden rounded-lg px-2.5 text-left md:w-25 ${
                      ready ? "btn-shadow" : "opacity-45"
                    }`}
                  >
                    <div className="text-[8px] uppercase tracking-[0.2em] text-lantern/80">{a.key}</div>
                    <div className="truncate text-[11px] font-medium leading-tight text-[#e6ebf5]">{a.name}</div>
                    {!ready && cd && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/65 text-lg tabular-nums text-lantern">
                        {Math.ceil(cd.readyInMs / 1000)}
                      </span>
                    )}
                  </button>
                );
              })}
              <button
                onClick={() => onAction({ kind: "flashlight" })}
                aria-label="flashlight"
                className={`flex h-13 w-14 flex-col items-center justify-center rounded-lg md:w-16 ${
                  flashlight ? "btn-primary" : "btn-shadow"
                }`}
                title="Toggle flashlight (F)"
              >
                <span className="text-base leading-none">🔦</span>
                <span className="mt-0.5 text-[8px] uppercase tracking-[0.2em] text-ash">F</span>
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              {you.nearInteract && (
                <button
                  onClick={() => onAction({ kind: "interact" })}
                  className="btn-primary h-10 rounded-lg px-4 text-[11px] uppercase tracking-[0.18em] text-lantern"
                >
                  [E] {you.nearInteract.prompt}
                </button>
              )}
              <div className="flex gap-1.5">
                <button
                  onClick={() => setTab(tab === "chat" ? "none" : "chat")}
                  className="btn-shadow rounded-lg px-3 py-2 text-xs"
                >
                  💬 Chat
                </button>
                <button
                  onClick={() => setTab(tab === "objectives" ? "none" : "objectives")}
                  className="btn-shadow rounded-lg px-3 py-2 text-xs"
                >
                  📋 Dossier
                </button>
              </div>
            </div>
          </div>
          <div className="hidden whitespace-nowrap text-[9px] uppercase tracking-[0.22em] text-ash/55 md:block">
            WASD move · Shift sprint · Mouse aim · E interact · F torch · Enter chat · Tab dossier
          </div>
        </div>
      )}

      {/* ---------- chat modal ---------- */}
      {tab === "chat" && (
        <div
          className={`pointer-events-auto absolute left-1/2 w-[min(560px,94vw)] -translate-x-1/2 ${
            touch ? "top-[84px]" : "bottom-28"
          }`}
        >
          <div className="panel rounded-xl p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-[0.25em] text-ash">Table talk</span>
              <div className="flex items-center gap-1">
                {EMOTES.slice(0, 6).map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => onAction({ kind: "emote", arg: em })}
                    className="h-8 w-8 rounded text-sm hover:bg-white/10"
                    aria-label={`emote ${em}`}
                  >
                    {em}
                  </button>
                ))}
                <button
                  onClick={() => setTab("none")}
                  className="ml-1 h-8 w-8 text-ash hover:text-lantern"
                  aria-label="close chat"
                >
                  ✕
                </button>
              </div>
            </div>
            <div ref={modalChatRef} className="no-scrollbar mb-2 max-h-40 overflow-y-auto">
              {chatLog.length === 0 && <div className="py-2 text-[11px] text-ash/60">Silence hangs over the manor…</div>}
              {chatLog.map((c) => (
                <div key={c.id} className="mb-1 text-[12px] leading-snug">
                  <span className={c.channel === "system" ? "text-lantern" : "text-[#a97dff]"}>{c.name}</span>
                  <span className="mx-1 text-ash/40">·</span>
                  <span className="text-[#dbe2ee]">{c.text}</span>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendChat(chatText);
              }}
              className="flex gap-2"
            >
              <input
                ref={chatInputRef}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                maxLength={160}
                enterKeyHint="send"
                placeholder="Say something suspicious…"
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/55 px-3 py-2 text-sm outline-none focus:border-[#ffcf7a]/50"
              />
              <button type="submit" className="btn-shadow rounded-lg px-4 text-xs uppercase tracking-widest">
                Send
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ---------- dossier modal ---------- */}
      {tab === "objectives" && (
        <div className="pointer-events-auto absolute left-1/2 top-1/2 max-h-[90%] w-[min(620px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl">
          <div className="panel rounded-2xl p-5 md:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="display text-xl text-lantern">Your Dossier</h3>
              <button
                onClick={() => setTab("none")}
                className="h-9 w-9 text-ash hover:text-lantern"
                aria-label="close dossier"
              >
                ✕
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <div className="text-[10px] uppercase tracking-[0.25em] text-ash">Role</div>
                <div className="mb-2 text-lg" style={{ color: rd.palette }}>
                  {rd.icon} {rd.name}
                </div>
                <p className="mb-4 text-sm leading-relaxed text-ash">{rd.blurb}</p>
                <div className="text-[10px] uppercase tracking-[0.25em] text-ash">Win condition</div>
                <p className="text-sm text-[#e6ebf5]">{rd.winText}</p>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.25em] text-ash">Secret objective</div>
                <div className={`mb-2 text-lg ${you.objective.done ? "text-[#8fd14f]" : "text-[#e6ebf5]"}`}>
                  {you.objective.title}
                </div>
                <p className="mb-4 text-sm leading-relaxed text-ash">{you.objective.hint}</p>
                <div className="text-sm text-lantern">{you.objective.progress}</div>
                <div className="mt-4 text-[10px] uppercase tracking-[0.25em] text-ash">Abilities</div>
                <ul className="mt-1 space-y-1.5">
                  {you.abilities.map((a) => (
                    <li key={a.id} className="text-sm">
                      <span className="text-lantern">{a.name}</span>{" "}
                      <span className="text-ash/70">
                        {touch ? `${(ABILITY_TOUCH[a.id] ?? ["✦"])[0]} button` : `[${a.key}]`}
                      </span>
                      <div className="text-[11px] text-ash/80">{a.desc}</div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="mt-5 border-t border-white/10 pt-3 text-[11px] leading-relaxed text-ash/70">
              {touch
                ? "Press and drag anywhere on the left side to move · tap the world to face that way · tap a highlighted object (or the Use button) to interact · Run toggles sprinting"
                : "WASD / arrows move · Mouse aim · Shift sprint · E interact · Space / Q / R abilities · F flashlight · Tab dossier · Esc settings · Enter chat"}
            </div>
          </div>
        </div>
      )}

      {/* ---------- settings modal ---------- */}
      {tab === "settings" && (
        <div className="pointer-events-auto absolute left-1/2 top-1/2 max-h-[90%] w-[min(420px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl">
          <div className="panel rounded-2xl p-5 md:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="display text-xl text-lantern">Settings</h3>
              <button
                onClick={() => setTab("none")}
                className="h-9 w-9 text-ash hover:text-lantern"
                aria-label="close settings"
              >
                ✕
              </button>
            </div>

            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm text-ash">Controls</span>
                <span className="text-[10px] uppercase tracking-[0.2em] text-lantern">
                  {touch ? "Touch active" : "Keyboard active"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {CONTROL_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => updatePrefs({ controls: o.id })}
                    className={`rounded-lg py-2.5 text-[10px] uppercase tracking-[0.16em] ${
                      prefs.controls === o.id ? "btn-primary text-lantern" : "btn-shadow"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-ash/70">
                Auto-detect follows whatever you used last: touch the screen for the thumb-stick, press a key on a
                connected keyboard for the key bar.
              </p>
            </div>

            <label className="mb-4 block">
              <div className="mb-1 flex justify-between text-[10px] uppercase tracking-[0.2em] text-ash">
                <span>Volume</span>
                <span>{Math.round(prefs.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={prefs.volume}
                onChange={(e) => updatePrefs({ volume: Number(e.target.value), muted: false })}
                className="w-full accent-[#ffcf7a]"
              />
            </label>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm text-ash">Mute everything</span>
              <button
                onClick={() => updatePrefs({ muted: !prefs.muted })}
                className={`rounded-lg px-3 py-2 text-xs uppercase tracking-widest ${
                  prefs.muted ? "btn-primary" : "btn-shadow"
                }`}
              >
                {prefs.muted ? "Muted" : "Sound on"}
              </button>
            </div>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm text-ash">Show minimap</span>
              <button
                onClick={() => updatePrefs({ showMinimap: !prefs.showMinimap })}
                className={`rounded-lg px-3 py-2 text-xs uppercase tracking-widest ${
                  prefs.showMinimap ? "btn-primary" : "btn-shadow"
                }`}
              >
                {prefs.showMinimap ? "On" : "Off"}
              </button>
            </div>
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm text-ash">Fullscreen</span>
              <button
                onClick={toggleFullscreen}
                className="btn-shadow rounded-lg px-3 py-2 text-xs uppercase tracking-widest"
              >
                Toggle
              </button>
            </div>
            <button
              onClick={onLeave}
              className="btn-shadow w-full rounded-lg py-2.5 text-xs uppercase tracking-[0.2em] text-[#e0324b]"
            >
              Abandon the night
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
