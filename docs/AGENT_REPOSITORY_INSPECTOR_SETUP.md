# Enable the guarded GitHub repository inspector

This setup enables **read-only** inspection from the signed-in Orbit Forge staging app. It does not enable file edits, branch creation, pull requests, merges, or production deployments.

## 1. Create a narrowly scoped GitHub token

In GitHub, open **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.

Use these settings:

- Token name: `Orbit Forge repository inspector (read-only)`
- Resource owner: the owner of `mohamedhedi2019partner-blip/orbit-forge-control`
- Repository access: **Only select repositories** → `orbit-forge-control`
- Repository permissions:
  - **Metadata: Read-only** (required)
  - **Contents: Read-only** (required)
- Do not grant Issues, Pull requests, Actions, Administration, Secrets, or Contents write permissions.
- Set an expiry and record it in your own password manager.

Copy the token once. **Do not paste it into ChatGPT, a browser field, a GitHub issue, or source code.**

## 2. Add it as a Supabase Edge Function secret

Open the Supabase project used by Orbit Forge, then:

1. Go to **Edge Functions → Secrets** (the project-level secrets page).
2. Add a secret named exactly `GITHUB_TOKEN`.
3. Paste the fine-grained token as its value and save.
4. Do not add this value to Vercel environment variables or frontend configuration. The inspector reads it only with `Deno.env.get("GITHUB_TOKEN")` on the Supabase server.

If the project UI does not expose Edge Function secrets, stop and use the Supabase CLI from a trusted device instead:

```sh
supabase secrets set GITHUB_TOKEN
```

When prompted, provide the token locally. Do not put the token literal in shell history or share it in a message.

## 3. Deployment status

The read-only `orbit-forge-repository-inspector` Edge Function is already deployed to the Supabase project (version 1, JWT verification enabled). It is fail-closed and returns HTTP 503 until the server-side `GITHUB_TOKEN` secret is configured.

No redeployment is needed after adding the secret. If the function source changes later, deploy only this function from a trusted checkout linked to the correct Supabase project:

```sh
supabase functions deploy orbit-forge-repository-inspector
```

Do not deploy `orbit-forge-dispatch`, change production Worker bindings, or run a production deployment as part of this step.

## 4. Verify from the staging app

Open the staging `/run` page, sign in with Google, and select **افحص المستودع**.

Expected success:
- Repository name and default branch are shown.
- The latest commit summary and short SHA are shown.
- The UI labels access as read-only.

Expected safe failure:
- If the token is absent or invalid, the endpoint returns an error and does not modify repository contents.

## 5. Revoke or rotate

If the token is exposed, revoke it immediately in GitHub and replace the Supabase secret. Rotate it before expiry. Never reuse this read-only token for future write automation.

## What remains disabled after this setup

This token cannot create repair branches, commit code, open pull requests, approve changes, merge, or deploy. Those capabilities require a separate implementation and a separately scoped write credential, protected by CI and explicit approval. Keep them disabled until their own tests and review gates are complete.
