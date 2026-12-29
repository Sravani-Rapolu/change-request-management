This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Extending Shared Behavior Config

This project centralizes stable business behavior in shared helper modules:

- Validation/disconnect behavior config: [src/lib/validationAndDisconnectConfig.ts](src/lib/validationAndDisconnectConfig.ts)
- Status semantics config: [src/lib/statusRules.ts](src/lib/statusRules.ts)

### Add a new network behavior

Current state: only the `green` profile is explicitly configured. Other values fall back to the default Green product-line behavior until a dedicated profile is added.

1. Update `KnownNetworkKey` and `NETWORK_BEHAVIOR_CONFIG` in `src/lib/validationAndDisconnectConfig.ts`.
2. Add alias entries in `NETWORK_ALIASES` if the network has alternate names.
3. Reuse helpers in components instead of direct session checks:
	- `getSelectedWorkflowTypeFromSession()`
	- `getProductLineFromNetwork()`
	- `resolveValidationDisconnectBehavior()`

### Add or adjust status behavior

1. Update `STATUS_RULES` in `src/lib/statusRules.ts`.
2. Add canonical value + aliases + terminal/success/failure semantics.
3. Reuse helpers in business logic:
	- `normalizeStatus()`
	- `getStatusLabel()`
	- `isTerminalStatus()`
	- `isFailureStatus()`
	- `isSuccessStatus()`
	- `asOrderStatus()`

### Rule of thumb

- Centralize stable business rules used across 3+ places.
- Keep component-level visual styling local unless styles themselves are reused.

## Adding a New Module

Follow the same pattern used by the `disconnect` module. There are 5 steps.

---

### Step 1 — Create the module folder under `src/modules/<module-name>/`

```
src/modules/<module-name>/
  api/
    endpoints.ts          ← base URL constants / endpoint paths
    get_<resource>.ts     ← one file per API call
    _lib/
      mock.ts             ← mock data loader (used in dev/test)
  components/
    Sidebar.tsx           ← module-specific sidebar
    <Feature>.tsx         ← other UI components
    __tests__/
      <Feature>.test.tsx
  hooks/
    use<Hook>.ts          ← custom React hooks
  pages/
    layout.tsx            ← module layout (auth gates, sidebar, header)
    page.tsx              ← root/dashboard page implementation
    <sub-page>/
      page.tsx            ← sub-page implementation
      __tests__/
        page.test.tsx
  services/
    <name>Service.ts      ← external service clients (e.g. agent manifest)
  store/
    index.ts              ← Zustand store (state + actions)
    authStore.ts          ← auth store slice (if needed)
  types/
    index.ts              ← TypeScript types for this module
  utils/
    dashboardAPI.ts       ← data-fetching helpers
    errorHandler.ts       ← error wrapper
    httpClient.ts         ← fetch wrapper
    queryHooks.ts         ← useQueryWithError / useMutationWithError
    storageUtils.ts       ← sessionStorage helpers
    __tests__/
      <util>.test.ts
```

> Use the module name as the path alias prefix throughout: `@<module-name>/store`, `@<module-name>/components/...`

---

### Step 2 — Register the path alias in 2 places

**`tsconfig.json`** → `compilerOptions.paths`:

```json
"@<module-name>/*": ["./src/modules/<module-name>/*"]
```

**`jest.config.ts`** → `moduleNameMapper`:

```ts
"^@<module-name>/(.*)$": "<rootDir>/src/modules/<module-name>/$1",
```

> Without this, Jest cannot resolve `@<module-name>/store` etc. in tests. See the existing `@disconnect/*` entries as a reference.

---

### Step 3 — Create Next.js route wrappers under `src/app/<module-name>/`

`src/app/` is **route-only** — no business logic lives here.

**`src/app/<module-name>/layout.tsx`** — full layout (auth gates, sidebar, header). Copy from [src/app/disconnect/layout.tsx](src/app/disconnect/layout.tsx) and adapt:

