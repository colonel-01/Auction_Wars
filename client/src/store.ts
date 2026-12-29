import { create } from "zustand";
import { useEffect } from "react";
import { io, type Socket } from "socket.io-client";
import type { Snapshot } from "../../server/src/contracts";
type Store = {
  room?: Snapshot;
  notice: string;
  online: boolean;
  offset: number;
  commentary: string[];
  scout: string;
};
const initial = {
  room: undefined,
  notice: "",
  online: false,
  offset: 0,
  commentary: [],
  scout: "",
};
export const useLive = create<Store>(() => initial);
let timer: number, socket: Socket | undefined;
export function notify(message: string) {
  useLive.setState({ notice: message.replaceAll("_", " ") });
  clearTimeout(timer);
  timer = window.setTimeout(() => useLive.setState({ notice: "" }), 3600);
}
export function logout() {
  localStorage.removeItem("token");
  location.replace("/");
}
export async function api<T>(path: string, body?: object): Promise<T> {
  const r = await fetch("/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + localStorage.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401) logout();
    throw Error(data.error);
  }
  return data;
}
export function send(event: string, data: object = {}) {
  if (!socket?.connected) return notify("Reconnecting…");
  socket
    .timeout(5000)
    .emit(event, data, (err: Error, res: { ok: boolean; error: string }) => {
      if (err) {
        notify("Connection timed out");
        socket?.emit("state:sync", {});
        return;
      }
      if (!res.ok) {
        if (res.error === "UNAUTHORIZED") logout();
        notify(res.error);
      }
    });
}
export function useRoom(code: string) {
  useEffect(() => {
    if (!code) return;
    useLive.setState(initial);
    const s = io({ auth: { token: localStorage.token } });
    socket = s;
    const set = useLive.setState,
      get = useLive.getState;
    s.on("connect", () => send("room:join", { code }));
    s.on("disconnect", () => set({ online: false }));
    s.on("connect_error", (e) =>
      e.message === "UNAUTHORIZED" ? logout() : notify(e.message),
    );
    function receive(r: Snapshot) {
      const last = get().room?.seq;
      if (r.code !== code || (last !== undefined && last > r.seq)) return;
      if (last !== undefined && r.seq > last + 1) s.emit("state:sync", {});
      set({
        online: true,
        room: r,
        offset: r.serverTime - Date.now(),
        ...(get().room?.state.lotIndex !== r.state.lotIndex
          ? { scout: "" }
          : {}),
      });
    }
    s.on("state:snapshot", receive).on("lobby:updated", receive);
    s.on("commentary:new", (e) =>
      set({ commentary: [e.message, ...get().commentary].slice(0, 12) }),
    );
    s.on("scout:advice", (e) => {
      if (e.seq === get().room?.seq) set({ scout: e.message });
    });
    return () => {
      s.disconnect();
      socket = undefined;
      set(initial);
    };
  }, [code]);
}
