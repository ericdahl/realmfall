import { defineConfig } from '@playwright/test';

declare const process: { env: Record<string, string | undefined> };

export default defineConfig({
  testDir: 'e2e',
  // Headless Chromium draws the world in software at about a frame a second, so a spec that walks
  // a hero around takes a while; real frame rates are checked with ?fps on a real machine.
  timeout: 180_000,
  // Each spec renders WebGL in software; running them side by side starves them of CPU and times out.
  workers: 1,
  // With one worker nothing runs side by side, but CI's shards may then split a file's tests between
  // them: the sixteen creature tests alone are half an hour, and would otherwise all land on one shard.
  fullyParallel: true,
  use: { baseURL: 'http://localhost:5182', launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: { command: 'npx vite --port 5182 --strictPort', url: 'http://localhost:5182', reuseExistingServer: true },
  projects: [{ name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } } }],
});
