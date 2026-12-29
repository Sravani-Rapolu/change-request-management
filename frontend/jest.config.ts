import type { Config } from "jest";
import nextJest from "next/jest.js";

const createJestConfig = nextJest({
  dir: "./",
});

const config: Config = {
  coverageProvider: "v8",
  testEnvironment: "jsdom",
  testMatch: ["**/__tests__/**/*.test.{ts,tsx}", "**/?(*.)+(spec|test).{ts,tsx}"],
  testPathIgnorePatterns: ["/node_modules/", "/playwright/", "/__tests__/e2e/"],
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  moduleNameMapper: {
    "^react-markdown$": "<rootDir>/jest.mocks/react-markdown.tsx",
    "^remark-gfm$": "<rootDir>/jest.mocks/remark-gfm.ts",
    "^@/(.*)$": "<rootDir>/src/$1",
    "^@shared/(.*)$": "<rootDir>/src/shared/$1",
    "^@modules/(.*)$": "<rootDir>/src/modules/$1",
    "^@disconnect/(.*)$": "<rootDir>/src/modules/disconnect/$1",
    "^@network-planning/(.*)$": "<rootDir>/src/modules/network-planning/$1",
    "^@order-entry/(.*)$": "<rootDir>/src/modules/order-entry/$1",
    "^@im-change-ui/(.*)$": "<rootDir>/src/modules/im-change-ui/$1",
    "^@change-management/(.*)$": "<rootDir>/src/modules/change-management/$1",
    "^@agent-catalog/(.*)$": "<rootDir>/src/modules/agent-catalog/$1",
    "^@inventory/(.*)$": "<rootDir>/src/modules/inventory/$1",
    "^@askops/(.*)$": "<rootDir>/src/modules/askops/$1",

  },
  collectCoverageFrom: [
    "src/app/**/*.{ts,tsx}",
    "src/modules/**/*.{ts,tsx}",
    "!src/app/**/__tests__/**",
    "!src/app/**/*.test.{ts,tsx}",
    "!src/app/**/*.spec.{ts,tsx}",
    "!src/app/**/layout.tsx",
    "!src/app/api/**",
    "!src/app/**/_*.{ts,tsx}",
    // App route wrappers are thin re-exports; covered indirectly by module page tests
    "!src/app/disconnect/**/page.tsx",
    "!src/app/im-change-ui/**/page.tsx",
    "!src/app/change-management/**/page.tsx",
    "!src/app/network-planning/**/page.tsx",
    "!src/app/agent-catalog/**/page.tsx",
    "!src/app/inventory/**/page.tsx",
    "!src/app/askops/**/page.tsx",
    "!src/modules/**/__tests__/**",
    "!src/modules/**/*.test.{ts,tsx}",
    "!src/modules/**/*.spec.{ts,tsx}",
    // These modules remain covered by their own tests, but are excluded from the global gate until coverage is expanded.
    "src/app/askops/**",
    "!src/modules/im-change-ui/**",
    "!src/modules/change-management/**",
    "!src/modules/network-planning/**",
    "!src/modules/agent-catalog/**",
    "!src/modules/inventory/**",
    // Next.js API route handlers — server-side code, excluded from unit coverage
    "!src/modules/disconnect/api/**",
    // Service adapters are not unit-tested in this suite yet
    "!src/modules/disconnect/services/**",
    // Type-only declarations do not contain executable statements
    "!src/modules/disconnect/types/agentManifest.ts",
    // React entry point
    "!src/modules/im-change-ui/main.tsx",
    "!**/node_modules/**",
  ],
  coverageThreshold: {
    global: {
      lines: 80,
      statements: 80,
      branches: 60,
      functions: 33,
    },
  },
};

export default createJestConfig(config);
