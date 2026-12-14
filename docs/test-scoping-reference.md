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