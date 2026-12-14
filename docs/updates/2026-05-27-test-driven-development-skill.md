# Update: Test-Driven Development Skill

**Date:** May 27, 2026
**Affects:** `.claude/skills/test-driven-development/SKILL.md` (new); optionally `.claude/rules/test-scoping.md` and `docs/test-scoping-reference.md` (new, only if your project does not already have them)
**Skip if:** Your team does not want a TDD discipline available, or you already enforce test-first work by other means.

## Summary

This adds an opt-in `test-driven-development` skill at `.claude/skills/test-driven-development/SKILL.md`. It encodes a strict Red-Green-Refactor discipline (write a failing test, watch it fail, write the minimal code to pass, refactor) as a single self-describing skill.

It is a recommended workflow, not a CI-enforced gate. The skill activates when you invoke `/test-driven-development` or when its description matches an implementation request (for example "implement", "let's code", "write this feature"). Teams that want the discipline get strict, opinionated guidance; teams that do not can leave the skill uninvoked and nothing changes.

The skill's internal language is deliberately absolute (an "Iron Law", a rationalizations table, a red-flag list) so that once it is active it holds the line against the usual "I'll test after" drift. Adoption itself stays your choice.

## What the skill enforces (once active)

- The Iron Law: no production code without a failing test first.
- A Red-Green-Refactor cycle with mandatory "watch it fail" and "watch it pass" verification steps.
- Tests that assert behavior, not mock interactions; real code over mocks except at true boundaries.
- A catalog of common rationalizations and red flags, each mapped back to "delete the code, start over with TDD".

It pairs with the test-scoping rules (see "Bundled Dependency" below): scoping rules say how to size a test, this skill says when and in what order to write it. Those rules are included in full here so this doc stands alone even if your project never adopted them.

## The Skill File

Create `.claude/skills/test-driven-development/SKILL.md` with exactly this content (verbatim snapshot as of this update):

````markdown
---
name: test-driven-development
description: Use when implementing features/bugfixes to enforce strict TDD discipline - enforces RED (write failing test), GREEN (minimal code), REFACTOR cycle with no exceptions. Prevents "test after" trap, catches rationalizations. Activates when user says "implement", "let's code", "write this feature", mentions "TDD", or during spec-driven execution.
allowed-tools: Read, Write, Edit, Glob, Grep, Bash
---

# Test-Driven Development (TDD)

## Overview

Write the test first. Watch it fail. Write minimal code to pass.

**Core principle:** If you didn't watch the test fail, you don't know if it tests the right thing.

**Violating the letter of the rules is violating the spirit of the rules.**

## When to Use

**Always:**
- New features
- Bug fixes
- Refactoring
- Behavior changes

**Exceptions (ask your human partner):**
- Throwaway prototypes
- Generated code
- Configuration files

Thinking "skip TDD just this once"? Stop. That's rationalization.

## The Iron Law

```
NO PRODUCTION CODE WITHOUT A FAILING TEST FIRST
```

Write code before the test? Delete it. Start over.

**No exceptions:**
- Don't keep it as "reference"
- Don't "adapt" it while writing tests
- Don't look at it
- Delete means delete

Implement fresh from tests. Period.

## Red-Green-Refactor

```dot
digraph tdd_cycle {
    rankdir=LR;
    red [label="RED\nWrite failing test", shape=box, style=filled, fillcolor="#ffcccc"];
    verify_red [label="Verify fails\ncorrectly", shape=diamond];
    green [label="GREEN\nMinimal code", shape=box, style=filled, fillcolor="#ccffcc"];
    verify_green [label="Verify passes\nAll green", shape=diamond];
    refactor [label="REFACTOR\nClean up", shape=box, style=filled, fillcolor="#ccccff"];
    next [label="Next", shape=ellipse];

    red -> verify_red;
    verify_red -> green [label="yes"];
    verify_red -> red [label="wrong\nfailure"];
    green -> verify_green;
    verify_green -> refactor [label="yes"];
    verify_green -> green [label="no"];
    refactor -> verify_green [label="stay\ngreen"];
    verify_green -> next;
    next -> red;
}
```

