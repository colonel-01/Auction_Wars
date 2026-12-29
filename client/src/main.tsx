import React from "react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { Copy, History, LogOut, Trophy } from "lucide-react";
import { api, logout, notify, useLive, useRoom } from "./store";
import { Brand, Rules } from "./shared";
import { Auth } from "./Auth";
import { Dashboard } from "./Dashboard";
import { Lobby } from "./Lobby";
import { Results, Live } from "./Auction";
import { Demo } from "./Demo";
import { Metrics } from "./Metrics";

import "@fontsource/barlow-condensed/700-italic.css";
import "@fontsource/barlow-condensed/800-italic.css";
import "@fontsource-variable/manrope";
import "./style.css";
const query = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true },
    mutations: { onError: (e) => notify(e.message) },
  },
});
function Home() {
  const [page, set] = useState(location.hash.slice(1));
  useEffect(() => {
    const f = () => {
      set(location.hash.slice(1));
      scrollTo(0, 0);
    };
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  const code = /^[A-Z0-9]{6}$/.test(page) ? page : "";
  const { room: r, online } = useLive();
  useRoom(code);
  const { data: user, error } = useQuery({
    queryKey: ["me"],
    queryFn: () => api<{ _id: string; displayName: string }>("auth/me"),
  });
  if (!user) return <main>{error?.message || "Loading…"}</main>;
  const id = user._id;
  return (
    <>
      <header>
        <Brand />
        <nav>
          <a href="#">Dashboard</a>
          <a href="#demo">Practice</a>
          <a href="#history">
            <History /> History
          </a>
          <a href="#board">
            <Trophy /> Leaderboard
          </a>
        </nav>
        <Rules />
        <button
          title={"Sign out · " + user.displayName}
          aria-label="Sign out"
          onClick={logout}
        >
          <LogOut />
        </button>
      </header>
      <main>
        {!code ? (
          <Dashboard page={page} id={id} />
        ) : (
          <>
            <div className="row">
              <h2>
                {r?.state.status === "LOBBY"
                  ? "Room lobby"
                  : r?.state.status === "COMPLETE"
                    ? "Results"
                    : "Auction floor"}
              </h2>
              <button
                onClick={() =>
                  navigator.clipboard
                    .writeText(code)
                    .then(() => notify("Room code copied"))
                }
              >
                {code} <Copy />
              </button>
            </div>
            {!online && (
              <p>
                Connecting to the room… <a href="#">Dashboard</a>
              </p>
            )}
            {r?.code === code &&
              (r.state.status === "LOBBY" ? (
                <Lobby r={r} id={id} />
              ) : r.result ? (
                <>
                  <Results result={r.result} />
                  <Metrics code={code} live={false} />
                </>
              ) : (
                <Live r={r} id={id} />
              ))}
          </>
        )}
      </main>
    </>
  );
}
function App() {
  const [demo, setDemo] = useState(location.hash === "#demo");
  useEffect(() => {
    const change = () => setDemo(location.hash === "#demo");
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  const notice = useLive((s) => s.notice);
  return (
    <>
      {demo ? <Demo /> : localStorage.token ? <Home /> : <Auth />}
      {notice && <div role="alert">{notice}</div>}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={query}>
    <App />
  </QueryClientProvider>,
);
