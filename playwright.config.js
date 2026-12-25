import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const brave = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:5098",
    launchOptions: existsSync(brave) ? { executablePath: brave } : {},
  },
  webServer: {
    command: ".venv/bin/python -m flask --app app run --port 5098",
    url: "http://127.0.0.1:5098/api/me",
    env: {
      CALENDAR_DIR: mkdtempSync(join(tmpdir(), "gmc-")),
      SEED_SAMPLES: "0",
    },
  },
});
