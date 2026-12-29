import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { api } from "./store";
import type { metrics } from "../../server/src/agents/metrics";
export function Metrics({ code, live }: { code: string; live: boolean }) {
  const { data, error } = useQuery({
    queryKey: ["metrics", code],
    queryFn: () =>
      api<ReturnType<typeof metrics>>("rooms/" + code + "/metrics"),
    refetchInterval: live ? 15000 : false,
  });
  return (
    <section className="panel">
      <div className="tag">
        <Activity /> Agent activity
      </div>
      {error ? (
        <p>{error.message}</p>
      ) : !data?.decisions ? (
        <p>Waiting for agent decisions…</p>
      ) : (
        <>
          <div className="line">
            <span>Decisions</span>
            <b>{data.decisions}</b>
          </div>
          <div className="line">
            <span>Latency · p50 / p95</span>
            <b>
              {data.p50} / {data.p95} ms
            </b>
          </div>
          <div className="line">
            <span>Fallbacks</span>
            <b>
              {data.fallbacks} ({(data.fallbackRate * 100).toFixed(1)}%)
            </b>
          </div>
          <div className="line">
            <span>Reported tokens</span>
            <b>{data.tokens}</b>
          </div>
          <div className="line">
            <span>Estimated cost</span>
            <b>${data.costUsd.toFixed(5)}</b>
          </div>
          <p>
            Includes local rules and model decisions. Local rules need no
            tokens.
          </p>
        </>
      )}
    </section>
  );
}
