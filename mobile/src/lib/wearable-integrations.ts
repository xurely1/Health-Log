import { Platform } from "react-native";

export type WearableProvider = "apple_health" | "health_connect" | "google_health";
export type ImportedWorkout = {
  source: WearableProvider;
  sourceRecordId: string;
  type: string;
  startedAt: string;
  durationMinutes: number;
  distanceKm?: number;
  notes: string;
};

function activityLabel(raw: unknown) {
  const value = String(raw ?? "").toLowerCase();
  if (value.includes("walk")) return "Walking";
  if (value.includes("run")) return "Running";
  if (value.includes("cycle") || value.includes("bike")) return "Cycling";
  if (value.includes("swim")) return "Swimming";
  if (value.includes("yoga")) return "Yoga";
  if (value.includes("strength") || value.includes("weight")) return "Strength";
  return "Other";
}

function minutesBetween(start: string, end: string) {
  const ms = Date.parse(end) - Date.parse(start);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.max(1, Math.round(ms / 60000));
}

function makeRecord(input: {
  id: string;
  type: unknown;
  start: string;
  end: string;
  distanceMeters?: number;
  source: WearableProvider;
}): ImportedWorkout | null {
  if (!input.id || !input.start || !input.end) return null;
  const durationMinutes = minutesBetween(input.start, input.end);
  if (!durationMinutes || durationMinutes > 720) return null;
  const distanceKm = Number(input.distanceMeters);
  const providerName = input.source === "apple_health" ? "Apple Health" : input.source === "health_connect" ? "Health Connect" : "Google Health";
  return {
    source: input.source,
    sourceRecordId: input.id,
    type: activityLabel(input.type),
    startedAt: new Date(input.start).toISOString(),
    durationMinutes,
    ...(Number.isFinite(distanceKm) && distanceKm > 0 ? { distanceKm: Math.round((distanceKm / 1000) * 100) / 100 } : {}),
    notes: "Imported from " + providerName + ".",
  };
}

export async function readAppleHealthWorkouts(days = 30): Promise<ImportedWorkout[]> {
  if (Platform.OS !== "ios") throw new Error("Apple Health is available only in the iOS app.");
  const imported = require("react-native-health");
  const AppleHealthKit = imported.default ?? imported;
  const permissions = {
    permissions: {
      read: [AppleHealthKit.Constants.Permissions.Workout],
      write: [],
    },
  };

  await new Promise<void>((resolve, reject) => {
    AppleHealthKit.initHealthKit(permissions, (error: unknown) => error ? reject(error) : resolve());
  });

  const endDate = new Date();
  const startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);
  const samples = await new Promise<any[]>((resolve, reject) => {
    AppleHealthKit.getSamples({
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      type: AppleHealthKit.Constants.Permissions.Workout,
    }, (error: unknown, results: any[]) => error ? reject(error) : resolve(results ?? []));
  });

  return samples.map((sample, index) => {
    const start = sample.startDate;
    const end = sample.endDate;
    const id = String(sample.id ?? sample.uuid ?? (String(start) + "|" + String(end) + "|" + String(sample.activityName ?? index)));
    const distanceValue = sample.totalDistance?.value ?? sample.totalDistance;
    const distanceUnit = String(sample.totalDistance?.unit ?? "m").toLowerCase();
    const distanceMeters = Number(distanceValue) * (distanceUnit === "km" ? 1000 : distanceUnit === "mi" ? 1609.344 : 1);
    return makeRecord({
      id, type: sample.activityName ?? sample.workoutActivityType,
      start, end, distanceMeters, source: "apple_health",
    });
  }).filter((item): item is ImportedWorkout => Boolean(item));
}

