# Orbit Forge AI Worker API

The Worker exposes public, read-only discovery endpoints. These endpoints do not start tasks and do not require a Supabase session.

- `GET /` — service metadata and endpoint links.
- `GET /health` — health, model, role IDs, and task/token limits.
- `GET /agents` — the four workflow roles and their responsibilities.
- `GET /capabilities` — supported capabilities and configured provider state.
- `GET /manifest` — machine-readable endpoint manifest.
- `GET /openapi.json` — OpenAPI 3.1 document.

Task operations require a valid Supabase access token in `Authorization: Bearer <token>`:

- `POST /run` — execute the four-stage workflow.
- `POST /repair` — propose a guarded code repair on an isolated Git branch. GitHub Actions opens a draft pull request only after CI succeeds. It does not merge or deploy production.

The current four workflow roles share one Cloudflare Workers AI model. Claude and Manus are not configured and are not called. The discovery endpoints describe the deployed Worker configuration; they do not claim that the four roles are four independent model providers.