### RED — Write Failing Test

Write one minimal test showing what should happen.

> ✅ **Good**
> ```typescript
> test('retries failed operations 3 times', async () => {
>   let attempts = 0;
>   const operation = () => {
>     attempts++;
>     if (attempts < 3) throw new Error('fail');
>     return 'success';
>   };
>
>   const result = await retryOperation(operation);
>
>   expect(result).toBe('success');
>   expect(attempts).toBe(3);
> });
> ```
> Clear name, tests real behavior, one thing.

> ❌ **Bad**
> ```typescript
> test('retry works', async () => {
>   const mock = jest.fn()
>     .mockRejectedValueOnce(new Error())
>     .mockRejectedValueOnce(new Error())
>     .mockResolvedValueOnce('success');
>   await retryOperation(mock);
>   expect(mock).toHaveBeenCalledTimes(3);
> });
> ```
> Vague name, tests mock not code.

**Requirements:**
- One behavior
- Clear name
- Real code (no mocks unless unavoidable)

### Verify RED — Watch It Fail

**MANDATORY. Never skip.**

```bash
npm test path/to/test.test.ts
```

Confirm:
- Test fails (not errors)
- Failure message is expected
- Fails because feature missing (not typos)

**Test passes?** You're testing existing behavior. Fix test.

**Test errors?** Fix error, re-run until it fails correctly.

### GREEN — Minimal Code

Write simplest code to pass the test.

> ✅ **Good** — Just enough to pass
> ```typescript
> async function retryOperation<T>(fn: () => Promise<T>): Promise<T> {
>   for (let i = 0; i < 3; i++) {
>     try {
>       return await fn();
>     } catch (e) {
>       if (i === 2) throw e;
>     }
>   }
>   throw new Error('unreachable');
> }
> ```

> ❌ **Bad** — Over-engineered
> ```typescript
> async function retryOperation<T>(
>   fn: () => Promise<T>,
>   options?: {
>     maxRetries?: number;
>     backoff?: 'linear' | 'exponential';
>     onRetry?: (attempt: number) => void;
>   }
> ): Promise<T> {
>   // YAGNI
> }
> ```

Don't add features, refactor other code, or "improve" beyond the test.

### Verify GREEN — Watch It Pass

**MANDATORY.**

```bash
npm test path/to/test.test.ts
```

Confirm:
- Test passes
- Other tests still pass
- Output pristine (no errors, warnings)

**Test fails?** Fix code, not test.

**Other tests fail?** Fix now.

### REFACTOR — Clean Up

After green only:
- Remove duplication
- Improve names
- Extract helpers

Keep tests green. Don't add behavior.

### Repeat

Next failing test for next feature.

## Good Tests

| Quality | Good | Bad |
|---------|------|-----|
| **Minimal** | One thing. "and" in name? Split it. | `test('validates email and domain and whitespace')` |
| **Clear** | Name describes behavior | `test('test1')` |
| **Shows intent** | Demonstrates desired API | Obscures what code should do |

## Why Order Matters

**"I'll write tests after to verify it works"**

Tests written after code pass immediately. Passing immediately proves nothing:
- Might test wrong thing
- Might test implementation, not behavior
- Might miss edge cases you forgot
- You never saw it catch the bug

Test-first forces you to see the test fail, proving it actually tests something.

**"I already manually tested all the edge cases"**

Manual testing is ad-hoc. You think you tested everything but:
- No record of what you tested
- Can't re-run when code changes
- Easy to forget cases under pressure
- "It worked when I tried it" ≠ comprehensive

Automated tests are systematic. They run the same way every time.

**"Deleting X hours of work is wasteful"**

Sunk cost fallacy. The time is already gone. Your choice now:
- Delete and rewrite with TDD (X more hours, high confidence)
- Keep it and add tests after (30 min, low confidence, likely bugs)

The "waste" is keeping code you can't trust. Working code without real tests is technical debt.

