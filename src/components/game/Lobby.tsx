"use client";

import { useState } from "react";
import type { RoleId, Snapshot } from "@/game/types";
import { BODY_COLORS, HAIR_COLORS, ACCENT_COLORS, HAT_KINDS, MASK_KINDS, ROLE_LIST } from "@/game/roles";
import { SpritePreview } from "./SpritePreview";
import type { Identity } from "@/lib/identity";
import { audio } from "@/lib/audio";

interface SettingsPatch {
  durationSec?: number;
  isPublic?: boolean;
  preferredRole?: RoleId | "random";
}

interface Props {
  snap: Snapshot;
  conn: string;
  identity: Identity | null;
  onReady: () => void;
  onStart: () => void;
  onSettings: (patch: SettingsPatch) => void;
  onLeave: () => void;
  onIdentity: (i: Identity) => void;
}

function Swatches({
  colors,
  value,
  onChange,
}: {
  colors: string[];
  value: number;
  onChange: (i: number) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((c, i) => (
        <button
          key={i}
          onClick={() => {
            onChange(i);
            audio.resume();
            audio.play("ui");
          }}
          className={`h-6 w-6 rounded-md border transition-transform ${
            value === i ? "scale-110 border-[#ffcf7a]" : "border-white/15 hover:border-white/40"
          }`}
          style={{ background: c }}
          aria-label={`option ${i}`}
        />
      ))}
    </div>
  );
}

const DURATIONS = [120, 180, 300, 480];

