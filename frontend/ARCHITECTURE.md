# Architecture

## Intent

This app uses the Next.js App Router only. The folder layout is meant to keep routing, screens, reusable UI, and service code separate.

## Folder Roles

- `src/app`: route entry points, layouts, redirects, and API route handlers.
- `src/screens`: screen-level UI that is rendered by route files.
- `src/screens/dashboard`: dashboard feature screens and dashboard-only styles.
- `src/components`: reusable UI components shared across screens.
- `src/services`: browser-side API clients and mock-backed data access helpers.
- `public/mock`: mock JSON payloads used by the local API routes.

## Rules

1. Keep route files thin. A file in `src/app` should usually import a screen and render it.
2. Put dashboard-specific screens in `src/screens/dashboard` rather than mixing them with unrelated screens.
3. Put reusable UI in `src/components`, not inside `src/app`.
4. Keep provider setup centralized in `src/providers/Providers.tsx`.
5. Do not use `src/pages`; Next treats that as a real router and it creates accidental routes.

## Current Flow

- `/` redirects to `/home`
- `/home` handles role selection
- `/dashboard` renders the protected dashboard shell
- `/dashboard/activity-dashboard` renders the activity dashboard
- `/api/dashboard/*` serves dashboard data to the browser