export async function readHealthConnectWorkouts(days = 30): Promise<ImportedWorkout[]> {
  if (Platform.OS !== "android") throw new Error("Health Connect is available only in the Android app.");
  const healthConnect = require("react-native-health-connect");
  const initialized = await healthConnect.initialize();
  if (!initialized) throw new Error("Health Connect is unavailable on this device. Install or update Health Connect and try again.");

  const availability = await healthConnect.getSdkStatus();
  const availableStatus = healthConnect.SdkAvailabilityStatus?.SDK_AVAILABLE ?? 3;
  if (availability !== availableStatus) {
    throw new Error("Health Connect is not available. Update Android or install Health Connect to continue.");
  }

  const permissions = [
    { accessType: "read", recordType: "ExerciseSession" },
    { accessType: "read", recordType: "Distance" },
  ];
  const granted = await healthConnect.requestPermission(permissions);
  if (!granted?.some((item: any) => item.accessType === "read" && item.recordType === "ExerciseSession")) {
    throw new Error("Read permission for workouts was not granted in Health Connect.");
  }

  const endTime = new Date();
  const startTime = new Date(endTime.getTime() - days * 24 * 60 * 60 * 1000);
  const timeRangeFilter = {
    operator: "between",
    startTime: startTime.toISOString(),
    endTime: endTime.toISOString(),
  };
  const [sessionResponse, distanceResponse] = await Promise.all([
    healthConnect.readRecords("ExerciseSession", { timeRangeFilter }),
    healthConnect.readRecords("Distance", { timeRangeFilter }).catch(() => ({ records: [] })),
  ]);
  const sessions = sessionResponse?.records ?? sessionResponse?.result ?? [];
  const distances = distanceResponse?.records ?? distanceResponse?.result ?? [];
  return sessions.map((record: any, index: number) => {
    const start = record.startTime;
    const end = record.endTime;
    const startMs = Date.parse(start);
    const endMs = Date.parse(end);
    const distanceMeters = distances
      .filter((item: any) => Date.parse(item.startTime) >= startMs && Date.parse(item.endTime) <= endMs)
      .reduce((sum: number, item: any) => sum + Number(item.distance?.inMeters ?? 0), 0);
    const id = String(record.metadata?.id ?? record.metadata?.clientRecordId ?? (String(start) + "|" + String(end) + "|" + index));
    return makeRecord({
      id, type: record.exerciseType ?? record.title,
      start, end, distanceMeters, source: "health_connect",
    });
  }).filter((item: ImportedWorkout | null): item is ImportedWorkout => Boolean(item));
}

export async function connectGoogleHealth(apiBaseUrl: string, accessToken: string) {
  const response = await fetch(apiBaseUrl + "/api/my-health/google-health/connect", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + accessToken,
    },
    body: JSON.stringify({ consent: true, consentVersion: "wearable-google-health-2026-12-18-v1" }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.authorizationUrl) {
    throw new Error(result.error || "Google Health could not be connected.");
  }
  return String(result.authorizationUrl);
}

export async function getGoogleHealthStatus(apiBaseUrl: string, accessToken: string) {
  const response = await fetch(apiBaseUrl + "/api/my-health/google-health/connect", {
    headers: { Authorization: "Bearer " + accessToken },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Google Health status is unavailable.");
  return result as { connected: boolean; lastSyncedAt?: string | null };
}

export async function syncGoogleHealthWorkouts(apiBaseUrl: string, accessToken: string, days = 30): Promise<ImportedWorkout[]> {
  const response = await fetch(apiBaseUrl + "/api/my-health/google-health/sync", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + accessToken,
    },
    body: JSON.stringify({ days }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Google Health workout sync failed.");
  return (result.workouts ?? []).map((item: any) => makeRecord({
    id: String(item.externalId ?? ""),
    type: item.type,
    start: item.startedAt,
    end: new Date(new Date(item.startedAt).getTime() + Number(item.durationMinutes) * 60000).toISOString(),
    distanceMeters: Number(item.distanceKm) * 1000,
    source: "google_health",
  })).filter((item: ImportedWorkout | null): item is ImportedWorkout => Boolean(item));
}

export async function disconnectGoogleHealth(apiBaseUrl: string, accessToken: string) {
  const response = await fetch(apiBaseUrl + "/api/my-health/google-health/connect", {
    method: "DELETE",
    headers: { Authorization: "Bearer " + accessToken },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Google Health could not be disconnected.");
}
