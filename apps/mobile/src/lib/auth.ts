import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  statusCodes,
} from "@react-native-google-signin/google-signin";
import { forgetOwner } from "./db";
import { resetHealth } from "./health";
import { clearOnboarding } from "./onboardingState";
import { detachReadiness } from "./readinessData";
import { supabase } from "./supabase";

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
if (!webClientId) throw new Error("Set EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in apps/mobile/.env.local");

// The ID token is issued for the web client, which is the audience Supabase Auth accepts.
// The Android client (package + SHA-1) only has to exist in the same Google Cloud project.
GoogleSignin.configure({ webClientId });

export type SignInResult = { ok: true } | { ok: false; cancelled: boolean; message?: string };

/** Native Google account picker, then trade the ID token for a Supabase session. */
export async function signInWithGoogle(): Promise<SignInResult> {
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (isCancelledResponse(res)) return { ok: false, cancelled: true };
    const token = res.data.idToken;
    if (!token) return { ok: false, cancelled: false, message: "Google did not return an ID token." };

    const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token });
    if (error) return { ok: false, cancelled: false, message: error.message };
    return { ok: true };
  } catch (e) {
    if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_CANCELLED) return { ok: false, cancelled: true };
    if (isErrorWithCode(e) && e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return { ok: false, cancelled: false, message: "Google Play services are needed to sign in." };
    }
    return { ok: false, cancelled: false, message: e instanceof Error ? e.message : String(e) };
  }
}

/** Ends the Supabase session and forgets the Google account, so the picker shows next time. */
export async function signOut() {
  const user = (await supabase.auth.getSession()).data.session?.user.id;
  if (user) clearOnboarding(user);
  await resetHealth();
  await supabase.auth.signOut();
  await GoogleSignin.signOut().catch(() => undefined);
}

/** Delete the account and everything in it on the server, then this phone's copy, then sign out. */
export async function deleteAccount(): Promise<string | null> {
  const user = (await supabase.auth.getSession()).data.session?.user.id;
  if (!user) return "You're not signed in.";
  const { error } = await supabase.rpc("delete_my_account");
  if (error) return "Couldn't delete your account. Check your connection and try again.";
  detachReadiness();
  try {
    await signOut();
  } finally {
    forgetOwner(user);
    clearOnboarding(user);
  }
  return null;
}
