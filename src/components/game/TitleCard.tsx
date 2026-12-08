"use client";

import { useEffect, useState } from "react";
import type { Snapshot } from "@/game/types";
import { ROLES } from "@/game/roles";

export function TitleCard({
  snap,
  isHost,
  touch,
  onSkip,
}: {
  snap: Snapshot;
  isHost: boolean;
  touch: boolean;
  onSkip: () => void;
}) {
  // Only players who were present for the briefing see the reveal; late joiners skip it.
  const [fromBriefing] = useState(() => snap.phase === "briefing");
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const playing = snap.phase === "playing";
  const you = snap.you;

  useEffect(() => {
    if (!fromBriefing || !playing) return;
    const fade = setTimeout(() => setLeaving(true), 120);
    const remove = setTimeout(() => setGone(true), 680);
    return () => {
      clearTimeout(fade);
      clearTimeout(remove);
    };
  }, [fromBriefing, playing]);

  if (!fromBriefing || gone || !you) return null;
  const rd = ROLES[you.role];
  const seconds = Math.max(1, Math.ceil(snap.phaseEndsMs / 1000));

  return (
    <div
      className={`absolute inset-0 z-30 flex items-center justify-center overflow-y-auto backdrop-blur-[2px] transition-all duration-500 ${
        !playing && isHost ? "pointer-events-auto" : "pointer-events-none"
      }`}
      style={{
        background: "radial-gradient(ellipse at center, rgba(10,10,24,0.68) 0%, rgba(4,5,12,0.86) 78%)",
        opacity: leaving ? 0 : 1,
        transform: leaving ? "scale(1.03)" : "scale(1)",
      }}
    >
      <div className="scanlines relative max-w-lg px-6 py-4 text-center anim-rise">
        <div className="mb-1 text-[10px] uppercase tracking-[0.5em] text-ash">
          Ashgrove Manor · {snap.training ? "Solo Training" : "The Nightfall Protocol"}
        </div>
        <div className="mb-5 text-[11px] text-ash/80">Everyone is hiding something.</div>
        <div className="mb-2 text-5xl anim-float">{rd.icon}</div>
        <h2 className="display mb-2 text-3xl title-flicker md:text-4xl" style={{ color: rd.palette }}>
          {rd.name.toUpperCase()}
        </h2>
        <p className="mx-auto mb-5 max-w-md text-sm leading-relaxed text-[#dbe1ee]">{rd.blurb}</p>
        <div className="panel mx-auto mb-5 max-w-md rounded-xl p-4 text-left">
          <div className="mb-1 text-[10px] uppercase tracking-[0.3em] text-ash">Secret objective</div>
          <div className="mb-2 text-base font-medium text-lantern">{you.objective.title}</div>
          <div className="mb-3 text-[12px] leading-relaxed text-ash">{you.objective.hint}</div>
          <div className="mb-1 text-[10px] uppercase tracking-[0.3em] text-ash">You win by</div>
          <div className="text-[13px] text-[#e6ebf5]">{rd.winText}</div>
          {you.coverRole && (
            <div className="chip mt-3 rounded-md px-2.5 py-1.5 text-[11px] text-[#e2547a]">
              Cover identity: {ROLES[you.coverRole].name}. Nobody else sees this.
            </div>
          )}
        </div>
        <div className="flex flex-col items-center gap-3">
          <div className="text-[11px] uppercase tracking-[0.35em] text-ash">
            {playing ? "The night begins" : `Beginning in ${seconds}…`}
          </div>
          {!playing && isHost && (
            <button
              onClick={onSkip}
              className="btn-primary rounded-xl px-7 py-2.5 text-[10px] uppercase tracking-[0.28em] text-lantern"
            >
              {touch ? "Tap to begin" : "Begin now [Space]"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
