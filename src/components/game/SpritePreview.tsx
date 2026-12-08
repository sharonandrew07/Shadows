"use client";

import { useEffect, useRef } from "react";
import type { Cosmetic } from "@/game/types";
import { BODY_COLORS, HAIR_COLORS, ACCENT_COLORS, HAT_KINDS, MASK_KINDS } from "@/game/roles";

export function SpritePreview({ cosmetic, size = 76 }: { cosmetic: Cosmetic; size?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size * dpr;
    c.height = size * dpr;
    c.style.width = size + "px";
    c.style.height = size + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const s = size / 64;
    ctx.translate(size / 2, size / 2);
    ctx.scale(s * 1.5, s * 1.5);
    const bodyCol = BODY_COLORS[cosmetic.body % BODY_COLORS.length];
    const hairCol = HAIR_COLORS[cosmetic.hair % HAIR_COLORS.length];
    const accentCol = ACCENT_COLORS[cosmetic.accent % ACCENT_COLORS.length];
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.beginPath();
    ctx.ellipse(0, 12, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.ellipse(0, 0, 12, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accentCol;
    ctx.fillRect(-10, -2, 20, 4);
    ctx.fillStyle = "#c8a07a";
    ctx.beginPath();
    ctx.arc(1, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hairCol;
    ctx.beginPath();
    ctx.arc(0, 0, 7.2, Math.PI * 0.55, Math.PI * 1.45);
    ctx.fill();
    const hat = HAT_KINDS[cosmetic.hat % HAT_KINDS.length];
    if (hat === "cap") {
      ctx.fillStyle = accentCol;
      ctx.beginPath();
      ctx.arc(1, -1, 7, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(6, -3, 6, 6);
    } else if (hat === "wide") {
      ctx.fillStyle = "#2b2b33";
      ctx.beginPath();
      ctx.ellipse(1, -2, 12, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (hat === "beanie") {
      ctx.fillStyle = accentCol;
      ctx.beginPath();
      ctx.arc(1, -2, 7, Math.PI, Math.PI * 2);
      ctx.fill();
    } else if (hat === "hood") {
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    const mask = MASK_KINDS[cosmetic.mask % MASK_KINDS.length];
    if (mask === "bandana") {
      ctx.fillStyle = "#7d2b3a";
      ctx.fillRect(1, -6, 7, 12);
    } else if (mask === "visor") {
      ctx.fillStyle = "rgba(89,227,214,0.6)";
      ctx.fillRect(4, -6, 4, 12);
    } else if (mask === "glasses") {
      ctx.strokeStyle = "#c8cfdd";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(4, 0, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }, [cosmetic, size]);
  return <canvas ref={ref} className="rounded-lg" />;
}
