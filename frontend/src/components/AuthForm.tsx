"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { GraduationCap, Presentation } from "lucide-react";
import { useAuth } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { Brand } from "./Brand";
import { Turnstile } from "./Turnstile";
import { TURNSTILE_SITE_KEY } from "@/lib/config";

function nextPath() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export function AuthForm({ kind }: { kind: "login" | "signup" }) {
  const { user, loading, login, signup, mode } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("student");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);

  useEffect(() => {
    if (!loading && user) router.replace(nextPath());
  }, [loading, user, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (kind === "login") {
        await login(email.trim(), password, captcha);
      } else {
        const { needsConfirmation } = await signup({ name: name.trim(), email: email.trim(), password, role, captchaToken: captcha });
        if (needsConfirmation) {
          setNotice("Check your inbox to confirm your email, then log in.");
          return;
        }
      }
      router.replace(nextPath());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
      setCaptchaReset((n) => n + 1);
    }
  }

  const isSignup = kind === "signup";
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Brand />
        </div>
        <form onSubmit={onSubmit} className="card space-y-4 p-6">
          <div>
            <h1 className="text-xl font-semibold text-white">{isSignup ? "Create your account" : "Welcome back"}</h1>
            <p className="mt-1 text-sm text-slate-400">
              {isSignup ? "Pick whether you teach or learn. This can't be changed later." : "Log in to your sessions."}
            </p>
          </div>

          {isSignup && (
            <>
              <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Role">
                {([
                  { id: "mentor", label: "I'm a mentor", icon: Presentation },
                  { id: "student", label: "I'm a student", icon: GraduationCap },
                ] as const).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={role === id}
                    onClick={() => setRole(id)}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-4 text-sm transition ${
                      role === id
                        ? "border-indigo-400 bg-indigo-500/15 text-white"
                        : "border-white/10 bg-white/5 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    {label}
                  </button>
                ))}
              </div>
              <div>
                <label className="label" htmlFor="name">Name</label>
                <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} autoComplete="name" />
              </div>
            </>
          )}
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={isSignup ? "new-password" : "current-password"}
            />
          </div>

          <Turnstile onToken={setCaptcha} resetKey={captchaReset} />

          {error && <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
          {notice && <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">{notice}</p>}

          <button className="btn-primary w-full" disabled={busy || (Boolean(TURNSTILE_SITE_KEY) && !captcha)}>
            {busy ? "Please wait…" : isSignup ? "Create account" : "Log in"}
          </button>
          <p className="text-center text-sm text-slate-400">
            {isSignup ? "Already have an account? " : "New here? "}
            <Link href={isSignup ? "/login" : "/signup"} className="text-indigo-300 hover:text-indigo-200">
              {isSignup ? "Log in" : "Create an account"}
            </Link>
          </p>
          {mode === "demo" && (
            <p className="text-center text-xs text-slate-500">Demo mode: accounts live in server memory and reset when it restarts.</p>
          )}
        </form>
      </div>
    </main>
  );
}
