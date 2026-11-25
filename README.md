# API-JSON-Workbench

A stark monochrome Manifest V3 Chrome Side Panel extension for live `fetch` / `XMLHttpRequest` inspection, structural baseline diffing, AI-generated TypeScript interfaces & Zod schemas (via Gemini), and live response mock overrides.

## Features

- **Live Fetch & XHR Capture**: Intercepts `window.fetch` and `XMLHttpRequest` in the `MAIN` world at `document_start`, cloning responses without breaking the host page and labeling binary/gzipped payloads as `[Compressed / Binary Payload]`.
- **Analytics Filter**: **Hide Analytics** toggle in the top bar (enabled by default) filters out `posthog.com`, `google-analytics.com`, `sentry.io`, and `segment.io`.
- **Payload & Response Inspector**: Pretty-printed JSON, live search with match counts, **Copy JSON**, **Copy as cURL**, and **Pin Baseline**.
- **Types & Mock (Pro)**: Calls `gemini-2.5-flash` with Structured JSON Output (`responseMimeType: "application/json"` + `responseSchema`) to generate TypeScript interfaces, a Zod schema, and edge-case chaos mock JSON, with an **Inject Mock Override** toggle synced to the active page.
- **Structural Diff (Pro)**: Compares live responses against pinned baselines and highlights additions, removals, and type drift.
- **License Activation**: Configurable Dodo Payments / Lemon Squeezy license validation modal (supports `PRO-DEV-TEST` for local testing).

## Development

```bash
npm install
npm run dev
npm run build
npm run lint
```

## Load Unpacked in Chrome

1. Run `npm run build` to generate `dist/`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder.
