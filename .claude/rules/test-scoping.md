---
paths: ["**/*.test.ts", "**/*.test.tsx", "**/*.spec.ts", "**/*.spec.tsx", "**/__tests__/**"]
---

# Test Scoping Principles

Based on Kent Beck's *Test-Driven Development: By Example*. These complement the testing guidelines in `AGENTS.md` (what to test) with guidance on how to scope each test. Refer to `docs/test-scoping-reference.md` for page-level rationale (e.g., [Ref 1]).

## 1. Write Tests as Usage Stories

Start from the consumer's perspective. A test should read like "when I call X with Y, I get Z" — not "internally, helper A calls helper B which mutates field C." [Ref 1]

- **Invent the ideal interface first**, then write the test against it
- **If a test requires knowledge of private helpers**, it's scoped too deep [Ref 2]
- **Tests scoped to the interface survive refactoring** — internal rewrites don't break them

## 2. One Test, One Question

Each test should prove exactly one incremental behavior. If a test name needs "and" in it, split it. [Ref 3]

- Start with the simplest case that forces the behavior (trivial inputs are fine)
- Park complex scenarios on a to-do list — don't inflate the current test [Ref 4]
- Keep the feedback loop under seconds, not minutes

## 3. Assert Outcomes, Not Steps

Tests should constrain **what** happens, not **how** it happens. [Ref 5]

```typescript
// ❌ Over-specified — breaks if implementation changes
expect(mockValidate).toHaveBeenCalledBefore(mockSave);
expect(mockSave).toHaveBeenCalledWith(transformedData);
expect(mockNotify).toHaveBeenCalledWith(userId, { status: "saved" });

// ✅ Outcome-oriented — survives refactoring
expect(result).toEqual(
  expect.objectContaining({ success: true, data: { id: "123" } })
);
```

- Assert the **returned value** or **externally observable effect**
- For handlers, verify the **first major external call** was reached with correct args
- Don't chain assertions through internal intermediate states [Ref 6]

## 4. Test at the Collaboration Boundary

When multiple units interact, test the **messages between them**, not their internals. [Ref 7]

- **Pure functions** → test input/output directly (no mocking needed)
- **Hooks** → test the returned API contract, not internal state
- **Server actions** → mock infrastructure (Redis, DB, PostHog), test the public function [Ref 8]

```typescript
// Mock infrastructure at the boundary
vi.mock("@/lib/redis");
const mockRedis = { get: vi.fn(), set: vi.fn() };
(getRedisClient as Mock).mockResolvedValue(mockRedis);

// Test the public API
const result = await createItem("content", "session-123");
expect(result.success).toBe(true);
```

## 5. Minimize Setup with Doubles

If a test needs real infrastructure (DB, network, timers), it's likely over-scoped. [Ref 9]

- **Mock at module boundaries** — server actions, DB clients, analytics, external APIs
- **Use factory functions** for fixtures (`createUser()`, `createFormData()`) to keep setup readable
- **Let async chains complete** — don't mock functions to hang forever (`new Promise(() => {})`), mock them to resolve/reject quickly
- **Use wrapper pattern** for per-test mock control: [Ref 10]
  ```typescript
  const mockFn = vi.fn().mockResolvedValue({ success: false });
  vi.mock("./module", () => ({
    fn: (...args: unknown[]) => mockFn(...args),
  }));
  ```

## Right-Sized Test Checklist

Before writing a test, verify:

- [ ] **Outside-in**: Does it read like a consumer's usage story?
- [ ] **Atomic**: Is it the smallest example that forces this specific behavior?
- [ ] **Outcome-oriented**: Does it constrain the result, not the internal steps?
- [ ] **Boundary-focused**: Does it test the collaboration seam, not both sides?
- [ ] **Minimal setup**: Is infrastructure mocked, with local factory-built fixtures?
