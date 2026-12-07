

### No-cost scheduled worker

If a paid Render worker is not an option, `.github/workflows/scheduled-worker.yml` can run the worker once every 15 minutes using GitHub Actions. This is not an always-on worker; scheduled runs can be delayed, and it does not create a public web URL. The workflow applies pending Prisma migrations, then drains due jobs and exits.

Before enabling it, add these repository **Actions secrets** under Settings → Secrets and variables → Actions:

- `DATABASE_URL` (Neon pooled URL)
- `DIRECT_URL` (Neon direct URL)
- `BETTER_AUTH_SECRET`
- `ENCRYPTION_KEYS`

Add these repository **Actions variables**:

- `APP_URL` (the app's public URL)
- `ENABLE_BACKGROUND_WORKER` set to `true` only after the secrets are configured

`ENCRYPTION_KEY_CURRENT` defaults to `1`; `DEMO_MODE`, `AI_PROVIDER`, and `WHATSAPP_PROVIDER` default to safe demo/mock values. Set `DEMO_MODE=false` and provider credentials only when the corresponding integrations are configured. Never put secrets in workflow files or logs.
