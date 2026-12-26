import { test, expect } from "bun:test";
import { buildNewProfile, defaultProfileEngine, defaultScreen, freshIdentity, generateId, hostScreenFloor } from "./create.ts";
import { deterministicSeed, generateProfileHardware } from "./fingerprint.ts";

test("new profiles are unique Chromium profiles with a seed-derived identity", () => {
  const first = buildNewProfile({ name: "sophia", group: "warm" }, () => false);
  const second = buildNewProfile({ name: "sophia", group: "warm" }, (id) => id === first.id);
  expect(first.id).not.toBe(second.id);
  expect(first.engine).toBe("chromium");
  expect(first).not.toHaveProperty("firefox");
  expect(first.fingerprintSeed).toBe(deterministicSeed(first.id));
  expect(first.ua).toBe("");
  expect(first.cookies).toEqual([]);
  expect(first.seeded).toBe(false);
  expect(first.screenWidth).toBeGreaterThan(0);
  expect(first.screenHeight).toBeGreaterThan(0);
});

test("profile creation rejects Firefox and every unsupported engine", () => {
  expect(() => buildNewProfile({ engine: "firefox" as any }, () => false))
    .toThrow("only Chromium profiles are supported");
  expect(() => buildNewProfile({ engine: "webkit" as any }, () => false))
    .toThrow("only Chromium profiles are supported");
});

test("Chromium is the default engine on Windows, macOS, and Linux", () => {
  for (const platform of ["win32", "darwin", "linux"] as const) {
    expect(defaultProfileEngine(platform)).toBe("chromium");
  }
  expect(buildNewProfile({}, () => false).engine).toBe("chromium");
});

test("Chromium runtime selection stays explicit and validates unsupported values", () => {
  expect(buildNewProfile({ chromiumRuntime: "aliasmode" }, () => false))
    .toMatchObject({ engine: "chromium", chromiumRuntime: "aliasmode" });
  const cloak = buildNewProfile({ chromiumRuntime: "cloakbrowser" }, () => false);
  expect(cloak.engine).toBe("chromium");
  expect(cloak.chromiumRuntime).toBeUndefined();
  expect(cloak.hardware).toEqual(generateProfileHardware(cloak.fingerprintSeed));
  expect(() => buildNewProfile({ chromiumRuntime: "firefox" }, () => false))
    .toThrow("unsupported Chromium runtime");
});

test("defaultScreen chooses a realistic size no smaller than the host floor", () => {
  expect(defaultScreen({ width: 1400, height: 800 }, () => 0)).toEqual({ width: 1920, height: 1080 });
  expect(defaultScreen({ width: 3000, height: 1800 })).toEqual({ width: 3000, height: 1800 });
});

test("Chromium host screen floor accounts for display scaling", () => {
  const env = { ALIASMODE_HOST_SCREEN: "1920x1080", ALIASMODE_HOST_SCALE: "1.25" } as NodeJS.ProcessEnv;
  expect(hostScreenFloor("chromium", "aliasmode", env, "win32")).toEqual({ width: 1920, height: 1080 });
  expect(hostScreenFloor("chromium", undefined, env, "win32")).toEqual({ width: 1536, height: 864 });
  expect(hostScreenFloor("chromium", undefined, {}, "win32")).toBeNull();
});

test("new identity reseeds Chromium while preserving account and session-independent settings", () => {
  const profile = buildNewProfile({
    engine: "chromium",
    chromiumRuntime: "cloakbrowser",
    name: "account",
    group: "warm",
    username: "user",
    password: "pass",
    timezone: "Asia/Tokyo",
    locale: "ja-JP",
    proxy: { type: "http", host: "proxy.example", port: "8080", user: "login", pass: "secret" },
  }, () => false);
  profile.timezone = "Asia/Tokyo";
  profile.locale = "ja-JP";
  profile.timezoneManual = true;
  profile.localeManual = true;
  profile.cookies = [{ name: "auth", value: "token", domain: ".example.com", path: "/" }];
  profile.extensions = ["wallet"];
  profile.tags = ["priority"];
  const next = freshIdentity(profile);
  expect(next.engine).toBe("chromium");
  expect(next).not.toHaveProperty("firefox");
  expect(next.fingerprintSeed).not.toBe(profile.fingerprintSeed);
  expect(next.cookies).toEqual([]);
  expect(next).toMatchObject({
    name: "account", group: "warm", username: "user", password: "pass",
    timezone: "Asia/Tokyo", locale: "ja-JP", extensions: ["wallet"], tags: ["priority"],
  });
  expect(next.proxy).toEqual(profile.proxy);
});
