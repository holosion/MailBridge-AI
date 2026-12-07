<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# MailBridge AI

MailBridge includes a Next.js application backed by PostgreSQL/Prisma, a separate background worker, and a Vite-based Firebase demo preview.

## Run locally

**Prerequisites:** Node.js 24.12 or newer and PostgreSQL.

1. Install dependencies with `npm ci`.
2. Copy [.env.example](.env.example) to `.env` and set the database URLs, auth secret, and encryption key.
3. Apply migrations with `npm run db:migrate`.
4. Run the Next.js app with `npm run dev`; run the job worker separately with `npm run worker`.

## Firebase Hosting Preview

The Firebase Hosting site serves the Vite presentation demo from `dist`. It does not host the Next.js API or background worker.

Build and deploy the preview with:

```sh
npm ci
npm run build:vite
firebase deploy --only hosting
```

Run the Vite demo locally with `npm run dev:vite`.

## Vercel, Neon, and Render deployment

- **Vercel:** deploys the Next.js app and its API routes from the repository root. `npm run build` generates Prisma Client and builds Next.js.
- **Neon:** provides PostgreSQL. Set `DATABASE_URL` to Neon's pooled connection URL and `DIRECT_URL` to its direct URL for Prisma migrations.
- **Render:** deploys the long-running background worker from [render.yaml](./render.yaml). The worker processes Gmail sync and queued notification jobs.

Deployment order:

1. Create a Neon database and configure `DATABASE_URL` (pooled) and `DIRECT_URL` (direct).
2. Import the GitHub repository into Vercel, choose its production URL, and set the required variables from `.env.example`. Keep `DEMO_MODE=true`, `AI_PROVIDER=mock`, and `WHATSAPP_PROVIDER=mock` for the first deployment.
3. Run `npm run db:migrate` against Neon before deploying the app and worker.
4. Deploy the Vercel project.
5. Create the Render Blueprint from [render.yaml](./render.yaml) and set the same database, auth, encryption, and `APP_URL` variables. Its worker uses the paid `starter` plan.

To enable live Gmail summaries, set `DEMO_MODE=false`, configure Google OAuth credentials and the callback URL `<APP_URL>/api/gmail/callback`, then set `AI_PROVIDER=gemini` and provide `GEMINI_API_KEY` in both Vercel and Render. Configure any messaging provider separately. Never commit production secrets or paste them into chat.

The Firebase site remains a static demo; deploying this stack does not automatically connect it to the Next.js app. Telegram integration is not implemented yet.
