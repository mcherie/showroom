# Update: Biome Lint Rule for React Compiler Memoization Guard

**Date:** February 15, 2026
**Affects:** `biome.jsonc`

## Summary

With React Compiler enabled, manual `useCallback`, `useMemo`, and `memo` are unnecessary and can interfere with the compiler's optimizations. This Biome rule catches them at lint time.

## What to Add

**In `biome.jsonc`**, add `noRestrictedImports` to the `style` rules inside `linter.rules`:

```jsonc
"style": {
  "useNodejsImportProtocol": {
    "level": "warn",
    "fix": "safe"
  },
  "noRestrictedImports": {
    "level": "error",
    "options": {
      "paths": {
        "react": {
          "importNames": ["useCallback", "useMemo", "memo"],
          "message": "React Compiler handles memoization. Remove manual useCallback/useMemo/memo."
        }
      }
    }
  }
}
```

## Verification

```bash
pnpm lint
```

Any existing `import { useCallback } from "react"` (or `useMemo`/`memo`) will now error. Remove the imports and the wrapping calls — React Compiler handles memoization automatically.

## CLAUDE.md Update

No changes needed. The existing note "React Compiler is enabled - avoid manual memoization unless necessary" already covers the intent; the Biome rule now enforces it.
