import { defineConfig, devices } from '@playwright/test';

/**
 * E2E_TARGET=cloudflare runs the public suite against the Cloudflare build (`npm run build:cloudflare:e2e`), served
 * locally by the Worker and its static assets (scripts/cloudflare-serve.ts), instead of `next start`. The debates
 * preview projects need a dev server, not a host, so they are left out of that run.
 */
const CLOUDFLARE = process.env.E2E_TARGET === 'cloudflare';
const PORT = Number(process.env.E2E_PORT ?? (CLOUDFLARE ? 8787 : 3107));
const CI = !!process.env.CI;
/** A dev server with DEBATES_PREVIEW=1, the owner's preview, which renders unpublished debate drafts: here the e2e fixture draft. */
const PREVIEW_PORT = Number(process.env.E2E_PREVIEW_PORT ?? PORT + 20);
const PREVIEW = /\.preview\.spec\.ts$/;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: 0,
  reporter: CI ? [['github'], ['list'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  expect: {
    // Visual snapshots: no animation or caret, and a small tolerance for anti-aliasing only. The per-pixel
    // threshold is tighter than Playwright's default 0.2, which let a whole palette change pass unnoticed.
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css', maxDiffPixelRatio: 0.002, threshold: 0.05 },
  },
  // Chromium, Firefox and WebKit on desktop, plus an Android and an iOS phone. Visual snapshots run on the two Chromium projects only.
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } }, testIgnore: PREVIEW },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 900 } }, testIgnore: PREVIEW },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 900 } }, testIgnore: PREVIEW },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: PREVIEW },
    { name: 'iphone', use: { ...devices['iPhone 14'] }, testIgnore: PREVIEW },
    ...(CLOUDFLARE
      ? []
      : [
          { name: 'preview-desktop', use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${PREVIEW_PORT}` }, testMatch: PREVIEW },
          { name: 'preview-mobile', use: { ...devices['Pixel 7'], baseURL: `http://localhost:${PREVIEW_PORT}` }, testMatch: PREVIEW },
        ]),
  ],
  webServer: CLOUDFLARE
    ? [
        {
          // Reading the routing files of tens of thousands of assets takes a while before the server answers.
          command: `npx tsx scripts/cloudflare-serve.ts --port ${PORT}`,
          url: `http://localhost:${PORT}/robots.txt`,
          reuseExistingServer: !CI,
          timeout: 180_000,
        },
      ]
    : [
        {
          command: `npx next start -p ${PORT}`,
          url: `http://localhost:${PORT}`,
          reuseExistingServer: !CI,
          timeout: 60_000,
        },
        {
          command: `DEBATES_PREVIEW=1 CONTENT_ROOTS=content:e2e/fixtures/content npx next dev -p ${PREVIEW_PORT}`,
          url: `http://localhost:${PREVIEW_PORT}/debates`,
          reuseExistingServer: !CI,
          timeout: 120_000,
        },
      ],
});
