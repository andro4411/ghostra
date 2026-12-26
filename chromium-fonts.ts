import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Write a fontconfig file that adds profile-specific fonts without replacing system fonts. */
export function chromiumFontconfigFile(fontsDir: string, systemConf = "/etc/fonts/fonts.conf"): string {
  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const content = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">${escape(systemConf)}</include>
  <dir>${escape(fontsDir)}</dir>
</fontconfig>
`;
  const file = join(dirname(fontsDir), "chromium-fonts.conf");
  try {
    if (readFileSync(file, "utf8") === content) return file;
  } catch {}
  // Renamed into place, so a browser starting at the same time never reads half a file.
  const temp = `${file}.${process.pid}-${Date.now()}.tmp`;
  writeFileSync(temp, content);
  renameSync(temp, file);
  return file;
}
