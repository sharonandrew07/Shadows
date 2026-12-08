"use client";

import { useState, useSyncExternalStore } from "react";

/** Chromium's install prompt event (not yet in the DOM typings). */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    /** Captured by the boot script in the root layout before React hydrates. */
    __shadowsInstall?: InstallPromptEvent | null;
  }
}

type InstallState = "installed" | "ready" | "manual";

const listeners = new Set<() => void>();
let hooked = false;
let justInstalled = false;

function notify() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  if (!hooked) {
    hooked = true;
    window.addEventListener("shadows-installable", notify);
    window.addEventListener("appinstalled", () => {
      justInstalled = true;
      window.__shadowsInstall = null;
      notify();
    });
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): InstallState {
  const mq = (q: string) => window.matchMedia(q).matches;
  const launchedAsApp =
    mq("(display-mode: standalone)") ||
    mq("(display-mode: minimal-ui)") ||
    (mq("(display-mode: fullscreen)") && !document.fullscreenElement) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (justInstalled || launchedAsApp) return "installed";
  return window.__shadowsInstall ? "ready" : "manual";
}

const getServerSnapshot = (): InstallState => "manual";

function isAppleTouchDevice() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

export function InstallApp({ onInteract }: { onInteract: () => void }) {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [note, setNote] = useState<string | null>(null);

  const install = async () => {
    onInteract();
    const evt = window.__shadowsInstall;
    if (!evt) return;
    await evt.prompt();
    const choice = await evt.userChoice;
    window.__shadowsInstall = null;
    notify();
    setNote(
      choice.outcome === "accepted"
        ? "Installing — look for SHADOWS on your home screen."
        : "No problem. Your browser will offer it again later, or use the menu steps below.",
    );
  };

  return (
    <div className="text-sm leading-relaxed text-ash">
      {state === "installed" ? (
        <p className="mb-4 text-[#b8f0cd]">
          SHADOWS is installed on this device. Launch it from your home screen or app list — it opens fullscreen,
          without the browser bars.
        </p>
      ) : (
        <>
          <p className="mb-4 text-[#c8cfdd]">
            Install SHADOWS as an app: it gets its own icon, opens fullscreen and starts faster. Nothing to pay and no
            store account needed.
          </p>
          <button
            onClick={install}
            disabled={state !== "ready"}
            className={`mb-2 w-full rounded-xl py-4 text-xs uppercase tracking-[0.3em] ${
              state === "ready" ? "btn-primary text-lantern" : "btn-shadow cursor-not-allowed text-ash/60"
            }`}
          >
            {state === "ready" ? "Install SHADOWS" : "Install from your browser menu"}
          </button>
          {note && <p className="mb-3 text-[12px] text-lantern">{note}</p>}
          {state === "manual" && (
            <div className="chip mb-4 rounded-xl p-3 text-[12px] leading-relaxed">
              {isAppleTouchDevice() ? (
                <p>
                  <span className="text-lantern">iPad / iPhone (Safari):</span> tap the Share button, then{" "}
                  <span className="text-[#e6ebf5]">Add to Home Screen</span>.
                </p>
              ) : (
                <>
                  <p className="mb-1.5">
                    <span className="text-lantern">Android tablet or phone (Chrome):</span> open the ⋮ menu and choose{" "}
                    <span className="text-[#e6ebf5]">Install app</span> or{" "}
                    <span className="text-[#e6ebf5]">Add to Home screen</span>.
                  </p>
                  <p>
                    <span className="text-lantern">Computer (Chrome / Edge):</span> click the install icon at the right
                    of the address bar.
                  </p>
                </>
              )}
            </div>
          )}
        </>
      )}

      <p className="mb-4 text-[12px] text-ash/80">
        Every match runs on the live server, so the app needs an internet connection to play. Install it from the
        address you will keep using — an app installed from a temporary preview link stops working when that link does.
      </p>

      <div className="border-t border-white/10 pt-3">
        <div className="mb-1.5 text-[10px] uppercase tracking-[0.25em] text-ash">Project files</div>
        <a
          href="/downloads/shadows-source.zip"
          download
          onClick={onInteract}
          className="btn-shadow inline-block rounded-lg px-4 py-2.5 text-[10px] uppercase tracking-[0.22em]"
        >
          Download source (.zip)
        </a>
        <p className="mt-1.5 text-[11px] text-ash/70">
          The complete, clean project: game, server, deployment guide. No build output, no dependencies folder, no
          secrets.
        </p>
      </div>
    </div>
  );
}
