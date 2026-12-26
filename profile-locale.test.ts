import { expect, test } from "bun:test";
import { canonicalTimezone, localeForCountry, localeForTimezone, normalizeProfileLocale } from "./profile-locale.ts";
import { completeProfileFingerprint } from "./profile-engine.ts";
import { buildNewProfile } from "./create.ts";
import { parseExport, serializeAdsTxt, serializeXlsxRows } from "./parse.ts";
import { parseImportFile } from "./import-formats.ts";
import { writeXlsx } from "./xlsx.ts";
import { encodePortableProfile, decodePortableProfile } from "./portable-profile.ts";
import { ProfileStore } from "./store.ts";
import { importBuffers } from "./inbox.ts";

test("timezone helpers canonicalize IANA casing and choose a stable locale", () => {
  expect(canonicalTimezone("america/los_angeles")).toBe("America/Los_Angeles");
  expect(localeForTimezone("America/New_York")).toBe("en-US");
  expect(localeForCountry("FR")).toBe("fr-FR");
  expect(normalizeProfileLocale("fr-ca")).toBe("fr-CA");
});

test("Chromium locale is completed from the saved timezone, not measured language", () => {
  const profile = buildNewProfile({ engine: "chromium" }, () => false);
  delete profile.locale;
  profile.timezone = "America/New_York";
  profile.fpObserved = { language: "zh-CN" };
  const completed = completeProfileFingerprint(profile);
  expect(completed.locale).toBe("en-US");
  expect(completeProfileFingerprint(completed)).toEqual(completed);
});

test.each(["en", "fr-CA", "zh-Hans-CN"])("Chromium retains explicit BCP-47 locale %s", (locale) => {
  const profile = completeProfileFingerprint({ ...buildNewProfile({ engine: "chromium" }, () => false), locale });
  expect(profile.locale).toBe(locale);
  expect(profile).not.toHaveProperty("firefox");
  expect(completeProfileFingerprint(profile)).toEqual(profile);
});

test("Chromium locale survives TXT, XLSX, portable transfer, and sparse re-import", async () => {
  const profile = completeProfileFingerprint({
    ...buildNewProfile({ engine: "chromium" }, () => false),
    locale: "fr-CA",
    timezone: "America/Toronto",
  });
  expect(parseExport(serializeAdsTxt([profile])).profiles[0]!.locale).toBe("fr-CA");
  const { headers, rows } = serializeXlsxRows([profile]);
  expect((await parseImportFile("profiles.xlsx", await writeXlsx(headers, rows))).profiles[0]!.locale).toBe("fr-CA");
  const transferred = decodePortableProfile(encodePortableProfile(profile)).profile;
  expect(transferred.locale).toBe("fr-CA");
  expect(transferred.engine).toBe("chromium");
  expect(transferred).not.toHaveProperty("firefox");

  const store = new ProfileStore(":memory:");
  try {
    store.upsertProfile(profile);
    await importBuffers(store, [{
      name: "rename.txt",
      bytes: new TextEncoder().encode("id=" + profile.id + "\nname=New name\n"),
    }], () => {});
    expect(store.getProfile(profile.id)).toMatchObject({
      name: "New name", locale: "fr-CA", timezone: "America/Toronto", engine: "chromium",
    });
  } finally {
    store.close();
  }
});