**"TDD is dogmatic, being pragmatic means adapting"**

TDD IS pragmatic:
- Finds bugs before commit (faster than debugging after)
- Prevents regressions (tests catch breaks immediately)
- Documents behavior (tests show how to use code)
- Enables refactoring (change freely, tests catch breaks)

"Pragmatic" shortcuts = debugging in production = slower.

**"Tests after achieve the same goals — it's spirit not ritual"**

No. Tests-after answer "What does this do?" Tests-first answer "What should this do?"

Tests-after are biased by your implementation. You test what you built, not what's required. You verify remembered edge cases, not discovered ones.

Tests-first force edge case discovery before implementing. Tests-after verify you remembered everything (you didn't).

30 minutes of tests after ≠ TDD. You get coverage, lose proof tests work.

## Common Rationalizations

| Excuse | Reality |
|--------|---------|
| "Too simple to test" | Simple code breaks. Test takes 30 seconds. |
| "I'll test after" | Tests passing immediately prove nothing. |
| "Tests after achieve same goals" | Tests-after = "what does this do?" Tests-first = "what should this do?" |
| "Already manually tested" | Ad-hoc ≠ systematic. No record, can't re-run. |
| "Deleting X hours is wasteful" | Sunk cost fallacy. Keeping unverified code is technical debt. |
| "Keep as reference, write tests first" | You'll adapt it. That's testing after. Delete means delete. |
| "Need to explore first" | Fine. Throw away exploration, start with TDD. |
| "Test hard = design unclear" | Listen to test. Hard to test = hard to use. |
| "TDD will slow me down" | TDD faster than debugging. Pragmatic = test-first. |
| "Manual test faster" | Manual doesn't prove edge cases. You'll re-test every change. |
| "Existing code has no tests" | You're improving it. Add tests for existing code. |

## Red Flags — STOP and Start Over

- Code before test
- Test after implementation
- Test passes immediately
- Can't explain why test failed
- Tests added "later"
- Rationalizing "just this once"
- "I already manually tested it"
- "Tests after achieve the same purpose"
- "It's about spirit not ritual"
- "Keep as reference" or "adapt existing code"
- "Already spent X hours, deleting is wasteful"
- "TDD is dogmatic, I'm being pragmatic"
- "This is different because..."

**All of these mean: Delete code. Start over with TDD.**

## Example: Bug Fix

**Bug:** Empty email accepted

**RED**
```typescript
test('rejects empty email', async () => {
  const result = await submitForm({ email: '' });
  expect(result.error).toBe('Email required');
});
```

**Verify RED**
```bash
$ npm test
FAIL: expected 'Email required', got undefined
```

**GREEN**
```typescript
function submitForm(data: FormData) {
  if (!data.email?.trim()) {
    return { error: 'Email required' };
  }
  // ...
}
```

**Verify GREEN**
```bash
$ npm test
PASS
```

**REFACTOR**

Extract validation for multiple fields if needed.

## Testing Anti-Patterns

When adding mocks or test utilities, watch out for these common pitfalls:

### Testing Mock Behavior Instead of Real Behavior

If your test only verifies that a mock was called correctly, you're testing the mock — not your code. Prefer real implementations and only mock at true system boundaries (network, disk, time).

### Adding Test-Only Methods to Production Classes

If you expose a method solely for testing (e.g., `_getInternalState()`), your design is leaking. Refactor so the behavior is observable through the public API.

### Mocking Without Understanding Dependencies

Before mocking a dependency, understand what it does and why your code needs it. Blindly mocking everything creates tests that pass with broken code.

### Over-Mocking

If your test setup is mostly mocks, your code is too coupled. Use dependency injection and simplify interfaces so tests can use real collaborators.

### Shared Mutable Test State

Tests sharing state (global variables, singletons, shared fixtures) cause flaky, order-dependent failures. Each test should set up its own state from scratch.

## Verification Checklist

Before marking work complete:

- [ ] Every new function/method has a test
- [ ] Watched each test fail before implementing
- [ ] Each test failed for expected reason (feature missing, not typo)
- [ ] Wrote minimal code to pass each test
- [ ] All tests pass
- [ ] Output pristine (no errors, warnings)
- [ ] Tests use real code (mocks only if unavoidable)
- [ ] Edge cases and errors covered

Can't check all boxes? You skipped TDD. Start over.

## When Stuck

| Problem | Solution |
|---------|----------|
| Don't know how to test | Write wished-for API. Write assertion first. Ask your human partner. |
| Test too complicated | Design too complicated. Simplify interface. |
| Must mock everything | Code too coupled. Use dependency injection. |
| Test setup huge | Extract helpers. Still complex? Simplify design. |

## Debugging Integration

Bug found? Write failing test reproducing it. Follow TDD cycle. Test proves fix and prevents regression.

Never fix bugs without a test.

## Final Rule

```
Production code → test exists and failed first
Otherwise → not TDD
```

No exceptions without your human partner's permission.
````

## Adopting Into an Existing Project

The skill itself is a single file with no package dependencies.

1. Create the directory:
   ```bash
   mkdir -p .claude/skills/test-driven-development
   ```
2. Create `.claude/skills/test-driven-development/SKILL.md` with the exact content in "The Skill File" above.
3. The skill loads live, with no restart needed. Confirm it registered (see Verification).
4. (Optional, recommended) If your project does not already have `.claude/rules/test-scoping.md`, add the test-scoping rules and reference catalog from "Bundled Dependency: Test Scoping Rules" below. Check with `ls .claude/rules/test-scoping.md` first; skip this step if the file exists.

## Usage

Invoke it explicitly with `/test-driven-development`, or let it auto-activate when you ask Claude to implement a feature or fix a bug. Once active, follow the Red-Green-Refactor loop it lays out: write one failing test, run it and confirm it fails for the right reason, write the minimal code to pass, then refactor while staying green.

The skill grants itself `Read, Write, Edit, Glob, Grep, Bash` so it can write tests and run them without extra permission prompts while active.

## Verification

After creating the file, confirm Claude Code picked up the skill:

```bash
ls .claude/skills/test-driven-development/SKILL.md
```

In a Claude Code session, type `/` and confirm `test-driven-development` appears in the skill list, or ask Claude to "implement" something small and confirm it offers the TDD flow. The frontmatter `name` and `description` are what make it discoverable, so keep them intact.

## Bundled Dependency: Test Scoping Rules

The TDD skill governs the *cadence* of writing tests (fail first, minimal pass, refactor). It pairs with Beck-style test-scoping rules that govern how to *size* a single test (outside-in, atomic, outcomes over steps). These rules were originally introduced in `2026-03-09-test-scoping-and-tdd-references.md`; they are reproduced in full below so this update is self-contained.

**Add these two files only if your project does not already have them** (run `ls .claude/rules/test-scoping.md` to check). If they already exist, leave them as-is. The skill works on its own without them, but the pairing is the intended full workflow.

### `.claude/rules/test-scoping.md`

Claude Code auto-applies this rule to any test file via the `paths` frontmatter. Create it verbatim:

````markdown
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
````

### `docs/test-scoping-reference.md`

The rationale catalog the `[Ref N]` markers above point to. Create it verbatim:

````markdown
# Test Scoping Reference Catalog (Beck Model)

This document provides the rationale for how to properly scope tests, avoiding tests that dig "too deeply" into implementation details. Page numbers refer to Kent Beck's *Test-Driven Development: By Example*.

### 1. Outside-In Storytelling
* [cite_start]**Rationale**: Imagine the best possible API and work backward (Page 18)[cite: 285, 286].
* **Why**: This naturally avoids testing private internals and ensures tests remain stable while you refactor aggressively.

### 2. Avoiding Internals
* [cite_start]**Rationale**: Tests should be ignorant of the rest of the world and internal wiring (Page 65)[cite: 1460, 1461].
* **Why**: Testing private methods binds the test to a specific implementation, breaking the bargain of TDD where design remains free to change under the tests.

### 3. Shrinking the Question
* **Rationale**: Start small or not at all. [cite_start]The tougher the programming problem, the less ground each test should cover (Page 8, 18)[cite: 140, 284].
* **Why**: Trying to prove too much at once leads to massive setup blocks and tests that fail for multiple, overlapping reasons.

### 4. The To-Do List
* [cite_start]**Rationale**: Keep a running list of complex scenarios, edge cases, and refactorings (Page 18)[cite: 276, 277, 278, 279].
* **Why**: It allows you to keep the current test's scope microscopic while guaranteeing you won't forget the broader requirements.

### 5. Outcomes over Steps
* **Rationale**: Write asserts that check the final result rather than how it was computed. [cite_start]Get the test to work quickly, "committing whatever sins necessary in the process" (Page 7)[cite: 103, 104].
* **Why**: By not constraining *how* a result is achieved, you can commit "sins" to get green fast, and refactor code between objects later without rewriting tests.

### 6. Avoiding Over-Specification
* [cite_start]**Rationale**: Wishing for "white box" testing to check internal variables is a design problem, not a testing problem (Page 172)[cite: 2684, 2685].
* **Why**: Asserting exact data structures or intermediate states when only the final value matters creates brittle tests.

### 7. Collaboration Boundaries
* [cite_start]**Rationale**: Test that one object communicates correctly with another (Page 155)[cite: 2564, 2565].
* **Why**: If behavior is expressed as messages between roles, testing the message boundary prevents you from having to peek inside the collaborator.

### 8. Self Shunt
* [cite_start]**Rationale**: Have the object under test communicate with the test case instead of the object it expects (Page 155, 156)[cite: 2564, 2565, 2571, 2572].
* **Why**: It verifies collaboration without binding to implementation. The test reads clearly as a sequence of expected messages (e.g., count goes 0 to 1).

### 9. Doubles and Infrastructure
* [cite_start]**Rationale**: Create a fake version of an expensive resource that answers constants (Page 153)[cite: 2550, 2551].
* [cite_start]**Why**: Real infrastructure (like databases) makes tests slow, flaky, and coupled to the environment (Page 153)[cite: 2552, 2553, 2554].

### 10. Driving Decoupling
* [cite_start]**Rationale**: The need to use an Imposter/Mock forces you to design clean interfaces (Page 154)[cite: 2560, 2561].
* **Why**: If a mock is too hard to set up, it proves the original object is too tightly coupled to its dependencies.
````

> Note: the `[cite_start]` and `[cite: …]` markers are source citations into Kent Beck's *Test-Driven Development: By Example*, tying each rationale back to the book passage (and page) it came from. They are inert in Markdown and intentionally preserved as provenance, so reproduce them as-is.

## CLAUDE.md Update

**For the skill itself: no changes required.** It is self-describing and auto-activates through its `description`, so it needs no CLAUDE.md pointer to function. If you want it discoverable from CLAUDE.md, add a one-line note under the "Test Scoping" section pointing at `/test-driven-development`. Optional.

**If you also adopted the bundled test-scoping rules** and your project does not yet have a "Test Scoping" section in CLAUDE.md, add this under "File Organization" so the rules are documented alongside the rest of your conventions:

```markdown
### Test Scoping

Tests follow Beck-style scoping from *Test-Driven Development: By Example*. The guiding principle is to test **behavior and collaborations, not internal mechanics**. Detailed rules are in `.claude/rules/test-scoping.md` with rationale in `docs/test-scoping-reference.md`.

Key constraints:
- **Outside-in**: Test the public API as a consumer would. Never import or recreate unexported internals.
- **Atomic**: One test answers one question. If setup is large, the scope is wrong.
- **Outcomes over steps**: Assert returned values and observable effects, not internal call sequences or payload shapes.
- **Doubles for infrastructure**: Mock Redis, PostHog, and other I/O at the boundary. If a mock is hard to set up, the code is too coupled.
```
