# PostHog Analytics — Conventions

Canonical guidance for PostHog / analytics work in this project. `AGENTS.md` and `.cursor/rules/posthog-integration.mdc` both point here, so these rules live in one place and can't silently drift.

## Integration points

- **Server-side:** create a client with `createPostHogClient()` from `src/lib/posthog-client.ts`, `capture()` the event, then always `await posthog.shutdown()`.
- **Client-side:** `PostHogProvider` is wired in `src/app/providers.tsx`; access it via the `usePostHog()` hook.

## API keys

Never hallucinate or hard-code an API key. Always use the key from the environment (`.env` / `.env.local`); see `.env.example` for the variable names.

## Feature flags

- Use a given flag in **as few callsites as possible** — scattering one flag across the code raises the risk of undefined behavior. If a flag genuinely needs multiple callsites, flag it for the developer to review carefully.
- Store flag names in a TypeScript `enum` (or, in JavaScript, a `const` object simulating one), with a consistent naming convention. Members are `UPPERCASE_WITH_UNDERSCORE`.
- Make any new flag names clear and descriptive.
- Gate flag-dependent code on a check that the flag's value is valid and expected.

## Custom properties

- If a person/event custom property is referenced in **two or more files, or two or more callsites in one file**, store its name in an enum / const object (same convention as feature flags).

## Event & property naming

- Before creating any new event or property name, consult the developer for an existing convention — consistency is essential, and additional context may exist outside this project.
- Be careful changing existing event/property names: it can break reporting and distort historical data.

## Error tracking source maps

Builds with both `POSTHOG_API_KEY` and `POSTHOG_PROJECT_ID` set (build-time only, normally just Vercel production) upload hidden source maps to PostHog and delete them after, so Error Tracking stacks resolve to real frames instead of minified chunks. Without both vars the build is unchanged.

`next.config.ts` first asks PostHog whether the credentials still work (`checkSourceMapUploadAccess` in `src/lib/posthog-source-maps.ts`) and wraps the config only if they do, because the wrapper fails the build when an upload is rejected. A dead key logs `[posthog] Source-map upload skipped: ...`, the release ships with minified stacks, and the deploy still goes out. Setup and credentials are in `updates/2026-07-25-posthog-source-map-upload.md`.