```tsx
"use client";
import { useAppStore } from "@<module-name>/store";
import AuthGate from "@shared/components/AuthGate";
import ProtectedGate from "@shared/components/ProtectedGate";
import Sidebar from "@<module-name>/components/Sidebar";
import Header from "@shared/components/Header";
import Breadcrumbs from "@shared/components/Breadcrumbs";

export default function <ModuleName>Layout({ children }: { children: React.ReactNode }) {
  // auth + login wiring — see src/app/disconnect/layout.tsx for the full pattern
  return (
    <AuthGate>
      <ProtectedGate>
        <div className="app-shell">
          <Sidebar />
          <div className="main-content">
            <Header />
            <Breadcrumbs />
            {children}
          </div>
        </div>
      </ProtectedGate>
    </AuthGate>
  );
}
```

**`src/app/<module-name>/page.tsx`** — thin wrapper (same pattern for every sub-page):

```tsx
import RootPage from "@<module-name>/pages/page";

export default function <ModuleName>RootPage() {
  return <RootPage />;
}
```

**`src/app/<module-name>/<sub-page>/page.tsx`** — one thin wrapper per sub-route:

```tsx
import SubPage from "@<module-name>/pages/<sub-page>/page";

export default function <ModuleName><SubPage>Page() {
  return <SubPage />;
}
```

---

### Step 4 — Register the module in navigation

In **[src/shared/navigation/moduleNavigation.ts](src/shared/navigation/moduleNavigation.ts)**:

**a) Extend `AppModuleId`:**

```ts
export type AppModuleId = "home" | "disconnect" | "<module-name>";
```

**b) Add to `MODULE_META`:**

```ts
"<module-name>": {
  id: "<module-name>",
  basePath: "/<module-name>",
  title: "<Display Title>",
  subtitle: "<Short subtitle>",
  defaultRoute: "/<module-name>",
},
```

**c) Add a route map and nav items to `MODULE_NAVIGATION`:**

```ts
const <MODULE>_ROUTE_MAP: Record<string, string> = {
  "<module-name>-root": "/<module-name>",
  "<module-name>-<sub>": "/<module-name>/<sub>",
};

const <module>Route = (id: string, fallback: string) => <MODULE>_ROUTE_MAP[id] ?? fallback;

// inside MODULE_NAVIGATION:
"<module-name>": [
  { id: "<module-name>-root", route: <module>Route("<module-name>-root", "/<module-name>"),        label: "Dashboard" },
  { id: "<module-name>-<sub>", route: <module>Route("<module-name>-<sub>", "/<module-name>/<sub>"), label: "<Sub Label>" },
],
```

> The Sidebar and Breadcrumbs read this map automatically — no other files need changing.

---

### Step 5 — Write tests and verify

Add a co-located `__tests__/` test for every page, component, and utility following the disconnect pattern:

- **Page test** (`pages/<sub-page>/__tests__/page.test.tsx`) — mock store, API hooks, and navigation; assert rendered output.
- **Component test** (`components/__tests__/<Component>.test.tsx`) — render + assertion.
- **Utility test** (`utils/__tests__/<util>.test.ts`) — pure unit tests.

Run the full suite after wiring everything up:

```powershell
$env:CI="true"; npx jest --watchAll=false --no-coverage --forceExit --runInBand
```

All existing suites must stay green and `npx tsc --noEmit` must be clean before opening a PR.

---

### Module-wise Code Coverage

Generate coverage locally with:

```powershell
npm run test:coverage
```

Coverage reports are written to `coverage/`:

- `coverage/lcov-report/index.html` — interactive HTML report
- `coverage/coverage-summary.json` — aggregate and file-level summary
- `coverage/coverage-final.json` — detailed coverage data

Open the interactive report on Windows with:

```powershell
Start-Process coverage/lcov-report/index.html
```

The report can be grouped by these module source paths:

| Module | Source path |
| --- | --- |
| AskOps | `src/app/askops` |
| Disconnect | `src/modules/disconnect` |
| IM Change UI | `src/modules/im-change-ui` |
| Network Planning | `src/modules/network-planning` |
| Shared | `src/shared` |

