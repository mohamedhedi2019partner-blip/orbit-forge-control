# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS

## AI Hub — architecture & next steps
- Routes: `/` overview, `/integrations`, `/workflows`, `/activity` (src/routes).
- Data: `src/lib/hub-data.ts` (static; no backend yet). All integrations are "Not verified".
- To connect a provider: 1) store its keys as server secrets in Lovable (Project Settings → Secrets), never in chat or code; 2) add `src/lib/<provider>.functions.ts` with a read-only health check; 3) OAuth providers (Figma, Canva, GitHub App) need a callback route under `src/routes/api/public/`; 4) only after the health check passes, mark it verified and record real events (needs a database such as Lovable Cloud).
