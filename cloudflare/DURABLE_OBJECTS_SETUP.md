# Durable Object usage counter activation

The Worker exports `UsageCounter` as a SQLite-backed Durable Object and accesses it through `ctx.exports.UsageCounter`. This avoids a pre-created external namespace binding.

## What is prepared

- The Worker source imports `DurableObject` from `cloudflare:workers`.
- `UsageCounter` extends `DurableObject` and uses transactional storage.
- The version metadata declares:
  ```json
  {
    "compatibility_flags": ["enable_ctx_exports"],
    "exports": {
      "UsageCounter": {
        "type": "durable-object",
        "storage": "sqlite"
      }
    }
  }
  ```
- Cloudflare Worker version 20 has been uploaded without deployment. Existing AI, Supabase, and KV bindings were retained.

## Activation

Cloudflare provisions the SQLite-backed Durable Object namespace on the first deployment of the version declaring this export. The version is currently uploaded but not deployed, so the namespace is not active yet.

Before activation:
1. Review the Draft PR and the uploaded version.
2. Approve deployment of Worker version 20.
3. After deployment, verify `/health` and run a controlled, non-paid counter check.
4. Only then consider the usage counter active.

Do not add a separate `USAGE_COUNTER` binding: the Worker uses `ctx.exports.UsageCounter`.

No production deployment or Supabase Edge Function deployment has been performed as part of this preparation.
