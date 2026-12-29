import React from "react";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Radio, Eye, EyeOff } from "lucide-react";
import { api } from "./store";
import { form, Brand, Rules } from "./shared";

export function Auth() {
  const [register, set] = useState(false),
    [show, reveal] = useState(false);
  const submit = useMutation({
    mutationFn: (body: object) =>
      api<{ token: string }>(register ? "auth/register" : "auth/login", body),
    onSuccess: (r) => {
      localStorage.token = r.token;
      location.reload();
    },
  });
  return (
    <div className="entry">
      <section className="poster">
        <Brand />
        <div className="pitch">
          <div className="tag">
            <Radio /> Live multiplayer cricket
          </div>
          <h1>
            Build your squad.
            <br />
            <em>Own the league.</em>
          </h1>
          <div className="stats">
            <span>
              ₹100 Cr <small>Starting purse</small>
            </span>
            <span>
              5–10 <small>Franchises</small>
            </span>
            <span>
              15 sec <small>Lot timer</small>
            </span>
          </div>
        </div>
      </section>
      <section className="access">
        <Rules />
        <form className="stack" onSubmit={(e) => submit.mutate(form(e))}>
          <div>
            <h2>{register ? "Create account" : "Welcome back"}</h2>
            <p>
              {register
                ? "Sign up to start your first auction."
                : "Sign in to manage your franchise."}
            </p>
          </div>
          <div className="switch">
            {["Sign in", "Register"].map((t, i) => (
              <button
                type="button"
                key={t}
                className={register === !!i ? "selected" : ""}
                onClick={() => set(!!i)}
              >
                {t}
              </button>
            ))}
          </div>
          {register && (
            <label>
              Display name
              <input
                name="displayName"
                required
                minLength={2}
                maxLength={24}
                placeholder="Your name"
              />
            </label>
          )}
          <label>
            Email address
            <input
              type="email"
              required
              name="email"
              autoComplete="email"
              placeholder="you@example.com"
            />
          </label>
          <label>
            Password
            <div className="relative">
              <input
                type={show ? "text" : "password"}
                name="password"
                required
                minLength={8}
                maxLength={72}
                autoComplete={register ? "new-password" : "current-password"}
                placeholder={
                  register ? "At least 8 characters" : "Enter your password"
                }
              />
              <button
                type="button"
                className="eye"
                aria-label="Show or hide password"
                onClick={() => reveal(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          <button className="primary" disabled={submit.isPending}>
            {register ? "Create account" : "Sign in"} <ArrowRight />
          </button>
          <a href="#demo" className="justify-center">
            Try practice without an account →
          </a>
        </form>
      </section>
    </div>
  );
}
