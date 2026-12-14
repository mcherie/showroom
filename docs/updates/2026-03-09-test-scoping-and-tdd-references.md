# Update: Beck-style Test Scoping Rules & TDD References

**Date:** March 9, 2026 (CLAUDE.md section marked optional September 15, 2026)
**Affects:** `.claude/rules/test-scoping.md` (new), `docs/test-scoping-reference.md` (new), CLAUDE.md (optional)

## Summary

Added Beck-style test scoping rules (*Test-Driven Development: By Example*) as a project convention. Tests focus on public behavior and collaboration boundaries rather than internal mechanics.

This update adds two files and, optionally, a CLAUDE.md documentation section. The test scoping rules are enforced by Claude Code's rules system — any time Claude works with test files, these principles apply automatically, whether or not CLAUDE.md points to them.

## 1. Create `.claude/rules/test-scoping.md`

This file is picked up automatically by Claude Code for any test file (via the `paths` frontmatter). The key must be `paths` — `globs` is the Cursor convention, and Claude Code treats a rule without a recognized `paths` key as always-on, loading it into every turn.

```markdown
---
paths: ["**/*.test.ts", "**/*.test.tsx", "**/*.spec.ts", "**/*.spec.tsx", "**/__tests__/**"]
---

# Test Scoping Principles

Based on Kent Beck's *Test-Driven Development: By Example*. These complement the testing guidelines in `CLAUDE.md` (what to test) with guidance on how to scope each test. Refer to `docs/test-scoping-reference.md` for page-level rationale (e.g., [Ref 1]).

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

\`\`\`typescript
// ❌ Over-specified — breaks if implementation changes
expect(mockValidate).toHaveBeenCalledBefore(mockSave);
expect(mockSave).toHaveBeenCalledWith(transformedData);
expect(mockNotify).toHaveBeenCalledWith(userId, { status: "saved" });

// ✅ Outcome-oriented — survives refactoring
expect(result).toEqual(
  expect.objectContaining({ success: true, data: { id: "123" } })
);
\`\`\`

- Assert the **returned value** or **externally observable effect**
- For handlers, verify the **first major external call** was reached with correct args
- Don't chain assertions through internal intermediate states [Ref 6]

## 4. Test at the Collaboration Boundary

When multiple units interact, test the **messages between them**, not their internals. [Ref 7]

- **Pure functions** → test input/output directly (no mocking needed)
- **Hooks** → test the returned API contract, not internal state
- **Server actions** → mock infrastructure (Redis, DB, PostHog), test the public function [Ref 8]

\`\`\`typescript
// Mock infrastructure at the boundary
vi.mock("@/lib/redis");
const mockRedis = { get: vi.fn(), set: vi.fn() };
(getRedisClient as Mock).mockResolvedValue(mockRedis);

// Test the public API
const result = await createItem("content", "session-123");
expect(result.success).toBe(true);
\`\`\`

## 5. Minimize Setup with Doubles

If a test needs real infrastructure (DB, network, timers), it's likely over-scoped. [Ref 9]

- **Mock at module boundaries** — server actions, DB clients, analytics, external APIs
- **Use factory functions** for fixtures (\`createUser()\`, \`createFormData()\`) to keep setup readable
- **Let async chains complete** — don't mock functions to hang forever (\`new Promise(() => {})\`), mock them to resolve/reject quickly
- **Use wrapper pattern** for per-test mock control: [Ref 10]
  \`\`\`typescript
  const mockFn = vi.fn().mockResolvedValue({ success: false });
  vi.mock("./module", () => ({
    fn: (...args: unknown[]) => mockFn(...args),
  }));
  \`\`\`

## Right-Sized Test Checklist

Before writing a test, verify:

- [ ] **Outside-in**: Does it read like a consumer's usage story?
- [ ] **Atomic**: Is it the smallest example that forces this specific behavior?
- [ ] **Outcome-oriented**: Does it constrain the result, not the internal steps?
- [ ] **Boundary-focused**: Does it test the collaboration seam, not both sides?
- [ ] **Minimal setup**: Is infrastructure mocked, with local factory-built fixtures?
```

