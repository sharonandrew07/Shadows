import { Suspense } from "react";
import GameShell from "@/components/game/GameShell";
import type { RoleId } from "@/game/types";

export const metadata = {
  title: "SHADOWS — Ashgrove Manor",
};

const VALID_ROLES = new Set<string>(["infiltrator", "hunter", "shadow", "impostor", "independent", "random"]);

export default async function PlayPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const codeParam = Array.isArray(params.code) ? params.code[0] : params.code;
  const modeParam = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const roleParam = Array.isArray(params.role) ? params.role[0] : params.role;

  const code = (codeParam ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  const mode = code
    ? "code"
    : modeParam === "private"
      ? "private"
      : modeParam === "solo" || modeParam === "training"
        ? "solo"
        : "public";
  const role = roleParam && VALID_ROLES.has(roleParam) ? (roleParam as RoleId | "random") : undefined;

  return (
    <main className="fixed inset-0 bg-ink">
      <Suspense
        fallback={
          <div className="flex h-full w-full items-center justify-center">
            <div className="text-center">
              <div className="display text-3xl text-lantern title-flicker">SHADOWS</div>
              <div className="mt-2 text-[10px] uppercase tracking-[0.4em] text-ash">entering ashgrove…</div>
            </div>
          </div>
        }
      >
        <GameShell mode={mode} code={code || undefined} role={role} />
      </Suspense>
    </main>
  );
}
