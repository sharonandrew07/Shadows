"use client";

import { useEffect, useRef } from "react";

interface P {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  hue: string;
}

export function MenuBackdrop() {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let w = 0;
    let h = 0;
    const parts: P[] = [];

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const spawn = () => {
      const v = Math.random();
      parts.push({
        x: Math.random() * w,
        y: h + Math.random() * 80,
        vx: (Math.random() - 0.5) * 12,
        vy: -12 - Math.random() * 26,
        r: 0.6 + Math.random() * 2.1,
        a: 0,
        hue: v > 0.78 ? "rgba(169,125,255," : v > 0.55 ? "rgba(255,207,122," : "rgba(200,207,221,",
      });
    };
    for (let i = 0; i < 130; i++) {
      spawn();
      parts[i].y = Math.random() * h;
    }

    // manor silhouette geometry (relative)
    const drawManor = (scale: number, baseY: number, alpha: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#04050a";
      const bw = 620 * scale;
      const bh = 210 * scale;
      const x = w / 2 - bw / 2;
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.lineTo(x, baseY - bh * 0.55);
      ctx.lineTo(x + bw * 0.12, baseY - bh * 0.62);
      ctx.lineTo(x + bw * 0.16, baseY - bh);
      ctx.lineTo(x + bw * 0.24, baseY - bh);
      ctx.lineTo(x + bw * 0.28, baseY - bh * 0.62);
      ctx.lineTo(x + bw * 0.46, baseY - bh * 0.72);
      ctx.lineTo(x + bw * 0.5, baseY - bh * 1.02);
      ctx.lineTo(x + bw * 0.54, baseY - bh * 0.72);
      ctx.lineTo(x + bw * 0.72, baseY - bh * 0.62);
      ctx.lineTo(x + bw * 0.76, baseY - bh);
      ctx.lineTo(x + bw * 0.84, baseY - bh);
      ctx.lineTo(x + bw * 0.88, baseY - bh * 0.62);
      ctx.lineTo(x + bw, baseY - bh * 0.55);
      ctx.lineTo(x + bw, baseY);
      ctx.closePath();
      ctx.fill();
      // windows
      ctx.fillStyle = "rgba(255,207,122,0.16)";
      const rows = [0.22, 0.44];
      for (const ry of rows) {
        for (let i = 0; i < 11; i++) {
          const wx = x + bw * (0.06 + i * 0.088);
          const wy = baseY - bh * (0.95 - ry);
          ctx.fillRect(wx, wy, 16 * scale, 22 * scale);
        }
      }
      ctx.restore();
    };

    const drawWalker = (px: number, baseY: number, scale: number, t: number, alpha: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#020306";
      const s = scale;
      const swing = Math.sin(t * 3 + px) * 3 * s;
      ctx.beginPath();
      ctx.ellipse(px, baseY - 26 * s, 9 * s, 7 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px + 1 * s, baseY - 26 * s, 5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(px - 5 * s, baseY - 20 * s, 3 * s, 20 * s + swing * 0.2);
      ctx.fillRect(px + 2 * s, baseY - 20 * s, 3 * s, 20 * s - swing * 0.2);
      ctx.restore();
    };

    const draw = () => {
      const now = performance.now() / 1000;
      ctx.clearRect(0, 0, w, h);

      // sky
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#080711");
      sky.addColorStop(0.45, "#0d0c1c");
      sky.addColorStop(0.72, "#161233");
      sky.addColorStop(1, "#05060b");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // moon
      const mx = w * 0.78;
      const my = h * 0.2;
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, 190);
      mg.addColorStop(0, "rgba(220,230,255,0.5)");
      mg.addColorStop(0.12, "rgba(190,205,245,0.16)");
      mg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, 190, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(226,234,255,0.85)";
      ctx.beginPath();
      ctx.arc(mx, my, 26, 0, Math.PI * 2);
      ctx.fill();

      // ground fog
      for (let i = 0; i < 3; i++) {
        const fy = h - 60 + i * 22;
        const fg = ctx.createLinearGradient(0, fy - 30, 0, fy + 30);
        fg.addColorStop(0, "rgba(20,26,48,0)");
        fg.addColorStop(0.5, `rgba(28,34,60,${0.16 + i * 0.05})`);
        fg.addColorStop(1, "rgba(20,26,48,0)");
        ctx.fillStyle = fg;
        const off = (Math.sin(now * 0.14 + i) * 60 + i * 40) % w;
        ctx.fillRect(-off, fy - 30, w * 2, 60);
      }

      drawManor(1, h * 0.74, 0.95);

      // walking silhouettes
      const walkers = 3;
      for (let i = 0; i < walkers; i++) {
        const speed = 26 + i * 9;
        const span = w + 260;
        const px = ((now * speed + i * 400) % span) - 130;
        drawWalker(px, h * 0.79, 0.9 + i * 0.16, now + i * 2, 0.5 - i * 0.12);
      }

      // lantern glow sweeping
      const lx = w * (0.5 + Math.sin(now * 0.23) * 0.34);
      const ly = h * 0.7;
      const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, 300);
      const flick = 0.55 + Math.sin(now * 7.3) * 0.08 + Math.sin(now * 2.1) * 0.06;
      lg.addColorStop(0, `rgba(255,196,110,${0.22 * flick})`);
      lg.addColorStop(0.4, `rgba(200,140,70,${0.09 * flick})`);
      lg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, 300, 0, Math.PI * 2);
      ctx.fill();

      // particles
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const p of parts) {
        p.x += p.vx * 0.016;
        p.y += p.vy * 0.016;
        p.a = Math.min(0.75, p.a + 0.006);
        if (p.y < -20) {
          p.y = h + 20;
          p.x = Math.random() * w;
          p.a = 0;
        }
        if (p.x < -20) p.x = w + 20;
        if (p.x > w + 20) p.x = -20;
        ctx.fillStyle = `${p.hue}${p.a * 0.5})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // vignette
      const vg = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.25, w / 2, h * 0.5, Math.max(w, h) * 0.8);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, "rgba(0,0,0,0.85)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden />;
}
