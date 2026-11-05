import { useState } from "react";
import type { Profile } from "@barpath/core";
import { exportJson } from "../lib/backup";
import { supabase } from "../lib/supabase";

/** Delete the account and everything in it. Export first; then type "delete" to confirm. */
export function DeleteAccount({ profile }: { profile: Profile }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!supabase) return;
    setBusy(true);
    const user = (await supabase.auth.getSession()).data.session?.user.id;
    const { error: e } = await supabase.rpc("delete_my_account");
    if (e) {
      setBusy(false);
      return setError("Couldn't delete your account. Check your connection and try again.");
    }
    // This browser's copy of the account goes too.
    try {
      for (const k of Object.keys(localStorage)) if (user && k.startsWith("barpath.") && k.includes(user)) localStorage.removeItem(k);
    } catch {
      // storage blocked: nothing was kept
    }
    await supabase.auth.signOut();
  }

  if (!open) {
    return (
      <button className="btn" type="button" onClick={() => setOpen(true)}>
        Delete account
      </button>
    );
  }

  return (
    <div className="danger-box" role="group" aria-label="Delete account">
      <p style={{ margin: 0 }}>
        <strong>This deletes everything:</strong> every set, plan, workout, gym, preference and setting, on every device. It can't be undone.
      </p>
      <div className="row">
        <button className="btn" type="button" onClick={() => void exportJson(profile, true).catch((e: Error) => setError(e.message))}>
          Export my data first
        </button>
      </div>
      <label className="gym-field">
        <span className="setting-label">Type delete to confirm</span>
        <input className="text-input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      </label>
      {error && <p className="log-pr-error">{error}</p>}
      <div className="row">
        <button className="btn danger" type="button" disabled={typed.trim().toLowerCase() !== "delete" || busy} onClick={() => void remove()}>
          Delete my account
        </button>
        <button className="btn" type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
