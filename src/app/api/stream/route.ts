import { findRoomById, subscribe, unsubscribe } from "@/server/rooms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const fetchCache = "force-no-store";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const roomId = url.searchParams.get("roomId") ?? "";
  const playerId = url.searchParams.get("playerId") ?? "";
  const token = url.searchParams.get("token") ?? "";

  const room = findRoomById(roomId);
  if (!room) {
    return new Response(JSON.stringify({ error: "room closed" }), {
      status: 410,
      headers: { "Content-Type": "application/json" },
    });
  }
  const member = room.auth(playerId, token);
  if (!member) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      const send = (payload: string) => write(`data: ${payload}\n\n`);

      write(`retry: 1500\n\n`);
      subscribe(room, playerId, send);
      send(JSON.stringify({ type: "state", data: room.snapshotFor(playerId) }));

      const heartbeat = setInterval(() => write(`: keepalive ${Date.now()}\n\n`), 12000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe(room, playerId);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      req.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      closed = true;
      unsubscribe(room, playerId);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform, must-revalidate",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "Content-Encoding": "identity",
    },
  });
}
