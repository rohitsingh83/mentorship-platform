import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

const API_PORT = 4100;
const WEB_PORT = 3100;
// Use a preinstalled Chromium when one is provided (e.g. CI images); otherwise Playwright's own.
const executablePath = process.env.PW_CHROMIUM_PATH || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "off",
    permissions: ["camera", "microphone"],
    launchOptions: {
      executablePath,
      // Fake camera + mic so the WebRTC call can run headless.
      args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    },
  },
  webServer: [
    {
      command: "npm start",
      cwd: "../backend",
      port: API_PORT,
      env: { PORT: String(API_PORT), CLIENT_ORIGIN: `http://localhost:${WEB_PORT}`, SUPABASE_URL: "", RECONNECT_GRACE_MS: "3000" },
      reuseExistingServer: false,
    },
    {
      command: `npx next build && npx next start -p ${WEB_PORT}`,
      port: WEB_PORT,
      env: { NEXT_PUBLIC_API_URL: `http://localhost:${API_PORT}`, NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: "" },
      timeout: 240_000,
      reuseExistingServer: false,
    },
  ],
});
