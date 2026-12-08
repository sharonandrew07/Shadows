"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAP_W, TILE, collidesWorld } from "@/game/map";
import { GameRenderer } from "@/game/render";
import { ROLES } from "@/game/roles";
import { SLOW_SECTIONS, type ClientAction, type RoleId, type Snapshot, type SnapshotFrame } from "@/game/types";
import { loadIdentity, type Identity } from "@/lib/identity";
import { isTypingTarget, useInputMode } from "@/lib/inputMode";
import { useIdentity, usePrefs } from "@/lib/store";
import { audio } from "@/lib/audio";
import { Hud } from "./Hud";
import { Lobby } from "./Lobby";
import { Results } from "./Results";
import { TitleCard } from "./TitleCard";

interface JoinInfo {
  roomId: string;
  code: string;
  playerId: string;
  token: string;
}

type Conn = "connecting" | "live" | "polling" | "error";

/**
 * Rebuilds a complete snapshot from a stream frame by reusing the sections the server
 * left out. "stale" = older than what we already show; "incomplete" = a section is
 * missing and we have no earlier copy, so the caller must ask for a full snapshot.
 */
function mergeFrame(prev: Snapshot | null, frame: SnapshotFrame): Snapshot | "stale" | "incomplete" {
  if (prev && frame.seq < prev.seq) return "stale";
  const merged = { ...frame } as Record<string, unknown>;
  for (const key of SLOW_SECTIONS) {
    if (merged[key] !== undefined) continue;
    if (!prev) return "incomplete";
    merged[key] = prev[key];
  }
  if (frame.you && (frame.you.abilities === undefined || frame.you.roleBlurb === undefined)) {
    if (!prev?.you) return "incomplete";
    merged.you = { ...frame.you, abilities: prev.you.abilities, roleBlurb: prev.you.roleBlurb };
  }
  return merged as unknown as Snapshot;
}

