<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/b094de22-ce82-4a57-8947-520cd726d805

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Firebase Hosting Preview

The Firebase Hosting configuration serves the Vite frontend from `dist` and supports client-side routes. This is a static presentation preview only: it does not deploy `server.ts`, so Gemini, WhatsApp, and other `/api/*` features require a separately deployed backend.

Build and deploy the preview with:

```sh
npm ci
npm run build
firebase deploy --only hosting
```