export function Lobby({ snap, conn, identity, onReady, onStart, onSettings, onLeave, onIdentity }: Props) {
  const [tab, setTab] = useState<"roster" | "mirror" | "brief">("roster");
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const me = snap.lobby.find((p) => p.id === identity?.playerId);
  const isHost = identity?.playerId === snap.hostId;
  const ready = !!me?.ready;
  const countdown = snap.timeLeftMs > 0;
  const connectedCount = snap.lobby.filter((p) => p.connected).length;
  const enough = connectedCount >= snap.settings.minPlayers;

  const update = (patch: Partial<Identity>) => {
    if (!identity) return;
    onIdentity({ ...identity, ...patch });
  };

  const copyText = (text: string, kind: "code" | "link") => {
    void navigator.clipboard?.writeText(text);
    audio.resume();
    audio.play("ui");
    setCopied(kind);
    setTimeout(() => setCopied((c) => (c === kind ? null : c)), 1800);
  };

  return (
    <div className="absolute inset-0 z-20 flex flex-col overflow-y-auto bg-[radial-gradient(ellipse_at_top,rgba(20,18,48,0.82)_0%,rgba(5,6,11,0.88)_65%)] px-4 py-6 md:px-8">
      <div className="mx-auto w-full max-w-5xl">
        <div className="mb-5 text-center">
          <div className="display text-[11px] tracking-[0.5em] text-ash">THE NIGHTFALL PROTOCOL</div>
          <h1 className="display mb-1 text-3xl text-lantern title-flicker md:text-4xl">ASHGROVE MANOR</h1>
          <div className="text-[11px] text-ash/80">Trust is your greatest weakness.</div>
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-center gap-2.5">
          <div className="panel flex items-center gap-2.5 rounded-xl px-4 py-2">
            <span className="text-[9px] uppercase tracking-[0.25em] text-ash">Room</span>
            <span className="display text-xl tracking-[0.35em] text-lantern">{snap.code}</span>
            <button
              onClick={() => copyText(snap.code, "code")}
              className="btn-shadow rounded-md px-2 py-1 text-[10px] uppercase tracking-widest"
            >
              {copied === "code" ? "Copied" : "Copy"}
            </button>
            <button
              onClick={() => copyText(`${window.location.origin}/play?code=${snap.code}`, "link")}
              className="btn-shadow rounded-md px-2 py-1 text-[10px] uppercase tracking-widest text-ash hover:text-lantern"
            >
              {copied === "link" ? "Link copied" : "Invite link"}
            </button>
          </div>
          <div className="chip rounded-xl px-3 py-2 text-[10px] uppercase tracking-[0.2em] text-ash">
            {connectedCount} / {snap.settings.maxPlayers} guests · {snap.isPublic ? "public" : "private"} · {conn}
          </div>
          <div className="chip rounded-xl px-3 py-2 text-[10px] uppercase tracking-[0.2em] text-ash">
            {Math.round(snap.settings.durationSec / 60)} min night
          </div>
        </div>

        {isHost && (
          <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
            <div className="chip flex items-center gap-1 rounded-xl px-2 py-1">
              <span className="px-1.5 text-[9px] uppercase tracking-[0.2em] text-ash">Night:</span>
              {DURATIONS.map((sec) => (
                <button
                  key={sec}
                  onClick={() => {
                    audio.resume();
                    audio.play("ui");
                    onSettings({ durationSec: sec });
                  }}
                  className={`rounded-md px-2 py-0.5 text-[10px] uppercase ${
                    snap.settings.durationSec === sec ? "btn-primary text-lantern" : "text-ash hover:text-white"
                  }`}
                >
                  {sec / 60}m
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                audio.resume();
                audio.play("ui");
                onSettings({ isPublic: !snap.isPublic });
              }}
              className="btn-shadow rounded-xl px-3 py-1.5 text-[10px] uppercase tracking-[0.2em] text-ash hover:text-lantern"
            >
              Visibility: <span className="text-lantern">{snap.isPublic ? "Public" : "Private"}</span>
            </button>
            {connectedCount === 1 && (
              <div className="chip flex flex-wrap items-center gap-1 rounded-xl px-2 py-1">
                <span className="px-1.5 text-[9px] uppercase tracking-[0.2em] text-ash">Solo role:</span>
                <button
                  onClick={() => onSettings({ preferredRole: "random" })}
                  className={`rounded-md px-2 py-0.5 text-[10px] uppercase ${
                    (snap.settings.preferredRole ?? "random") === "random"
                      ? "btn-primary text-lantern"
                      : "text-ash hover:text-white"
                  }`}
                >
                  Auto
                </button>
                {ROLE_LIST.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => onSettings({ preferredRole: r.id })}
                    className={`rounded-md px-2 py-0.5 text-[10px] ${
                      snap.settings.preferredRole === r.id ? "btn-primary text-lantern" : "text-ash hover:text-white"
                    }`}
                  >
                    {r.icon} {r.id === "shadow" ? "Shadow" : r.name.split(" ")[0]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="mb-4 flex justify-center gap-2">
          {(["roster", "mirror", "brief"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-4 py-1.5 text-[10px] uppercase tracking-[0.25em] ${
                tab === t ? "btn-primary" : "btn-shadow"
              }`}
            >
              {t === "roster" ? "Roster" : t === "mirror" ? "Mirror" : "How to play"}
            </button>
          ))}
        </div>

        {tab === "roster" && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {snap.lobby.map((p) => (
              <div key={p.id} className="panel anim-rise flex flex-col items-center rounded-xl p-3">
                <SpritePreview cosmetic={p.cosmetic} size={64} />
                <div className="mt-2 max-w-full truncate text-sm text-[#e6ebf5]">{p.name}</div>
                <div className="mt-1 flex items-center gap-1.5">
                  {p.isHost && <span className="text-[9px] uppercase tracking-widest text-lantern">host</span>}
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      !p.connected ? "bg-[#e0324b]" : p.ready ? "bg-[#8fd14f]" : "bg-[#8b93ad]"
                    }`}
                  />
                  <span className="text-[9px] uppercase tracking-widest text-ash">
                    {!p.connected ? "away" : p.ready ? "ready" : "…"}
                  </span>
                </div>
              </div>
            ))}
            {Array.from({
              length: Math.max(0, (snap.lobby.length <= 6 ? 6 : snap.settings.maxPlayers) - snap.lobby.length),
            }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-black/20 p-3 text-ash/35"
                style={{ minHeight: 132 }}
              >
                <div className="text-2xl">🕯</div>
                <div className="mt-2 text-[10px] uppercase tracking-[0.2em]">open seat</div>
              </div>
            ))}
          </div>
        )}

        {tab === "mirror" && identity && (
          <div className="panel mx-auto max-w-2xl rounded-2xl p-5">
            <div className="flex flex-col items-center gap-5 md:flex-row md:items-start">
              <div className="shrink-0 rounded-xl bg-[radial-gradient(circle_at_50%_35%,rgba(255,207,122,0.12),transparent_70%)] p-4">
                <SpritePreview cosmetic={identity.cosmetic} size={110} />
              </div>
              <div className="w-full space-y-3">
                <label className="block">
                  <span className="mb-1 block text-[10px] uppercase tracking-[0.25em] text-ash">Your name</span>
                  <input
                    value={identity.name}
                    maxLength={18}
                    onChange={(e) => update({ name: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm outline-none focus:border-[#ffcf7a]/50"
                  />
                </label>
                <div>
                  <span className="mb-1 block text-[10px] uppercase tracking-[0.25em] text-ash">Coat</span>
                  <Swatches
                    colors={BODY_COLORS}
                    value={identity.cosmetic.body}
                    onChange={(i) => update({ cosmetic: { ...identity.cosmetic, body: i } })}
                  />
                </div>
                <div>
                  <span className="mb-1 block text-[10px] uppercase tracking-[0.25em] text-ash">Hair</span>
                  <Swatches
                    colors={HAIR_COLORS}
                    value={identity.cosmetic.hair}
                    onChange={(i) => update({ cosmetic: { ...identity.cosmetic, hair: i } })}
                  />
                </div>
                <div>
                  <span className="mb-1 block text-[10px] uppercase tracking-[0.25em] text-ash">Accent</span>
                  <Swatches
                    colors={ACCENT_COLORS}
                    value={identity.cosmetic.accent}
                    onChange={(i) => update({ cosmetic: { ...identity.cosmetic, accent: i } })}
                  />
                </div>
                <div>
                  <span className="mb-1 block text-[10px] uppercase tracking-[0.25em] text-ash">Headwear</span>
                  <div className="flex flex-wrap gap-1.5">
                    {HAT_KINDS.map((h, i) => (
                      <button
                        key={h}
                        onClick={() => update({ cosmetic: { ...identity.cosmetic, hat: i } })}
                        className={`rounded-md px-2.5 py-1 text-[10px] uppercase tracking-widest ${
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
                        onClick={() => update({ cosmetic: { ...identity.cosmetic, mask: i } })}
                        className={`rounded-md px-2.5 py-1 text-[10px] uppercase tracking-widest ${
                          identity.cosmetic.mask === i ? "btn-primary" : "btn-shadow"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[11px] text-ash/70">Changes sync live to everyone in the room.</p>
              </div>
            </div>
          </div>
        )}

        {tab === "brief" && (
          <div className="panel mx-auto max-w-2xl rounded-2xl p-5 text-sm leading-relaxed text-ash">
            <p className="mb-3 text-[#e6ebf5]">
              A blackout has hit Ashgrove Manor. Up to twelve guests are inside. Some of them are not guests.
            </p>
            <ul className="mb-4 list-disc space-y-1.5 pl-5">
              <li>You are secretly assigned a role, three abilities and a private objective. Nobody else sees them.</li>
              <li>
                <span className="text-[#5ad1c0]">Infiltrators</span> want the Ashgrove Relic out of the Vault and out of
                the grounds.
              </li>
              <li>
                <span className="text-[#e0a53a]">Hunters</span> want intruders marked and detained (E, or the Use button), and the lights
                burning until dawn.
              </li>
              <li>
                <span className="text-[#a97dff]">Living Shadows</span> want the Relic to stay inside and darkness to
                spread.
              </li>
              <li>
                <span className="text-[#e2547a]">Impostors</span> and{" "}
                <span className="text-[#8fd14f]">Independents</span> have agendas of their own.
              </li>
            </ul>
            <p className="mb-3">
              Light reveals. Darkness hides. Running is loud. Guards investigate noise, cameras trip alarms, and sixteen
              AI guests wander the house looking almost just like players.
            </p>
            <div className="mt-4 border-t border-white/10 pt-3 text-[11px] text-ash/70">
              Desktop: WASD / arrows · Mouse aim · Shift sprint · E interact · Space / Q / R abilities · F flashlight ·
              Tab dossier · Enter chat · Esc settings.
              <br />
              Touch: press and drag anywhere on the left side to move; the right-hand buttons are abilities, Run, torch
              and Use. The game switches between touch and keyboard controls by itself.
            </div>
          </div>
        )}

        <div className="sticky bottom-0 mt-6 flex flex-wrap items-center justify-center gap-3 pb-2">
          <button
            onClick={() => {
              audio.resume();
              onReady();
            }}
            className={`rounded-xl px-8 py-3.5 text-xs uppercase tracking-[0.3em] ${
              ready ? "btn-primary" : "btn-shadow"
            }`}
          >
            {ready ? (countdown ? "Hold on…" : "Ready — waiting") : "I'm ready"}
          </button>
          {isHost && (
            <button
              onClick={() => {
                audio.resume();
                onStart();
              }}
              className={`rounded-xl px-6 py-3.5 text-xs uppercase tracking-[0.3em] ${
                enough ? "btn-primary text-lantern" : "btn-shadow text-lantern"
              }`}
            >
              {enough ? "Start match" : "Start solo now"}
            </button>
          )}
          <button
            onClick={onLeave}
            className="btn-shadow rounded-xl px-5 py-3.5 text-xs uppercase tracking-[0.3em] text-ash"
          >
            Leave
          </button>
        </div>

        {countdown && (
          <div className="mt-4 text-center">
            <div className="display text-4xl text-lantern title-flicker">
              {Math.max(1, Math.ceil(snap.timeLeftMs / 1000))}
            </div>
            <div className="text-[10px] uppercase tracking-[0.4em] text-ash">the doors are closing</div>
          </div>
        )}
        {!enough && !countdown && (
          <div className="mt-4 text-center text-[11px] text-ash/75">
            Share code <span className="text-lantern">{snap.code}</span> to play with friends (2–12 players), or press{" "}
            <span className="text-lantern">Start solo now</span> to explore Ashgrove with AI guests &amp; guards.
          </div>
        )}
      </div>
    </div>
  );
}
