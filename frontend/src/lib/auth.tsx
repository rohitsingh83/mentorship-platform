"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { AUTH_MODE } from "./config";
import { getSupabase } from "./supabase";
import type { Role, User } from "./types";

const DEMO_KEY = "mp_token";

interface AuthState {
  user: User | null;
  loading: boolean;
  mode: typeof AUTH_MODE;
  getToken: () => Promise<string | null>;
  login: (email: string, password: string, captchaToken?: string | null) => Promise<void>;
  signup: (input: { name: string; email: string; password: string; role: Role; captchaToken?: string | null }) => Promise<{ needsConfirmation: boolean }>;
  logout: () => Promise<void>;
}

type SessionTokens = { access_token: string; refresh_token: string };

const AuthContext = createContext<AuthState | null>(null);

// Demo mode keeps its token in localStorage plus a cookie (so proxy.ts can see you're logged in).
function setDemoToken(token: string | null) {
  if (token) {
    localStorage.setItem(DEMO_KEY, token);
    document.cookie = `${DEMO_KEY}=1; path=/; max-age=${7 * 24 * 3600}; samesite=lax`;
  } else {
    localStorage.removeItem(DEMO_KEY);
    document.cookie = `${DEMO_KEY}=; path=/; max-age=0`;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const loadedFor = useRef<string | null>(null);

  const getToken = useCallback(async () => {
    if (AUTH_MODE === "demo") return localStorage.getItem(DEMO_KEY);
    const { data } = await getSupabase().auth.getSession();
    return data.session?.access_token ?? null;
  }, []);

  // Ask our server who this token belongs to (it owns the stored role).
  const loadMe = useCallback(async (token: string | null) => {
    if (!token) {
      loadedFor.current = null;
      setUser(null);
      return;
    }
    if (loadedFor.current === token) return;
    try {
      const { user } = await api<{ user: User }>("/api/auth/me", { token });
      loadedFor.current = token;
      setUser(user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        if (AUTH_MODE === "demo") setDemoToken(null);
        else await getSupabase().auth.signOut();
        setUser(null);
      } else {
        throw err;
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getToken()
      .then((t) => loadMe(t))
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false));
    if (AUTH_MODE !== "supabase") return () => { cancelled = true; };
    const { data } = getSupabase().auth.onAuthStateChange((_event, session) => {
      // Defer: Supabase warns against awaiting other calls inside this callback.
      setTimeout(() => loadMe(session?.access_token ?? null).catch(() => {}), 0);
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, [getToken, loadMe]);

  // Store the Supabase session in the browser client (cookies), which also keeps it refreshed.
  const adoptSupabaseSession = useCallback(async (tokens: SessionTokens, me: User) => {
    loadedFor.current = tokens.access_token;
    setUser(me);
    const { error } = await getSupabase().auth.setSession(tokens);
    if (error) throw new Error(error.message);
  }, []);

  const login = useCallback(async (email: string, password: string, captchaToken?: string | null) => {
    if (AUTH_MODE === "demo") {
      const r = await api<{ token: string; user: User }>("/api/auth/login", {
        method: "POST",
        body: { email, password, captchaToken },
      });
      setDemoToken(r.token);
      loadedFor.current = r.token;
      setUser(r.user);
      return;
    }
    // The server checks the Turnstile token, then signs in with Supabase Auth for us.
    const r = await api<{ session: SessionTokens; user: User }>("/api/auth/login", {
      method: "POST",
      body: { email, password, captchaToken },
    });
    await adoptSupabaseSession(r.session, r.user);
  }, [adoptSupabaseSession]);

  const signup = useCallback<AuthState["signup"]>(async ({ name, email, password, role, captchaToken }) => {
    if (AUTH_MODE === "demo") {
      const r = await api<{ token: string; user: User }>("/api/auth/signup", {
        method: "POST",
        body: { name, email, password, role, captchaToken },
      });
      setDemoToken(r.token);
      loadedFor.current = r.token;
      setUser(r.user);
      return { needsConfirmation: false };
    }
    const r = await api<{ session: SessionTokens; user: User }>("/api/auth/signup", {
      method: "POST",
      body: { name, email, password, role, captchaToken },
    });
    await adoptSupabaseSession(r.session, r.user);
    return { needsConfirmation: false };
  }, [adoptSupabaseSession]);

  const logout = useCallback(async () => {
    if (AUTH_MODE === "demo") setDemoToken(null);
    else await getSupabase().auth.signOut();
    loadedFor.current = null;
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, mode: AUTH_MODE, getToken, login, signup, logout }),
    [user, loading, getToken, login, signup, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