Example module-wise output:

```text
| Module | Lines | Statements | Status |
| --- | ---: | ---: | --- |
| app/askops | 82.40% | 82.40% | OK |
| modules/disconnect | 86.15% | 86.15% | OK |
| modules/im-change-ui | 72.10% | 72.10% | Report only |
| modules/network-planning | 68.50% | 68.50% | Report only |
| shared | n/a | n/a | No files |
```

To add a module to the CI report, add its source path to the module map in `.github/workflows/cicd.yml`:

```js
const modules = {
  "modules/new-module": "src/modules/new-module",
};
```

In CI, the quality gate publishes a module-wise Markdown table in the GitHub Actions job summary and uploads it as the `module-coverage-report` artifact.

The current global Jest thresholds are 80% for lines and statements, 60% for branches, and 33% for functions. Modules temporarily excluded in `jest.config.ts` are not included in the global denominator, but their tests continue to run normally.

---

### Checklist

- [ ] `src/modules/<module-name>/` folder created with all sub-folders
- [ ] `tsconfig.json` path alias added (`@<module-name>/*`)
- [ ] `jest.config.ts` `moduleNameMapper` entry added
- [ ] `src/app/<module-name>/layout.tsx` created (full layout)
- [ ] `src/app/<module-name>/page.tsx` + sub-page wrappers created (thin wrappers)
- [ ] `AppModuleId`, `MODULE_META`, `MODULE_NAVIGATION` updated in `moduleNavigation.ts`
- [ ] Tests added for all pages, components, and utils
- [ ] `npx jest` runs green (no regressions)
- [ ] `npx tsc --noEmit` runs clean (no new type errors)

---

## Module-Specific Styling (avoiding global CSS leakage)

If a module needs its own plain `.css` file (not CSS Modules/Tailwind classes), Next.js does **not**
scope that import to the module — once loaded, it stays applied to the whole app, even after
navigating to a different module. Follow these rules when adding or editing a module's `styles.css`:

1. **Wrap every route of the module in one shared scope class**, added on the module's `layout.tsx`
   wrapper (the actual common ancestor of every page in the module — not just the "root" page
   component, since sub-routes can render their own top-level component directly):

   ```tsx
   // src/app/<module-name>/layout.tsx
   <div className="flex-1 min-h-0 overflow-auto <module-name>-scope">{children}</div>
   ```

2. **Prefix every selector in the module's CSS with that scope class.** Never write bare
   `*`, `html`, `body`, `#root`, or bare element selectors (`button`, `input`, `select`, `textarea`,
   `a`, `tr`) — they apply document-wide and override every other module:

   ```css
   /* ❌ leaks to the whole app */
   button { ... }
   input[type="text"] { ... }

   /* ✅ scoped to this module only */
   .<module-name>-scope button { ... }
   .<module-name>-scope input[type="text"] { ... }
   ```

   Namespaced class selectors (e.g. `.portal-header`, `.dashboard-grid`) are lower risk and can stay
   bare, but any `:root` usage must become `.<module-name>-scope` (or
   `.<module-name>-scope:not(...)`) so theme variables/attributes don't leak to `<html>`.

3. **Never mutate `document.documentElement` / `document.body`** (e.g. for theme attributes). Set
   `data-theme` (or similar) directly on the scoped wrapper element via React state instead — DOM
   mutations outside React aren't cleaned up on navigation and persist across modules.

4. **Before adding new CSS, check every `pages/**/page.tsx` in the module** to confirm which routes
   bypass the main page component — each one needs to render inside the scoped wrapper too, or its
   styles will be missing.

See `src/modules/im-change-ui/styles.css` and `src/app/im-change-ui/layout.tsx` for a reference
implementation of this pattern.

---

## Project Docs

- Module and app navigation: [docs/module-app-navigation.md](docs/module-app-navigation.md)
