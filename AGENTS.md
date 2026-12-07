<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## AI Hub rules
- Integration, workflow and demo-event data live in `src/lib/hub-data.ts`; status only via `getStatus()` (why: one place enforces "not verified until tested").
- Future provider calls go in `src/lib/<provider>.functions.ts` with secrets read from `process.env` in the handler (why: credentials never reach the client).
- UI pieces live in `src/components/hub/`; layout shell wraps `<Outlet />` in `__root.tsx`, html is `lang="ar" dir="rtl" class="dark"`.
- Sign-in readiness only via `getAuthConfigStatus()` in `src/lib/auth-config.ts`; no sign-in UI until Supabase is linked and tested (why: never ship a login that cannot work).
