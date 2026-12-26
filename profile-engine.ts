import type { ChromiumRuntime, ProfileEngine } from "./types.ts";

/** Missing legacy engine values mean Chromium; un-migrated Firefox records are rejected. */
export function normalizeProfileEngine(value: unknown, firefox: unknown): {
  engine: "chromium";
} {
  if (value !== undefined && value !== null && value !== "" && value !== "chromium") {
    throw new Error("only Chromium profiles are supported");
  }
  if (firefox !== undefined) throw new Error("Firefox profile configuration is no longer supported");
  return { engine: "chromium" };
}

/** Absent, empty, or "cloakbrowser" means the CloakBrowser runtime, stored as no runtime. */
export function normalizeChromiumRuntime(value: unknown, engine: ProfileEngine): ChromiumRuntime | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (value !== "aliasmode" && value !== "cloakbrowser") throw new Error("unsupported Chromium runtime");
  if (engine !== "chromium") throw new Error("only Chromium profiles can choose a Chromium runtime");
  return value === "aliasmode" ? value : undefined;
}

import type { Profile } from "./types.ts";
import { localeForTimezone, normalizeProfileLocale } from "./profile-locale.ts";

/** Normalize a persisted Chromium profile without consulting a legacy browser engine. */
export function completeProfileFingerprint(profile: Profile): Profile {
  const locale = normalizeProfileLocale(profile.locale) ?? localeForTimezone(profile.timezone);
  return { ...profile, engine: "chromium", locale };
}
