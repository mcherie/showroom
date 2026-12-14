# Update: Fix Vitest ESM Compatibility (Config + jsdom)

**Date:** March 9, 2026
**Affects:** `vitest.config.ts` (renamed), `package.json` (jsdom version)

## The Problem

Tests on `main` fail with `ERR_REQUIRE_ESM` before any test runs. Two separate ESM issues compound:

1. **Vite 7 and `@vitejs/plugin-react` v5 are ESM-only.** Node's `require()` can't load them from a `.ts` config file. The config file must be explicitly ESM.
2. **jsdom v27 introduced ESM-only dependencies** (`cssstyle`, `data-urls`, `html-encoding-sniffer`, etc.) that trigger the same `ERR_REQUIRE_ESM` at test runtime, even with the config fix. This is a [known vitest issue](https://github.com/vitest-dev/vitest/issues/9281).

## Fix 1: Rename vitest config

Rename `vitest.config.ts` to `vitest.config.mts`. This tells Node to treat the config as ESM without adding `"type": "module"` to `package.json` (which would affect the entire project). This is the [fix recommended by the Vite docs](https://vite.dev/guide/troubleshooting).

```bash
mv vitest.config.ts vitest.config.mts
```

The file contents stay the same:

```typescript
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", ".next"],
    alias: {
      "@/": new URL("./src/", import.meta.url).pathname,
    },
    coverage: {
      provider: "v8",
      include: [
        "src/app/**/*.{js,jsx,ts,tsx}",
        "src/components/**/*.{js,jsx,ts,tsx}",
        "src/lib/**/*.{js,jsx,ts,tsx}",
      ],
      exclude: ["**/*.d.ts", "**/node_modules/**", "**/.next/**"],
    },
    clearMocks: true,
  },
});
```

## Fix 2: Downgrade jsdom

Downgrade jsdom from v27 to v26, which doesn't have ESM-only transitive dependencies:

```bash
pnpm add -D jsdom@^26
```

## Alternatives Considered

- `"type": "module"` in `package.json` — too broad, can break other tooling
- `pool: 'forks'` in vitest config — works around worker thread ESM issues but doesn't fix config loading

## Verification

```bash
pnpm test
```

Tests should run without `ERR_REQUIRE_ESM` errors.
