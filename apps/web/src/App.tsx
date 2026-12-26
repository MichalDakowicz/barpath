import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { activeGym, withGym } from "@barpath/core";
import { useProfile } from "./lib/profile";
import { attachPlans, detachPlans } from "./lib/plans";
import { loadLibrary, useLibraryVersion } from "./lib/exercises";
import { attachGyms, detachGyms, useGyms } from "./lib/gyms";
import { attachPrefs, detachPrefs } from "./lib/prefs";
import { attachUser, detachUser } from "./lib/store";
import { supabase } from "./lib/supabase";
import { useTheme } from "./lib/theme";
import { History } from "./screens/History";
import { Plans } from "./screens/Plans";
import { Coach } from "./screens/Coach";
import { Login } from "./screens/Login";
import { PrFeed } from "./screens/PrFeed";
import { Profile } from "./screens/Profile";
import { Records } from "./screens/Records";
import { Today } from "./screens/Today";
import { Avatar, Logo } from "./ui/brand";
import { endSessionChat } from "./lib/useCoachChat";

const LOCAL_KEY = "barpath.local";

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash.slice(1) || "/");
  useEffect(() => {
    const on = () => {
      setHash(window.location.hash.slice(1) || "/");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

function setLocalFlag(on: boolean) {
  try {
    if (on) localStorage.setItem(LOCAL_KEY, "1");
    else localStorage.removeItem(LOCAL_KEY);
  } catch {
    // private mode: flag lasts for this tab only
  }
}

export function App() {
  const route = useHash();
  const { theme, setTheme } = useTheme();
  const [session, setSession] = useState<Session | null>(null);
  const [local, setLocal] = useState(() => {
    try {
      return localStorage.getItem(LOCAL_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useLibraryVersion();
  useEffect(() => {
    if (userId) {
      void loadLibrary();
      void attachGyms(userId);
      void attachPrefs(userId);
      void attachUser(userId);
      void attachPlans(userId);
    } else {
      detachUser();
      detachPlans();
      detachGyms();
      detachPrefs();
    }
  }, [userId]);

  useEffect(() => () => endSessionChat(userId), [userId]);

  const { profile, update, error } = useProfile(userId);
  // What the screens read: the active gym's bar and plates over the profile's.
  const live = withGym(profile, activeGym(useGyms()));

  if (!session && !local) {
    return (
      <Login
        onLocal={() => {
          setLocalFlag(true);
          setLocal(true);
        }}
      />
    );
  }

  const [, page = "", param, sub] = route.split("/");

  const nav = [
    { href: "#/", label: "Today", on: page === "" },
    { href: "#/records", label: "Records", on: page === "records" },
    { href: "#/history", label: "History", on: page === "history" },
    { href: "#/plans", label: "Plans", on: page === "plans" },
    { href: "#/coach", label: "Coach", on: page === "coach" },
  ];

  const name = profile.display_name ?? (session?.user.user_metadata.full_name as string | undefined) ?? null;
  const photo = session?.user.user_metadata.avatar_url as string | undefined;

  return (
    <div className="shell">
      <header className="topbar">
        <Logo href="#/" />
        <nav className="nav" aria-label="Main">
          {nav.map((n) => (
            <a key={n.href} href={n.href} aria-current={n.on ? "page" : undefined}>
              {n.label}
            </a>
          ))}
        </nav>
        <Avatar name={name} photo={photo} active={page === "profile"} />
      </header>
      <main>
        {page === "records" && param === "prs" ? (
          <PrFeed exercise={sub} profile={live} />
        ) : page === "records" ? (
          <Records focus={param} profile={live} />
        ) : page === "plans" ? (
          <Plans planId={param} sessionId={sub} />
        ) : page === "coach" ? (
          <Coach userId={userId} />
        ) : page === "history" ? (
          <History profile={live} />
        ) : page === "profile" ? (
          <Profile
            session={session}
            profile={profile}
            error={error}
            onUpdate={(p) => void update(p)}
            theme={theme}
            onTheme={setTheme}
            onSignIn={() => {
              setLocalFlag(false);
              setLocal(false);
            }}
          />
        ) : (
          <Today />
        )}
      </main>
    </div>
  );
}
