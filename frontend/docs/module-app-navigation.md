# Module and App Navigation Guide

This guide explains how navigation is wired between shared module navigation, Next App Router entries, and feature pages.

## Why this pattern

Navigation is URL based in Next App Router. Side navigation points to URL routes, and route files under src/app map those URLs to module page components.

## Current flow

1. Define nav item routes in src/shared/navigation/moduleNavigation.ts.
2. Sidebar reads those routes using src/shared/navigation/useModuleNavigation.ts.
3. Sidebar links use Next Link href values from nav items.
4. App Router route files under src/app/<module>/<route>/page.tsx render module page components.

## Add a new route (example)

Example target: /disconnect/new-queue

1. Add nav entry in src/shared/navigation/moduleNavigation.ts.
   - id: disconnect-new-queue
   - route: /disconnect/new-queue
   - label: New Queue

2. Create module page implementation.
   - src/modules/disconnect/disconnect/new-queue/page.tsx

3. Create app route wrapper.
   - src/app/disconnect/new-queue/page.tsx

4. Route wrapper should be thin.

```tsx
import NewQueuePage from "@disconnect/pages/new-queue/page";

export default function DisconnectNewQueuePage() {
  return <NewQueuePage />;
}
```

5. Verify route guard test still passes.
   - src/shared/navigation/__tests__/moduleNavigation.routes.test.ts

## Rules of thumb

- Keep src/app files thin and route focused.
- Keep business and screen logic in src/modules.
- Keep a single source of route truth in moduleNavigation.
- If a nav route is added, add the matching app route file in the same change.

## Troubleshooting

- Symptom: clicking sidenav item returns 404.
  - Check if src/app route file exists for that nav route.
- Symptom: route exists but no fresh API call.
  - Check query options such as staleTime, refetchOnMount, and refetchOnWindowFocus.
