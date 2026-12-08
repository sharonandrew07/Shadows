"use client";

import Link from "next/link";
import { useEffect } from "react";
import type { Snapshot } from "@/game/types";
import { ROLES } from "@/game/roles";
import { audio } from "@/lib/audio";

interface Props {
  snap: Snapshot;
  onAgain: () => void;
  isHost: boolean;
}

export function Results({ snap, onAgain, isHost }: Props) {
  const res = snap.results;
  useEffect(() => {
    const me = res?.players.find((p) => p.id === snap.you?.i);
    audio.stopAmbience();
    if (me?.won) audio.play("win");
    else audio.play("lose");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!res) return null;
  const me = res.players.find((p) => p.id === snap.you?.i);

  return (
    <div className="absolute inset-0 z-30 overflow-y-auto bg-[radial-gradient(ellipse_at_top,#1a1230_0%,#05060b_65%)] px-4 py-8">
      <div className="mx-auto w-full max-w-3xl">
        <div className="mb-6 text-center anim-rise">
          <div className="text-[10px] uppercase tracking-[0.5em] text-ash">The night is over</div>
          <h2 className="display mb-2 mt-1 text-3xl text-lantern title-flicker md:text-4xl">{res.outcome}</h2>
          <p className="mx-auto max-w-lg text-sm leading-relaxed text-ash">{res.outcomeBlurb}</p>
          {me && (
            <div
              className="panel mx-auto mt-4 inline-flex flex-col items-center rounded-2xl px-8 py-4"
              style={{ borderColor: me.won ? "rgba(143,209,79,0.4)" : "rgba(224,50,75,0.35)" }}
            >
              <span className="text-[10px] uppercase tracking-[0.3em] text-ash">
                {me.won ? "You got what you came for" : "You leave with nothing"}
              </span>
              <span className="display text-2xl" style={{ color: me.won ? "#8fd14f" : "#e0324b" }}>
                {me.won ? "VICTORY" : "DEFEAT"}
              </span>
              <span className="mt-1 text-[11px] text-ash">
                {ROLES[me.role].name} · {me.objectiveDone ? "objective complete" : "objective failed"}
              </span>
            </div>
          )}
        </div>

        <div className="panel mb-4 rounded-2xl p-4">
          <div className="mb-3 text-[10px] uppercase tracking-[0.3em] text-ash">Everyone&apos;s masks, off</div>
          <div className="space-y-1.5">
            {res.players.map((p) => (
              <div
                key={p.id}
                className="anim-slide flex flex-wrap items-center gap-2 rounded-xl px-3 py-2"
                style={{
                  background: p.won ? "rgba(30,90,60,0.22)" : "rgba(30,20,34,0.5)",
                  border: `1px solid ${p.won ? "rgba(143,209,79,0.28)" : "rgba(255,255,255,0.06)"}`,
                }}
              >
                <span className="text-base leading-none">{ROLES[p.role].icon}</span>
                <span className="w-28 shrink-0 truncate text-sm text-[#e6ebf5]">{p.name}</span>
                <span className="w-32 shrink-0 text-[11px]" style={{ color: ROLES[p.role].palette }}>
                  {p.roleName}
                </span>
                <span className="min-w-[150px] flex-1 truncate text-[11px] text-ash">
                  {p.objective} {p.objectiveDone ? "✓" : "✕"}
                </span>
                <div className="flex shrink-0 gap-1.5 text-[9px] uppercase tracking-widest">
                  {p.escaped && <span className="chip rounded px-1.5 py-0.5 text-[#8fd14f]">escaped</span>}
                  {p.captured && <span className="chip rounded px-1.5 py-0.5 text-[#e0324b]">detained</span>}
                  {!p.survived && !p.captured && <span className="chip rounded px-1.5 py-0.5 text-ash">gone</span>}
                  <span className="chip rounded px-1.5 py-0.5 text-ash">
                    {p.stats.disables} sabotage · {p.stats.distance / 32 | 0}m
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {res.highlights.length > 0 && (
          <div className="panel mb-4 rounded-2xl p-4">
            <div className="mb-2 text-[10px] uppercase tracking-[0.3em] text-ash">What happened tonight</div>
            <ul className="space-y-1 text-[12px] text-[#c8cfdd]/90">
              {res.highlights.map((h, i) => (
                <li key={i}>· {h}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mb-8 flex flex-wrap items-center justify-center gap-3">
          {isHost ? (
            <button onClick={onAgain} className="btn-primary rounded-xl px-8 py-3.5 text-xs uppercase tracking-[0.3em]">
              Same room, new night
            </button>
          ) : (
            <span className="chip rounded-xl px-6 py-3.5 text-[10px] uppercase tracking-[0.3em] text-ash">
              waiting for the host to restart
            </span>
          )}
          <Link href="/" className="btn-shadow rounded-xl px-6 py-3.5 text-xs uppercase tracking-[0.3em]">
            Main menu
          </Link>
        </div>
      </div>
    </div>
  );
}