## 2. Create `docs/test-scoping-reference.md`

Rationale catalog with page references to the Beck book. Referenced by `[Ref N]` markers in the rules file above.

```markdown
# Test Scoping Reference Catalog (Beck Model)

This document provides the rationale for how to properly scope tests, avoiding tests that dig "too deeply" into implementation details. Page numbers refer to Kent Beck's *Test-Driven Development: By Example*.

### 1. Outside-In Storytelling
* **Rationale**: Imagine the best possible API and work backward (Page 18).
* **Why**: This naturally avoids testing private internals and ensures tests remain stable while you refactor aggressively.

### 2. Avoiding Internals
* **Rationale**: Tests should be ignorant of the rest of the world and internal wiring (Page 65).
* **Why**: Testing private methods binds the test to a specific implementation, breaking the bargain of TDD where design remains free to change under the tests.

### 3. Shrinking the Question
* **Rationale**: Start small or not at all. The tougher the programming problem, the less ground each test should cover (Page 8, 18).
* **Why**: Trying to prove too much at once leads to massive setup blocks and tests that fail for multiple, overlapping reasons.

### 4. The To-Do List
* **Rationale**: Keep a running list of complex scenarios, edge cases, and refactorings (Page 18).
* **Why**: It allows you to keep the current test's scope microscopic while guaranteeing you won't forget the broader requirements.

### 5. Outcomes over Steps
* **Rationale**: Write asserts that check the final result rather than how it was computed. Get the test to work quickly, "committing whatever sins necessary in the process" (Page 7).
* **Why**: By not constraining *how* a result is achieved, you can commit "sins" to get green fast, and refactor code between objects later without rewriting tests.

### 6. Avoiding Over-Specification
* **Rationale**: Wishing for "white box" testing to check internal variables is a design problem, not a testing problem (Page 172).
* **Why**: Asserting exact data structures or intermediate states when only the final value matters creates brittle tests.

### 7. Collaboration Boundaries
* **Rationale**: Test that one object communicates correctly with another (Page 155).
* **Why**: If behavior is expressed as messages between roles, testing the message boundary prevents you from having to peek inside the collaborator.

### 8. Self Shunt
* **Rationale**: Have the object under test communicate with the test case instead of the object it expects (Page 155, 156).
* **Why**: It verifies collaboration without binding to implementation. The test reads clearly as a sequence of expected messages (e.g., count goes 0 to 1).

### 9. Doubles and Infrastructure
* **Rationale**: Create a fake version of an expensive resource that answers constants (Page 153).
* **Why**: Real infrastructure (like databases) makes tests slow, flaky, and coupled to the environment (Page 153).

### 10. Driving Decoupling
* **Rationale**: The need to use an Imposter/Mock forces you to design clean interfaces (Page 154).
* **Why**: If a mock is too hard to set up, it proves the original object is too tightly coupled to its dependencies.
```

## 3. Update CLAUDE.md (optional)

The rules file loads through its `paths` frontmatter, so Claude picks up these principles for any test file whether or not CLAUDE.md mentions them. Adding a pointer is up to the project; a fork that keeps a lean CLAUDE.md can skip this step.

If you do want a pointer, add a "Test Scoping" section under "File Organization" in CLAUDE.md:

```markdown
### Test Scoping

Tests follow Beck-style scoping from *Test-Driven Development: By Example*. The guiding principle is to test **behavior and collaborations, not internal mechanics**. Detailed rules are in `.claude/rules/test-scoping.md` with rationale in `docs/test-scoping-reference.md`.

Key constraints:
- **Outside-in**: Test the public API as a consumer would. Never import or recreate unexported internals.
- **Atomic**: One test answers one question. If setup is large, the scope is wrong.
- **Outcomes over steps**: Assert returned values and observable effects, not internal call sequences or payload shapes.
- **Doubles for infrastructure**: Mock Redis, PostHog, and other I/O at the boundary. If a mock is hard to set up, the code is too coupled.
```