export default function GameShell({
  mode,
  code,
  role,
}: {
  mode: "public" | "private" | "code" | "solo";
  code?: string;
  role?: RoleId | "random";
}) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const snapRef = useRef<Snapshot | null>(null);
  const closedDoorsRef = useRef<Set<number>>(new Set());
  const localRef = useRef({
    x: 31.5 * TILE,
    y: 37.5 * TILE,
    facing: -Math.PI / 2,
    move: 0,
    serverX: 31.5 * TILE,
    serverY: 37.5 * TILE,
    init: false,
    lastAimAt: 0,
  });
  const keysRef = useRef<Record<string, boolean>>({});
  const stickRef = useRef({ x: 0, y: 0, active: false });
  const sprintRef = useRef(false);
  const touchRef = useRef(false);
  const actionsRef = useRef<ClientAction[]>([]);
  const joinRef = useRef<JoinInfo | null>(null);
  const lastSseRef = useRef(0);
  const lastInputRef = useRef({ mx: 0, my: 0, sprint: false, facing: 0, at: 0 });
  /** Locally predicted flashlight state (null = trust the server). */
  const flashPredRef = useRef<boolean | null>(null);
  const lastSentFlashRef = useRef<boolean | null>(null);
  const actionInFlightRef = useRef(false);
  const [flashPred, setFlashPred] = useState<boolean | null>(null);
  const inFlightRef = useRef(false);
  const lastChatLenRef = useRef(-1);
  const lastChatIdRef = useRef(-1);
  const showMinimapRef = useRef(true);
  const rafRef = useRef(0);
  const lastFrameRef = useRef(0);
  const profileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [identity, setIdentity] = useIdentity();
  const [prefs, updatePrefs] = usePrefs();
  const inputMode = useInputMode(prefs.controls);
  const touch = inputMode === "touch";

  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [conn, setConn] = useState<Conn>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tab, setTab] = useState<"none" | "objectives" | "chat" | "settings">("none");
  const [chatText, setChatText] = useState("");
  const [chatLog, setChatLog] = useState<Snapshot["chat"]>([]);

  // Keep imperative systems in step with preferences and the active control scheme.
  useEffect(() => {
    showMinimapRef.current = prefs.showMinimap;
    audio.setVolume(prefs.volume, prefs.muted);
  }, [prefs.showMinimap, prefs.volume, prefs.muted]);

  useEffect(() => {
    touchRef.current = touch;
    if (rendererRef.current) rendererRef.current.touchMode = touch;
    if (!touch) {
      stickRef.current.x = 0;
      stickRef.current.y = 0;
      stickRef.current.active = false;
      sprintRef.current = false;
    }
  }, [touch]);

  /** Applies a server frame. Returns false only when it was unusable, so the caller re-syncs. */
  const applySnapshot = useCallback((frame: SnapshotFrame): boolean => {
    const prev = snapRef.current;
    const merged = mergeFrame(prev, frame);
    if (merged === "stale") return true;
    if (merged === "incomplete") return false;
    const s = merged;
    snapRef.current = s;
    if (s.you && lastSentFlashRef.current !== null) {
      // The server has answered our last torch toggle: release the prediction.
      if (s.you.flashlight === lastSentFlashRef.current) {
        lastSentFlashRef.current = null;
        flashPredRef.current = null;
        setFlashPred(null);
      } else {
        flashPredRef.current = s.you.flashlight;
        setFlashPred(s.you.flashlight);
      }
    }

    // Closed-door tile index for client-side collision prediction.
    const closed = new Set<number>();
    for (const d of s.doors) {
      if (d.o === 0) closed.add(Math.floor(d.y / TILE) * MAP_W + Math.floor(d.x / TILE));
    }
    closedDoorsRef.current = closed;

    if (s.phase === "lobby") {
      localRef.current.init = false;
      rendererRef.current?.resetCamera();
    } else if (s.you) {
      const enteringMatch = !localRef.current.init || prev?.phase === "lobby";
      if (enteringMatch) {
        localRef.current.init = true;
        localRef.current.x = s.you.x;
        localRef.current.y = s.you.y;
        localRef.current.facing = s.you.f;
        localRef.current.serverX = s.you.x;
        localRef.current.serverY = s.you.y;
        rendererRef.current?.resetCamera();
      } else {
        localRef.current.serverX = s.you.x;
        localRef.current.serverY = s.you.y;
        if (Math.hypot(s.you.x - localRef.current.x, s.you.y - localRef.current.y) > 90) {
          localRef.current.x = s.you.x;
          localRef.current.y = s.you.y;
        }
      }
    }

    const lastId = s.chat.length ? s.chat[s.chat.length - 1].id : -1;
    if (s.chat.length !== lastChatLenRef.current || lastId !== lastChatIdRef.current) {
      lastChatLenRef.current = s.chat.length;
      lastChatIdRef.current = lastId;
      setChatLog(s.chat);
    }

    setSnap(s);
    setConn((c) => (c === "error" ? c : "live"));

    if (s.phase === "playing" || s.phase === "briefing") audio.startAmbience();
    else if (s.phase === "lobby") audio.stopAmbience();

    if (prev && prev.phase !== "lobby") {
      const prevIds = new Set(prev.feed.map((p) => p.id));
      for (const f of s.feed) {
        if (prevIds.has(f.id)) continue;
        if (f.kind === "danger") audio.play("alarm");
        else if (f.kind === "event") audio.play("event");
        else if (f.kind === "good") audio.play("pick");
      }
      if (s.you?.captured && !prev.you?.captured) audio.play("capture");
    }
    return true;
  }, []);

  // ------------------------------------------------------------------
  // join / create room + SSE stream
  // ------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    let es: EventSource | null = null;
    const id = loadIdentity();

    const isCreate = mode === "private" || mode === "solo";
    const url = isCreate ? "/api/rooms" : "/api/rooms/join";
    const body: Record<string, unknown> = {
      playerId: id.playerId,
      token: id.token,
      name: id.name,
      cosmetic: id.cosmetic,
    };
    if (mode === "code") {
      body.code = code ?? "";
    } else if (mode === "public") {
      body.code = "";
    } else if (mode === "private") {
      body.isPublic = false;
      body.durationSec = 300;
    } else {
      body.isPublic = false;
      body.training = true;
      body.durationSec = 360;
      if (role) body.preferredRole = role;
    }

    (async () => {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as { roomId?: string; code?: string; error?: string; state?: Snapshot };
        if (cancelled) return;
        if (!res.ok || !data.roomId) {
          setError(data.error ?? "Could not reach Ashgrove Manor.");
          setConn("error");
          return;
        }
        const info: JoinInfo = {
          roomId: data.roomId,
          code: data.code ?? "",
          playerId: id.playerId,
          token: id.token,
        };
        joinRef.current = info;
        if (info.code) window.history.replaceState(null, "", `/play?code=${info.code}`);
        // The join response carries the first snapshot, so the screen draws without waiting for the stream.
        if (data.state && applySnapshot(data.state)) lastSseRef.current = Date.now();

        es = new EventSource(
          `/api/stream?roomId=${encodeURIComponent(info.roomId)}&playerId=${encodeURIComponent(info.playerId)}&token=${encodeURIComponent(info.token)}`,
        );
        es.onopen = () => {
          if (!cancelled) setConn("live");
        };
        es.onmessage = (ev) => {
          if (cancelled) return;
          try {
            const msg = JSON.parse(ev.data) as { type: string; data?: SnapshotFrame };
            if (msg.type === "state" && msg.data) {
              // An unusable frame leaves the timestamp alone, so the send loop fetches a full snapshot.
              if (applySnapshot(msg.data)) lastSseRef.current = Date.now();
            } else if (msg.type === "kicked") {
              setError("You were removed from the lobby due to inactivity.");
              setConn("error");
              es?.close();
            }
          } catch {
            /* ignore a malformed frame */
          }
        };
        es.onerror = () => {
          if (!cancelled && Date.now() - lastSseRef.current > 2500) setConn("polling");
        };
      } catch {
        if (!cancelled) {
          setError("The connection to Ashgrove Manor was lost.");
          setConn("error");
        }
      }
    })();

    return () => {
      cancelled = true;
      es?.close();
      audio.stopAmbience();
      if (profileTimerRef.current) clearTimeout(profileTimerRef.current);
    };
  }, [mode, code, role, applySnapshot]);

  // ------------------------------------------------------------------
  // renderer + prediction + keyboard / pointer input (canvas is always mounted)
  // ------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new GameRenderer(canvas);
    renderer.touchMode = touchRef.current;
    rendererRef.current = renderer;

    const onResize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      renderer.resize(Math.max(1, w), Math.max(1, h));
    };
    onResize();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

    const canAct = () => {
      const s = snapRef.current;
      return !!s && s.phase === "playing" && !!s.you && !s.you.captured && !s.you.escaped;
    };

    /** Angle from the player's on-screen position to a client point, or null if too close. */
    const aimAt = (clientX: number, clientY: number): number | null => {
      const rect = canvas.getBoundingClientRect();
      const me = renderer.worldToScreen(localRef.current.x, localRef.current.y);
      const dx = clientX - rect.left - me.x;
      const dy = clientY - rect.top - me.y;
      return Math.hypot(dx, dy) > 18 ? Math.atan2(dy, dx) : null;
    };

    // Mouse: the flashlight follows the cursor.
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.target !== canvas || !canAct()) return;
      const angle = aimAt(e.clientX, e.clientY);
      if (angle !== null) {
        localRef.current.facing = angle;
        localRef.current.lastAimAt = performance.now();
      }
    };
    window.addEventListener("pointermove", onPointerMove);

    // Touch / pen: tap the highlighted object to use it, tap anywhere else to face that way.
    const onCanvasDown = (e: PointerEvent) => {
      audio.resume();
      if (e.pointerType === "mouse" || !canAct()) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const near = snapRef.current?.you?.nearInteract;
      if (near) {
        const t = renderer.worldToScreen(near.x, near.y);
        if (Math.abs(px - t.x) < 84 && py > t.y - 70 && py < t.y + 40) {
          actionsRef.current.push({ kind: "interact" });
          audio.play("ui");
          return;
        }
      }
      const angle = aimAt(e.clientX, e.clientY);
      if (angle !== null) {
        localRef.current.facing = angle;
        localRef.current.lastAimAt = performance.now();
      }
    };
    canvas.addEventListener("pointerdown", onCanvasDown);

    const onKey = (e: KeyboardEvent, down: boolean) => {
      const k = e.key.toLowerCase();

      if (isTypingTarget(document.activeElement)) {
        if (down && k === "escape") {
          (document.activeElement as HTMLElement | null)?.blur?.();
          setTab("none");
        }
        return;
      }

      const s = snapRef.current;
      const inGame = s?.phase === "playing" || s?.phase === "briefing";
      if (!inGame) {
        keysRef.current[k] = false;
        return;
      }

      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift", " ", "tab"].includes(k)) {
        e.preventDefault();
      }
      keysRef.current[k] = down;
      if (!down || e.repeat) return;

      audio.resume();

      if (s?.phase === "briefing") {
        if (k === " " || k === "enter" || k === "e") actionsRef.current.push({ kind: "skip" });
        return;
      }

      if (k === "e") {
        actionsRef.current.push({ kind: "interact" });
        audio.play("ui");
      } else if (k === "f") {
        actionsRef.current.push({ kind: "flashlight" });
        audio.play("flash");
      } else if (k === " " || k === "q" || k === "r") {
        const wantKey = k === " " ? "SPACE" : k.toUpperCase();
        const ab = s?.you?.abilities.find((a) => a.key.toUpperCase() === wantKey);
        if (ab) {
          actionsRef.current.push({ kind: "ability", arg: ab.id });
          audio.play(s?.you?.role === "shadow" ? "shadow" : "ability");
        }
      } else if (k === "tab") {
        setTab((t) => (t === "objectives" ? "none" : "objectives"));
      } else if (k === "escape") {
        setTab((t) => (t === "none" ? "settings" : "none"));
      } else if (k === "enter") {
        e.preventDefault();
        setTab((t) => (t === "chat" ? "none" : "chat"));
      }
    };

    const kd = (e: KeyboardEvent) => onKey(e, true);
    const ku = (e: KeyboardEvent) => onKey(e, false);
    const onBlur = () => {
      keysRef.current = {};
    };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", onBlur);

    const isDoorClosed = (tx: number, ty: number) => closedDoorsRef.current.has(ty * MAP_W + tx);

    lastFrameRef.current = performance.now();
    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.001, (now - lastFrameRef.current) / 1000));
      lastFrameRef.current = now;
      const s = snapRef.current;

      if (s?.you && canAct() && !isTypingTarget(document.activeElement)) {
        const k = keysRef.current;
        let mx = 0;
        let my = 0;
        if (k["w"] || k["arrowup"]) my -= 1;
        if (k["s"] || k["arrowdown"]) my += 1;
        if (k["a"] || k["arrowleft"]) mx -= 1;
        if (k["d"] || k["arrowright"]) mx += 1;
        const usingStick = stickRef.current.active;
        if (usingStick) {
          mx = stickRef.current.x;
          my = stickRef.current.y;
        }
        const mag = Math.hypot(mx, my);
        const sprint = !!(k["shift"] || sprintRef.current) && s.you.stamina > 1;
        const rd = ROLES[s.you.role];
        let speed = sprint ? rd.sprintSpeed : rd.walkSpeed;
        if (s.you.carrying) speed *= 0.88;
        if (s.you.stealth) speed *= 0.8;
        if (s.you.speed) speed *= 1.45;
        if (mag > 0.05) {
          const ux = mx / mag;
          const uy = my / mag;
          const nx = localRef.current.x + ux * speed * dt;
          const ny = localRef.current.y + uy * speed * dt;
          if (!collidesWorld(nx, localRef.current.y, isDoorClosed)) localRef.current.x = nx;
          if (!collidesWorld(localRef.current.x, ny, isDoorClosed)) localRef.current.y = ny;
          // Face the direction of travel unless the player aimed with the mouse a moment ago.
          if (usingStick || now - localRef.current.lastAimAt > 1200) {
            localRef.current.facing = Math.atan2(uy, ux);
          }
          localRef.current.move = sprint ? 2 : 1;
          audio.play("step", sprint ? 1.35 : 0.7);
        } else {
          localRef.current.move = 0;
        }
        // Correct only the error beyond a small deadband, so the delayed server position
        // never drags the predicted character backwards while you are moving.
        const correct = (local: number, server: number) => {
          const err = server - local;
          const a = Math.abs(err);
          if (a <= 16) return local;
          return local + (err - Math.sign(err) * 16) * Math.min(1, dt * 5);
        };
        localRef.current.x = correct(localRef.current.x, localRef.current.serverX);
        localRef.current.y = correct(localRef.current.y, localRef.current.serverY);
      } else if (s?.you) {
        localRef.current.x = s.you.x;
        localRef.current.y = s.you.y;
        localRef.current.move = 0;
      }

      if (s && s.you && s.phase !== "lobby") {
        const flash = flashPredRef.current ?? s.you.flashlight;
        const rs = flash === s.you.flashlight ? s : { ...s, you: { ...s.you, flashlight: flash } };
        renderer.render(rs, localRef.current, dt);
        const mini = miniRef.current;
        if (mini && showMinimapRef.current) {
          const mctx = mini.getContext("2d");
          if (mctx) {
            renderer.drawMinimap(mctx, rs, { x: localRef.current.x, y: localRef.current.y }, mini.width, mini.height);
          }
        }
      } else {
        renderer.renderAmbient(dt);
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onCanvasDown);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // ------------------------------------------------------------------
  // network send loop (batched POST upstream, doubles as the polling fallback)
  // ------------------------------------------------------------------
  useEffect(() => {
    const timer = setInterval(async () => {
      const info = joinRef.current;
      if (!info || inFlightRef.current) return;
      const now = Date.now();
      const s = snapRef.current;
      const typing = isTypingTarget(document.activeElement);
      const k = keysRef.current;
      let mx = 0;
      let my = 0;
      if (!typing && s?.phase === "playing") {
        if (k["w"] || k["arrowup"]) my -= 1;
        if (k["s"] || k["arrowdown"]) my += 1;
        if (k["a"] || k["arrowleft"]) mx -= 1;
        if (k["d"] || k["arrowright"]) mx += 1;
        if (stickRef.current.active) {
          mx = stickRef.current.x;
          my = stickRef.current.y;
        }
      }
      const sprint = !typing && !!(k["shift"] || sprintRef.current);
      const facing = localRef.current.facing;
      const sseStale = now - lastSseRef.current > 900;
      const inLobby = !s || s.phase === "lobby";

      // The server keeps the last input it was given, so a request is only needed when
      // something changed, plus a slow heartbeat that also tells the room we are still here.
      const last = lastInputRef.current;
      const moveChanged = Math.abs(mx - last.mx) > 0.06 || Math.abs(my - last.my) > 0.06 || sprint !== last.sprint;
      const turned = Math.abs(Math.atan2(Math.sin(facing - last.facing), Math.cos(facing - last.facing)));
      const aimChanged = turned > 0.04 && now - last.at > 60;
      const heartbeat = now - last.at > (inLobby ? 5000 : 400);
      if (!sseStale && !moveChanged && !aimChanged && !heartbeat) return;
      lastInputRef.current = { mx, my, sprint, facing, at: now };

      inFlightRef.current = true;
      try {
        const res = await fetch("/api/input", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roomId: info.roomId,
            playerId: info.playerId,
            token: info.token,
            input: { mx, my, sprint, facing },
            wantState: sseStale,
          }),
        });
        if (res.status === 410) {
          setError("This room has closed. Head back to the menu to start a new night.");
          setConn("error");
          joinRef.current = null;
          return;
        }
        const data = (await res.json()) as { messages?: string[]; state?: Snapshot };
        if (data.messages && data.messages.length) setToast(data.messages[data.messages.length - 1]);
        if (data.state && applySnapshot(data.state)) lastSseRef.current = Date.now();
      } catch {
        setConn((c) => (c === "error" ? c : "polling"));
      } finally {
        inFlightRef.current = false;
      }
    }, 50);
    return () => clearInterval(timer);
  }, [applySnapshot]);

  // ------------------------------------------------------------------
  // action channel: abilities, torch, interact, chat, lobby buttons.
  // Runs on its own timer and its own in-flight slot, so a button press
  // never waits behind a movement request on a slow connection.
  // ------------------------------------------------------------------
  useEffect(() => {
    const timer = setInterval(async () => {
      const info = joinRef.current;
      const actions = actionsRef.current;
      if (!info || actions.length === 0 || actionInFlightRef.current) return;
      actionsRef.current = [];
      actionInFlightRef.current = true;
      try {
        const res = await fetch("/api/input", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roomId: info.roomId,
            playerId: info.playerId,
            token: info.token,
            actions,
            wantState: true,
          }),
        });
        if (res.status === 410) {
          setError("This room has closed. Head back to the menu to start a new night.");
          setConn("error");
          joinRef.current = null;
          return;
        }
        const data = (await res.json()) as { messages?: string[]; state?: SnapshotFrame };
        if (data.messages && data.messages.length) setToast(data.messages[data.messages.length - 1]);
        if (data.state && applySnapshot(data.state)) lastSseRef.current = Date.now();
      } catch {
        setConn((c) => (c === "error" ? c : "polling"));
      } finally {
        actionInFlightRef.current = false;
      }
    }, 40);
    return () => clearInterval(timer);
  }, [applySnapshot]);

  // toast auto-clear
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const send = useCallback((action: ClientAction) => {
    audio.resume();
    if (action.kind === "flashlight") {
      audio.play("flash");
      // Predict locally: the cone lights up on the next frame, the server confirms in the background.
      const next = !(flashPredRef.current ?? snapRef.current?.you?.flashlight ?? false);
      flashPredRef.current = next;
      lastSentFlashRef.current = next;
      setFlashPred(next);
    } else if (action.kind === "ability") audio.play("ability");
    else if (action.kind === "interact") audio.play("ui");
    actionsRef.current.push(action);
  }, []);

  /** Tell the server we are going (survives the navigation) and return to the menu. */
  const leaveRoom = useCallback(() => {
    const info = joinRef.current;
    joinRef.current = null;
    if (info) {
      void fetch("/api/input", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: info.roomId,
          playerId: info.playerId,
          token: info.token,
          actions: [{ kind: "leave" }],
        }),
      }).catch(() => undefined);
    }
    router.push("/");
  }, [router]);

  const handleIdentityChange = useCallback(
    (next: Identity) => {
      setIdentity(next);
      if (profileTimerRef.current) clearTimeout(profileTimerRef.current);
      profileTimerRef.current = setTimeout(() => {
        actionsRef.current.push({
          kind: "profile",
          arg: JSON.stringify({ name: next.name, cosmetic: next.cosmetic }),
        });
      }, 150);
    },
    [setIdentity],
  );

  const setSprint = useCallback((v: boolean) => {
    sprintRef.current = v;
  }, []);

  const setStick = useCallback((x: number, y: number, active: boolean) => {
    stickRef.current.x = x;
    stickRef.current.y = y;
    stickRef.current.active = active;
  }, []);

  const sendChat = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      send({ kind: "chat", arg: clean.slice(0, 160) });
      setChatText("");
    },
    [send],
  );

  const phase = snap?.phase ?? "lobby";
  const isHost = !!identity && !!snap && identity.playerId === snap.hostId;

  let timeLabel = "--:--";
  if (snap) {
    const total = Math.max(0, Math.floor((phase === "briefing" ? snap.phaseEndsMs : snap.timeLeftMs) / 1000));
    timeLabel = `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, "0")}`;
  }

  if (conn === "error") {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-ink px-6">
        <div className="panel max-w-md rounded-2xl p-8 text-center anim-rise">
          <div className="mb-3 text-4xl">🕯️</div>
          <h2 className="display mb-2 text-2xl text-lantern">The gate is shut</h2>
          <p className="mb-6 text-sm text-ash">{error}</p>
          <Link href="/" className="btn-shadow inline-block rounded-xl px-6 py-3 text-xs uppercase tracking-[0.25em]">
            Return to the dark
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-ink"
      onContextMenu={(e) => {
        if (touch) e.preventDefault();
      }}
    >
      {/* The canvas is permanently mounted so the render loop and input handlers always initialise. */}
      <canvas ref={canvasRef} className="game-canvas absolute inset-0 block h-full w-full" />

      {snap && phase === "lobby" && (
        <Lobby
          snap={snap}
          conn={conn === "live" ? "connected" : "reconnecting"}
          identity={identity}
          onReady={() => send({ kind: "ready" })}
          onStart={() => send({ kind: "start" })}
          onSettings={(patch) => send({ kind: "settings", arg: JSON.stringify(patch) })}
          onLeave={leaveRoom}
          onIdentity={handleIdentityChange}
        />
      )}

      {snap && (phase === "briefing" || phase === "playing") && (
        <>
          <Hud
            snap={snap}
            flashlight={flashPred ?? snap.you?.flashlight ?? false}
            timeLabel={timeLabel}
            toast={toast}
            tab={tab}
            setTab={setTab}
            chatText={chatText}
            setChatText={setChatText}
            sendChat={sendChat}
            chatLog={chatLog}
            prefs={prefs}
            updatePrefs={updatePrefs}
            touch={touch}
            onAction={send}
            onLeave={leaveRoom}
            miniRef={miniRef}
            onStick={setStick}
            onSprint={setSprint}
            briefing={phase === "briefing"}
          />
          <TitleCard snap={snap} isHost={isHost} touch={touch} onSkip={() => send({ kind: "skip" })} />
        </>
      )}

      {snap && phase === "results" && (
        <Results snap={snap} isHost={isHost} onAgain={() => send({ kind: "again" })} />
      )}

      {!snap && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/45">
          <div className="text-center anim-rise">
            <div className="display mb-3 text-3xl text-lantern title-flicker">SHADOWS</div>
            <div className="text-xs uppercase tracking-[0.4em] text-ash">entering ashgrove…</div>
          </div>
        </div>
      )}
    </div>
  );
}
