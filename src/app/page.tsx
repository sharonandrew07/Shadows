"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { InstallApp } from "@/components/menu/InstallApp";
import { MenuBackdrop } from "@/components/menu/MenuBackdrop";
import { SpritePreview } from "@/components/game/SpritePreview";
import type { ControlPref, Identity } from "@/lib/identity";
import { useInputMode } from "@/lib/inputMode";
import { useIdentity, usePrefs } from "@/lib/store";
import { BODY_COLORS, HAIR_COLORS, ACCENT_COLORS, HAT_KINDS, MASK_KINDS, ROLES } from "@/game/roles";
import { audio } from "@/lib/audio";

interface PublicRoom {
  code: string;
  players: number;
  phase: string;
  durationSec: number;
}

interface Stats {
  top: { name: string; wins: number; matches: number; escapes: number }[];
  recent: { code: string; outcome: string | null }[];
  players: number;
}

const CONTROL_OPTIONS: { id: ControlPref; label: string }[] = [
  { id: "auto", label: "Auto-detect" },
  { id: "touch", label: "Touch" },
  { id: "keyboard", label: "Keyboard" },
];

export default function Home() {
  const router = useRouter();
  const [identity, setIdentity] = useIdentity();
  const [prefs, updatePrefs] = usePrefs();
  const inputMode = useInputMode(prefs.controls);
  const [tab, setTab] = useState<"none" | "mirror" | "how" | "settings" | "rooms" | "app" | "credits">("none");
  const [code, setCode] = useState("");
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    audio.setVolume(prefs.volume, prefs.muted);
  }, [prefs.volume, prefs.muted]);

  useEffect(() => {
    fetch("/api/rooms")
      .then((r) => r.json())
      .then((d: { rooms?: PublicRoom[] }) => setRooms(d.rooms ?? []))
      .catch(() => undefined);
    fetch("/api/stats")
      .then((r) => r.json())
      .then((d: Stats) => setStats(d))
      .catch(() => undefined);
  }, []);

  const click = () => {
    audio.resume();
    audio.play("ui");
  };

  const update = (patch: Partial<Identity>) => {
    if (!identity) return;
    setIdentity({ ...identity, ...patch });
  };

  const enter = (href: string) => {
    setBusy(true);
    router.push(href);
  };

  return (
    <main className="fixed inset-0 overflow-y-auto">
      <MenuBackdrop />

      <div className="relative z-10 mx-auto flex min-h-full w-full max-w-5xl flex-col items-center px-5 py-10 md:py-16">
        <div className="mb-10 text-center anim-rise">
          <div className="mb-2 text-[10px] uppercase tracking-[0.55em] text-ash/80">a multiplayer night at</div>
          <h1
            className="display text-6xl leading-none tracking-[0.08em] text-[#f3e9d8] md:text-8xl title-flicker"
            style={{ textShadow: "0 0 30px rgba(169,125,255,0.35), 0 0 90px rgba(89,227,214,0.18)" }}
          >
            SHADOWS
          </h1>
          <div className="mt-3 text-[11px] uppercase tracking-[0.42em] text-lantern/80">Everyone is hiding something.</div>
        </div>

        <div className="mb-8 flex w-full max-w-md flex-col items-center gap-3 anim-rise">
          <button
            onClick={() => {
              click();
              enter("/play");
            }}
            disabled={busy}
            className="btn-primary group relative w-full overflow-hidden rounded-2xl py-5"
          >
            <span className="display text-lg tracking-[0.4em] text-lantern">ENTER THE NIGHT</span>
            <span className="mt-1 block text-[10px] uppercase tracking-[0.3em] text-ash">
              {busy ? "opening the gates…" : "quick match · public rooms · up to 12 players"}
            </span>
          </button>

          <div className="grid w-full grid-cols-3 gap-2.5">
            <button
              onClick={() => {
                click();
                enter("/play?mode=private");
              }}
              className="btn-shadow rounded-xl py-3.5 text-[10px] uppercase tracking-[0.22em]"
            >
              Private room
            </button>
            <button
              onClick={() => {
                click();
                enter("/play?mode=training");
              }}
              className="btn-shadow rounded-xl py-3.5 text-[10px] uppercase tracking-[0.22em] text-cyan2/90"
            >
              Solo training
            </button>
            <button
              onClick={() => {
                click();
                setTab("mirror");
              }}
              className="btn-shadow rounded-xl py-3.5 text-[10px] uppercase tracking-[0.22em]"
            >
              Your mirror
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim().length < 4) return;
              click();
              enter(`/play?code=${code.trim().toUpperCase()}`);
            }}
            className="flex w-full gap-2"
          >
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
              placeholder="ROOM CODE"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/45 px-4 py-3 text-center tracking-[0.35em] text-lantern outline-none placeholder:text-ash/40 focus:border-lantern/50"
            />
            <button type="submit" className="btn-shadow rounded-xl px-6 text-[10px] uppercase tracking-[0.28em]">
              Join
            </button>
          </form>
        </div>

        <div className="mb-8 flex flex-wrap justify-center gap-2">
          {(
            [
              ["how", "How to play"],
              ["rooms", `Rooms (${rooms.length})`],
              ["app", "Get the app"],
              ["settings", "Settings"],
              ["credits", "Credits"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => {
                click();
                const next = tab === key ? "none" : key;
                setTab(next);
                if (next === "rooms") {
                  fetch("/api/rooms")
                    .then((r) => r.json())
                    .then((d: { rooms?: PublicRoom[] }) => setRooms(d.rooms ?? []))
                    .catch(() => undefined);
                }
              }}
              className={`rounded-lg px-4 py-2 text-[10px] uppercase tracking-[0.25em] ${tab === key ? "btn-primary" : "btn-shadow"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "mirror" && identity && (
          <div className="panel anim-rise mb-8 w-full max-w-2xl rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="display text-lg text-lantern">The Mirror</h2>
              <button onClick={() => setTab("none")} className="text-ash hover:text-lantern">
                ✕
              </button>
            </div>
            <div className="flex flex-col gap-5 md:flex-row">
              <div className="shrink-0 self-start rounded-xl bg-[radial-gradient(circle_at_50%_35%,rgba(255,207,122,0.12),transparent_70%)] p-4">
                <SpritePreview cosmetic={identity.cosmetic} size={110} />
              </div>
              <div className="w-full space-y-3">
                <label className="block">
                  <span className="mb-1 block text-[10px] uppercase tracking-[0.25em] text-ash">Name</span>
                  <input
                    value={identity.name}
                    maxLength={18}
                    onChange={(e) => update({ name: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm outline-none focus:border-lantern/50"
                  />
                </label>
                {(
                  [
                    ["Coat", BODY_COLORS, "body"],
                    ["Hair", HAIR_COLORS, "hair"],
                    ["Accent", ACCENT_COLORS, "accent"],
                  ] as const
                ).map(([label, colors, key]) => (
                  <div key={key}>
                    <span className="mb-1 block text-[10px] uppercase tracking-[0.25em] text-ash">{label}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {colors.map((c, i) => (
                        <button
                          key={i}
                          onClick={() => {
                            click();
                            update({ cosmetic: { ...identity.cosmetic, [key]: i } });
                          }}
                          className={`h-6 w-6 rounded-md border ${
                            identity.cosmetic[key] === i ? "scale-110 border-lantern" : "border-white/15"
                          }`}
                          style={{ background: c }}
                          aria-label={`${label} ${i}`}
                        />
                      ))}
                    </div>
                  </div>
                ))}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="mb-1 block text-[10px] uppercase tracking-[0.25em] text-ash">Headwear</span>
                    <div className="flex flex-wrap gap-1.5">
                      {HAT_KINDS.map((h, i) => (
                        <button
                          key={h}
                          onClick={() => {
                            click();
                            update({ cosmetic: { ...identity.cosmetic, hat: i } });
                          }}
                          className={`rounded-md px-2 py-1 text-[9px] uppercase tracking-widest ${
                            identity.cosmetic.hat === i ? "btn-primary" : "btn-shadow"
                          }`}
                        >
                          {h}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="mb-1 block text-[10px] uppercase tracking-[0.25em] text-ash">Face</span>
                    <div className="flex flex-wrap gap-1.5">
                      {MASK_KINDS.map((m, i) => (
                        <button
                          key={m}
                          onClick={() => {
                            click();
                            update({ cosmetic: { ...identity.cosmetic, mask: i } });
                          }}
                          className={`rounded-md px-2 py-1 text-[9px] uppercase tracking-widest ${
                            identity.cosmetic.mask === i ? "btn-primary" : "btn-shadow"
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-ash/70">
                  Cosmetic only. Cosmetics never affect who can be trusted — that is the whole point.
                </p>
              </div>
            </div>
          </div>
        )}

        {tab === "how" && (
          <div className="panel anim-rise mb-8 w-full max-w-3xl rounded-2xl p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="display text-lg text-lantern">How to play</h2>
              <button onClick={() => setTab("none")} className="text-ash hover:text-lantern">
                ✕
              </button>
            </div>
            <p className="mb-4 text-sm leading-relaxed text-[#c8cfdd]">
              SHADOWS is a top-down stealth and social deduction game. You and up to eleven other guests are locked
              inside Ashgrove Manor during a blackout. Everyone gets a secret role, three abilities and a private
              objective. Only one of those is ever shown to anybody else.
            </p>
            <div className="mb-5 grid gap-3 md:grid-cols-2">
              {Object.values(ROLES).map((r) => (
                <div key={r.id} className="chip rounded-xl p-3">
                  <div className="mb-1 flex items-center gap-2">
                    <span>{r.icon}</span>
                    <span className="text-sm font-semibold" style={{ color: r.palette }}>
                      {r.name}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-ash">{r.blurb}</p>
                </div>
              ))}
            </div>
            <ul className="mb-4 list-disc space-y-1.5 pl-5 text-[12px] text-ash">
              <li>Darkness hides you, light exposes you, running makes noise, noise brings guards.</li>
              <li>Cameras trip alarms if you are lit in a restricted room or sprinting past them.</li>
              <li>Hiding spots, vents, lockpicks and keycards give you alternate routes into the Vault.</li>
              <li>Sixteen NPCs wander the house. Players look almost identical to them. Use that.</li>
              <li>Random world events — blackouts, lockdowns, false alarms — will ruin somebody&apos;s plan.</li>
            </ul>
            <div className="border-t border-white/10 pt-3 text-[11px] text-ash/70">
              <strong className="text-lantern">Desktop:</strong> WASD / arrows · Shift sprint · E interact · Space / Q / R
              abilities · F flashlight · Tab dossier · Esc settings · Enter chat
              <br />
              <strong className="text-lantern">Touch:</strong> press and drag anywhere on the left side to move · tap the
              world to face that way · right-hand buttons for abilities, Run, torch and Use. Controls switch between
              touch and keyboard automatically.
            </div>
          </div>
        )}

        {tab === "rooms" && (
          <div className="panel anim-rise mb-8 w-full max-w-2xl rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="display text-lg text-lantern">Open rooms</h2>
              <button onClick={() => setTab("none")} className="text-ash hover:text-lantern">
                ✕
              </button>
            </div>
            {rooms.length === 0 && (
              <p className="text-sm text-ash">
                No public rooms are waiting right now. Press <span className="text-lantern">Enter the Night</span> and one
                will be created for you — then share the code.
              </p>
            )}
            <div className="space-y-2">
              {rooms.map((r) => (
                <button
                  key={r.code}
                  onClick={() => {
                    click();
                    enter(`/play?code=${r.code}`);
                  }}
                  className="btn-shadow flex w-full items-center justify-between rounded-xl px-4 py-3 text-left"
                >
                  <span className="display tracking-[0.3em] text-lantern">{r.code}</span>
                  <span className="text-[11px] text-ash">
                    {r.players} guest{r.players === 1 ? "" : "s"} · {r.phase === "lobby" ? "in the lobby" : r.phase} ·{" "}
                    {r.durationSec / 60} min
                  </span>
                </button>
              ))}
            </div>
            {stats && stats.players > 0 && (
              <div className="mt-4 border-t border-white/10 pt-3 text-[11px] text-ash">
                {stats.players} players have walked these halls. Top of the pile:{" "}
                {stats.top
                  .slice(0, 3)
                  .map((t) => `${t.name} (${t.wins})`)
                  .join(" · ") || "nobody yet"}
              </div>
            )}
          </div>
        )}

        {tab === "settings" && (
          <div className="panel anim-rise mb-8 w-full max-w-md rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="display text-lg text-lantern">Settings</h2>
              <button onClick={() => setTab("none")} className="text-ash hover:text-lantern">
                ✕
              </button>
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
                onChange={(e) => updatePrefs({ volume: Number(e.target.value) })}
                className="w-full accent-[#ffcf7a]"
              />
            </label>
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm text-ash">Mute everything</span>
              <button
                onClick={() => {
                  click();
                  updatePrefs({ muted: !prefs.muted });
                }}
                className={`rounded-lg px-3 py-1.5 text-xs uppercase tracking-widest ${prefs.muted ? "btn-primary" : "btn-shadow"}`}
              >
                {prefs.muted ? "Muted" : "Sound on"}
              </button>
            </div>
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm text-ash">Show minimap in game</span>
              <button
                onClick={() => {
                  click();
                  updatePrefs({ showMinimap: !prefs.showMinimap });
                }}
                className={`rounded-lg px-3 py-1.5 text-xs uppercase tracking-widest ${prefs.showMinimap ? "btn-primary" : "btn-shadow"}`}
              >
                {prefs.showMinimap ? "On" : "Off"}
              </button>
            </div>
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm text-ash">Controls</span>
                <span className="text-[10px] uppercase tracking-[0.2em] text-lantern">
                  {inputMode === "touch" ? "Touch active" : "Keyboard active"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {CONTROL_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => {
                      click();
                      updatePrefs({ controls: o.id });
                    }}
                    className={`rounded-lg py-2.5 text-[10px] uppercase tracking-[0.16em] ${
                      prefs.controls === o.id ? "btn-primary text-lantern" : "btn-shadow"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-ash/70">
                Auto-detect follows whatever you used last: touch the screen for the on-screen thumb-stick, press a key
                on a connected keyboard for the key bar. Pick Touch or Keyboard to lock it.
              </p>
            </div>
            <p className="text-[11px] text-ash/70">
              Tip: tap anywhere on the menu once to unlock audio in your browser.
            </p>
          </div>
        )}

        {tab === "app" && (
          <div className="panel anim-rise mb-8 w-full max-w-lg rounded-2xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="display text-lg text-lantern">Get the app</h2>
              <button onClick={() => setTab("none")} className="text-ash hover:text-lantern">
                ✕
              </button>
            </div>
            <InstallApp onInteract={click} />
          </div>
        )}

        {tab === "credits" && (
          <div className="panel anim-rise mb-8 w-full max-w-lg rounded-2xl p-5 text-sm leading-relaxed text-ash">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="display text-lg text-lantern">Credits</h2>
              <button onClick={() => setTab("none")} className="text-ash hover:text-lantern">
                ✕
              </button>
            </div>
            <p className="mb-2">
              SHADOWS is an original multiplayer stealth &amp; social deduction game. Everything you see is drawn
              procedurally at runtime — every sprite, every light, every sound is generated in the browser.
            </p>
            <p className="mb-2">
              Map: <span className="text-lantern">Ashgrove Manor</span>. Mode:{" "}
              <span className="text-lantern">The Nightfall Protocol</span>.
            </p>
            <p className="text-[11px] text-ash/70">
              No proprietary assets, no third-party art, no tracking. Roles, objectives, spawns, item locations, locks and
              world events are re-rolled every single match.
            </p>
          </div>
        )}

        <footer className="mt-auto pt-8 text-center text-[10px] uppercase tracking-[0.35em] text-ash/40">
          trust is your greatest weakness
        </footer>
      </div>
    </main>
  );
}
