import { expect, test } from "bun:test";
import { buildNewProfile } from "./create.ts";
import { deriveFingerprintFlags, editedProfileHardware, generateProfileHardware } from "./fingerprint.ts";
import { parseExport, serializeAdsTxt, serializeXlsxRows } from "./parse.ts";
import { decodePortableProfile, encodePortableProfile } from "./portable-profile.ts";
import { ProfileStore } from "./store.ts";

const cloakProfile = () => {
  const profile = buildNewProfile({ chromiumRuntime: "cloakbrowser" }, () => false);
  return { ...profile, hardware: profile.hardware! };
};

test("a new CloakBrowser profile stores processor cores and reports them on every launch", () => {
  const profile = cloakProfile();
  expect([8, 12, 16, 20, 24]).toContain(profile.hardware.cores);
  expect(generateProfileHardware(profile.fingerprintSeed)).toEqual(generateProfileHardware(profile.fingerprintSeed));
  expect(deriveFingerprintFlags(profile)).toContain(`--fingerprint-hardware-concurrency=${profile.hardware.cores}`);
  const counts = new Set(Array.from({ length: 200 }, (_, seed) => generateProfileHardware(seed * 7919 + 1).cores));
  expect(counts.size).toBeGreaterThan(3);
});

test("profiles made before stored hardware and Chromium 155 profiles get no cores flag", () => {
  const { hardware: _hardware, ...legacy } = cloakProfile();
  expect(deriveFingerprintFlags(legacy).some((flag) => flag.startsWith("--fingerprint-hardware-concurrency"))).toBe(false);
  const beta = buildNewProfile({ chromiumRuntime: "aliasmode" }, () => false);
  expect(beta.hardware).toBeUndefined();
  expect(deriveFingerprintFlags(beta).some((flag) => flag.startsWith("--fingerprint-hardware-concurrency"))).toBe(false);
});

test("stored hardware survives edits, and a typed count replaces it on Chromium profiles", () => {
  const store = new ProfileStore(":memory:");
  const profile = cloakProfile();
  store.upsertProfile(profile);
  expect(store.getProfile(profile.id)!.hardware).toEqual(profile.hardware);
  const { hardware: _hardware, ...edited } = store.getProfile(profile.id)!;
  store.upsertProfile({ ...edited, name: "renamed" });
  expect(store.getProfile(profile.id)).toMatchObject({ name: "renamed", hardware: profile.hardware });
  store.upsertProfile({ ...store.getProfile(profile.id)!, hardware: { cores: profile.hardware.cores + 4 } });
  expect(store.getProfile(profile.id)!.hardware).toEqual({ cores: profile.hardware.cores + 4 });
  expect(() => store.upsertProfile({ ...cloakProfile(), hardware: { cores: 0 } })).toThrow("unsupported profile hardware");
  const beta = buildNewProfile({ chromiumRuntime: "aliasmode" }, () => false);
  store.upsertProfile({ ...beta, hardware: { cores: 6 } });
  expect(store.getProfile(beta.id)!.hardware).toEqual({ cores: 6 });
  store.setHardware(beta.id, undefined);
  expect(store.getProfile(beta.id)!.hardware).toBeUndefined();
  store.close();
});

test("a typed count reaches Chromium runtimes, and Chromium 155 caps at this computer's", () => {
  const cloak = { ...cloakProfile(), hardware: { cores: 32 } };
  expect(deriveFingerprintFlags(cloak, 8)).toContain("--fingerprint-hardware-concurrency=32");
  const beta = { ...buildNewProfile({ chromiumRuntime: "aliasmode" }, () => false), hardware: { cores: 32 } };
  expect(deriveFingerprintFlags(beta, 8)).toContain("--fingerprint-hardware-concurrency=8");
  expect(deriveFingerprintFlags({ ...beta, hardware: { cores: 4 } }, 8)).toContain("--fingerprint-hardware-concurrency=4");
  expect(editedProfileHardware(cloak, undefined)).toEqual(generateProfileHardware(cloak.fingerprintSeed));
  expect(editedProfileHardware(beta, undefined)).toBeUndefined();
});

test("Cloud carries typed cores for Chromium 155 in its current schema", () => {
  const { identity: _identity, ...made } = buildNewProfile({ chromiumRuntime: "aliasmode" }, () => false);
  const beta = { ...made, hardware: { cores: 6 } };
  const payload = encodePortableProfile(beta);
  expect(payload.schemaVersion).toBe(3);
  expect(payload.profile).toMatchObject({ hardware: { cores: 6 } });
  expect(decodePortableProfile(payload).profile.hardware).toEqual({ cores: 6 });
});

test("Cloud carries stored hardware in schema V4, which older clients reject", () => {
  const profile = cloakProfile();
  const payload = encodePortableProfile(profile);
  expect(payload.schemaVersion).toBe(4);
  expect(payload.profile).toMatchObject({ hardware: profile.hardware });
  expect(decodePortableProfile(payload).profile.hardware).toEqual(profile.hardware);
  expect(() => decodePortableProfile({ ...payload, schemaVersion: 1 } as any)).toThrow("unsupported portable profile payload");
  const { hardware: _hardware, ...withoutHardware } = payload.profile as any;
  expect(() => decodePortableProfile({ ...payload, profile: withoutHardware } as any)).toThrow("unsupported portable profile payload");
  expect(() => decodePortableProfile({ ...payload, profile: { ...payload.profile, hardware: { cores: "8" } } } as any))
    .toThrow("unsupported portable profile payload");
});

test("export and import keep stored hardware", () => {
  const profile = cloakProfile();
  const { hardware: _hardware, ...legacy } = cloakProfile();
  const text = serializeAdsTxt([profile, legacy]);
  expect(text.match(/^hardware_cores=\d+$/gm)).toHaveLength(1);
  const imported = parseExport(text).profiles;
  expect(imported.find((item) => item.id === profile.id)?.hardware).toEqual(profile.hardware);
  expect(imported.find((item) => item.id === legacy.id)?.hardware).toBeUndefined();
  expect(serializeXlsxRows([profile]).headers).toContain("hardware_cores");
  expect(serializeXlsxRows([legacy]).headers).not.toContain("hardware_cores");
});

test("the profile edit view shows stored Chromium cores and keeps older profiles automatic", async () => {
  const { handleUiRequest } = await import("./ui.ts");
  const store = new ProfileStore(":memory:");
  const cloak = cloakProfile();
  const beta = buildNewProfile({ chromiumRuntime: "aliasmode" }, () => false);
  const { hardware: _hardware, ...legacy } = cloakProfile();
  for (const profile of [cloak, beta, legacy]) store.upsertProfile(profile);
  const view = async (id: string) =>
    (await (await handleUiRequest(new Request(`http://x/ui/api/profiles/${id}`), {} as any, store))!.json()).profile;
  expect((await view(cloak.id)).hardware).toEqual({ cores: cloak.hardware.cores });
  expect((await view(beta.id)).hardware).toBeUndefined();
  expect((await view(legacy.id)).hardware).toBeUndefined();
  store.close();
});
