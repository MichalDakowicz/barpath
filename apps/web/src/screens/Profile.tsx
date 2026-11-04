import type { Session } from "@supabase/supabase-js";
import { BAR_WEIGHTS, EFFORT_OPTIONS, GOAL_OPTIONS, TONE_OPTIONS, type Option, type Profile as ProfileData } from "@barpath/core";
import { clearLocalSets, getSets, loadSample, useSyncStatus } from "../lib/store";
import { supabase } from "../lib/supabase";
import { PlateEditor } from "../ui/PlateEditor";
import type { Theme } from "../lib/theme";

function Segmented<T extends string>(props: { label: string; value: T; options: Option<T>[]; onChange: (v: T) => void }) {
  return (
    <div className="setting">
      <span className="setting-label" id={`lbl-${props.label}`}>
        {props.label}
      </span>
      <div className="segmented" role="radiogroup" aria-labelledby={`lbl-${props.label}`}>
        {props.options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === props.value} onClick={() => props.onChange(o.value)}>
            <strong>{o.label}</strong>
            {o.hint && <small>{o.hint}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

const THEMES: Option<Theme>[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const SYNC_LABEL = { local: "This browser only", syncing: "Syncing…", synced: "Synced", offline: "Offline, will retry" } as const;

function exportJson() {
  const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), sets: getSets() }, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `barpath-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function Profile(props: {
  session: Session | null;
  profile: ProfileData;
  error: string | null;
  onUpdate: (patch: Partial<ProfileData>) => void;
  theme: Theme;
  onTheme: (t: Theme) => void;
  onSignIn: () => void;
}) {
  const { session, profile, error, onUpdate, theme, onTheme, onSignIn } = props;
  const sync = useSyncStatus();
  const email = session?.user.email;

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <span>Profile</span>
            <span>{SYNC_LABEL[sync]}</span>
          </p>
          <h1 className="title">{profile.display_name ?? (session ? "Your profile" : "Local mode")}</h1>
        </div>
      </header>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <section className="section" aria-labelledby="acct">
        <div className="section-head">
          <h2 className="h2" id="acct">
            Account
          </h2>
        </div>
        <div className="panel">
          {session ? (
            <>
              <div className="setting">
                <label className="setting-label" htmlFor="name">
                  Name
                </label>
                <input
                  id="name"
                  className="text-input"
                  defaultValue={profile.display_name ?? ""}
                  key={profile.display_name ?? ""}
                  maxLength={60}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v !== (profile.display_name ?? "")) onUpdate({ display_name: v || null });
                  }}
                />
              </div>
              <div className="setting">
                <span className="setting-label">Signed in with Google</span>
                <span>{email}</span>
              </div>
              <div className="row">
                <button className="btn" type="button" onClick={() => void supabase?.auth.signOut()}>
                  Sign out
                </button>
              </div>
            </>
          ) : (
            <>
              <p style={{ margin: 0 }}>You're not signed in. Your data lives only in this browser and won't reach the phone app.</p>
              <div className="row">
                <button className="btn dark" type="button" onClick={onSignIn}>
                  Sign in to sync
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="section" aria-labelledby="training">
        <div className="section-head">
          <h2 className="h2" id="training">
            Training
          </h2>
          <span>the coach plans around this</span>
        </div>
        <div className="panel">
          <Segmented label="Goal" value={profile.goal} options={GOAL_OPTIONS} onChange={(goal) => onUpdate({ goal })} />
          <div className="setting">
            <label className="setting-label" htmlFor="bar">
              Barbell weight, kg
            </label>
            <select id="bar" className="text-input" value={String(profile.bar_kg)} onChange={(e) => onUpdate({ bar_kg: Number(e.target.value) })}>
              {BAR_WEIGHTS.map((w) => (
                <option key={w} value={w}>
                  {w} kg
                </option>
              ))}
            </select>
          </div>
          <Segmented label="Effort" value={profile.effort_scale} options={EFFORT_OPTIONS} onChange={(effort_scale) => onUpdate({ effort_scale })} />
        </div>
      </section>

      <section className="section" aria-labelledby="plates">
        <div className="section-head">
          <h2 className="h2" id="plates">
            Plates
          </h2>
          <span>kg, both sides together</span>
        </div>
        <div className="panel">
          <PlateEditor plates={profile.plates} onChange={(plates) => onUpdate({ plates })} />
        </div>
      </section>

      <section className="section" aria-labelledby="coach">
        <div className="section-head">
          <h2 className="h2" id="coach">
            Coach
          </h2>
          <span>changes how it talks, not what it decides</span>
        </div>
        <div className="panel">
          <Segmented label="Tone" value={profile.tone} options={TONE_OPTIONS} onChange={(tone) => onUpdate({ tone })} />
        </div>
      </section>

      <section className="section" aria-labelledby="look">
        <div className="section-head">
          <h2 className="h2" id="look">
            Appearance
          </h2>
          <span>this device</span>
        </div>
        <div className="panel">
          <Segmented label="Theme" value={theme} options={THEMES} onChange={onTheme} />
        </div>
      </section>

      <section className="section" aria-labelledby="data">
        <div className="section-head">
          <h2 className="h2" id="data">
            Your data
          </h2>
        </div>
        <div className="panel">
          <div className="row">
            <button className="btn" type="button" onClick={exportJson}>
              Export as JSON
            </button>
            {!session && (
              <button className="btn" type="button" onClick={loadSample}>
                Load sample data
              </button>
            )}
            {!session && (
              <button
                className="btn"
                type="button"
                onClick={() => {
                  if (window.confirm("Delete every set saved in this browser? This can't be undone.")) clearLocalSets();
                }}
              >
                Clear this browser
              </button>
            )}
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            {session
              ? "The export holds every set on your account. Account deletion comes with the phone app."
              : "Sample data adds 8 weeks of made-up sets so you can look around."}
          </p>
        </div>
      </section>
    </>
  );
}
