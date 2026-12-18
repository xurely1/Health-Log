import { Platform } from "react-native";
import OpenWearablesHealthSDK, { HealthDataType, type SyncStatus } from "open-wearables";

export const WELLNESS_API_BASE_URL = "https://wellness.sutohealth.com";
export const OPEN_WEARABLES_API_HOST = "https://wearables.sutohealth.com";
export const WEARABLE_CONSENT_VERSION = "suto-wearables-2026-12-18-v1";

export type OpenWearablesConnection = {
  provider: string;
  status: "active" | "revoked" | "expired" | string;
  connected_at?: string | null;
  last_synced_at?: string | null;
};

export type OpenWearablesWorkout = {
  id: string;
  type: string;
  name?: string | null;
  start_time: string;
  end_time: string;
  duration_seconds?: number | null;
  distance_meters?: number | null;
  intensity?: string | null;
  source?: { provider?: string | null; device?: string | null; [key: string]: unknown } | null;
};

async function parseJson(response: Response) {
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || result.detail || "Wearable integration request failed.");
  return result;
}

export function configureOpenWearables() {
  OpenWearablesHealthSDK.configure(OPEN_WEARABLES_API_HOST);
}

async function getSdkTokens(supabaseAccessToken: string) {
  const response = await fetch(WELLNESS_API_BASE_URL + "/api/my-health/wearables/sdk-token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + supabaseAccessToken,
    },
    body: JSON.stringify({
      consent: true,
      consentVersion: WEARABLE_CONSENT_VERSION,
    }),
  });
  const result = await parseJson(response);
  if (!result.userId || !result.accessToken || !result.refreshToken) {
    throw new Error("SutoWellnessAI could not create a secure wearable session.");
  }
  return result as { userId: string; accessToken: string; refreshToken: string };
}

export async function connectNativeHealthSource(supabaseAccessToken: string): Promise<SyncStatus> {
  configureOpenWearables();
  const tokens = await getSdkTokens(supabaseAccessToken);
  const stored = OpenWearablesHealthSDK.getStoredCredentials();

  if (!OpenWearablesHealthSDK.isSessionValid() || stored.userId !== tokens.userId) {
    if (OpenWearablesHealthSDK.isSessionValid()) {
      await OpenWearablesHealthSDK.stopBackgroundSync();
      await OpenWearablesHealthSDK.signOut();
    }
    await OpenWearablesHealthSDK.signIn(tokens.userId, tokens.accessToken, tokens.refreshToken, null);
  }

  if (Platform.OS === "android" && !OpenWearablesHealthSDK.setProvider("google")) {
    throw new Error("Health Connect is not available on this device. Install or update Health Connect and try again.");
  }

  const permissionResult = await OpenWearablesHealthSDK.requestAuthorization([
    HealthDataType.Workout,
    HealthDataType.Steps,
    HealthDataType.DistanceWalkingRunning,
    HealthDataType.ActiveEnergy,
    HealthDataType.Sleep,
  ]);
  if (!permissionResult) {
    throw new Error("No requested health-data permissions were granted. You can review permissions in device settings.");
  }

  const started = await OpenWearablesHealthSDK.startBackgroundSync(30);
  if (!started) throw new Error("Wearable background sync could not start. Check the permissions and try again.");
  return OpenWearablesHealthSDK.getSyncStatus();
}

export function getNativeSyncStatus(): SyncStatus {
  return OpenWearablesHealthSDK.getSyncStatus();
}

export async function refreshNativeSdkTokens(supabaseAccessToken: string) {
  const tokens = await getSdkTokens(supabaseAccessToken);
  OpenWearablesHealthSDK.updateTokens(tokens.accessToken, tokens.refreshToken);
}

export async function disconnectNativeHealthSource() {
  await OpenWearablesHealthSDK.stopBackgroundSync();
  await OpenWearablesHealthSDK.signOut();
}

export async function connectGoogleHealthAccount(supabaseAccessToken: string): Promise<string> {
  const response = await fetch(WELLNESS_API_BASE_URL + "/api/my-health/wearables/google-health/authorize", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + supabaseAccessToken,
    },
    body: JSON.stringify({ consent: true, consentVersion: WEARABLE_CONSENT_VERSION }),
  });
  const result = await parseJson(response);
  if (!result.authorizationUrl) throw new Error("Google Health did not return an authorization link.");
  return String(result.authorizationUrl);
}

export async function getWearableConnections(supabaseAccessToken: string): Promise<OpenWearablesConnection[]> {
  const response = await fetch(WELLNESS_API_BASE_URL + "/api/my-health/wearables/connections", {
    headers: { Authorization: "Bearer " + supabaseAccessToken },
    cache: "no-store",
  });
  const result = await parseJson(response);
  return (result.connections ?? []) as OpenWearablesConnection[];
}

export async function disconnectGoogleHealthAccount(supabaseAccessToken: string) {
  const response = await fetch(WELLNESS_API_BASE_URL + "/api/my-health/wearables/connections/google_health", {
    method: "DELETE",
    headers: { Authorization: "Bearer " + supabaseAccessToken },
  });
  await parseJson(response);
}

export async function fetchSyncedWorkouts(supabaseAccessToken: string, days = 30): Promise<OpenWearablesWorkout[]> {
  const url = new URL(WELLNESS_API_BASE_URL + "/api/my-health/wearables/workouts");
  url.searchParams.set("days", String(Math.min(90, Math.max(1, days))));
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + supabaseAccessToken },
    cache: "no-store",
  });
  const result = await parseJson(response);
  return (result.workouts ?? []) as OpenWearablesWorkout[];
}

export async function handleWearableOAuthCallback(supabaseAccessToken: string) {
  return getWearableConnections(supabaseAccessToken);
}

export { OpenWearablesHealthSDK };
