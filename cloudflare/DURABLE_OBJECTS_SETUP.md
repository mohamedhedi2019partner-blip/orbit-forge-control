# Durable Object usage counter setup

The Worker now expects a Durable Object namespace binding named `USAGE_COUNTER` and exports the class `UsageCounter`.

Before deploying this Worker version, configure Cloudflare:

1. Create a SQLite-backed Durable Object namespace for class `UsageCounter`.
2. Add a Worker binding named `USAGE_COUNTER` pointing to that namespace.
3. Add a Durable Object migration that registers `UsageCounter` as a new SQLite class (for example, migration tag `v1`).
4. Deploy the Worker code and migration together, then verify the binding is available.
5. Run concurrent reservation tests and confirm the global daily limit (20) and per-user daily limit (10).

Important:
- Do not deploy the Worker before the binding and migration exist. The code intentionally fails closed with HTTP 503 if the binding is missing.
- Existing KV counters are no longer used by the updated code; historical counts are not migrated automatically. The new counter starts from zero on its first daily key.
- This setup is not active until Cloudflare configuration and deployment are completed.
- No Cloudflare dashboard setting or production deployment was changed by this code-only update.
