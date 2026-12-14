import { describe, expect, it } from "vitest";
import type { Change } from "@/db/schema";
import { stepStatus, walkthroughSteps } from "./walkthrough";

let id = 0;
const c = (kind: Change["kind"], extra: Partial<Change> = {}) => ({ id: ++id, kind, position: id, hidden: false, mergedIntoId: null, ...extra }) as Change;

describe("walkthroughSteps", () => {
  it("gives each screen, backend and database change a step, sorted by kind, then one behind-the-scenes step", () => {
    const back = c("backend");
    const screen = c("screen");
    const deps = c("dependencies");
    const maint = c("maintenance");
    const steps = walkthroughSteps([back, deps, screen, maint]);
    expect(steps.map((s) => (s.type === "change" ? s.change.id : "behind"))).toEqual([screen.id, back.id, "behind"]);
    expect(steps[2]?.type === "behind" && steps[2].changes.map((x) => x.id)).toEqual([deps.id, maint.id]);
  });

  it("leaves out hidden changes and folds merged ones into their target", () => {
    const a = c("screen");
    const b = c("screen", { mergedIntoId: a.id });
    const h = c("backend", { hidden: true });
    const steps = walkthroughSteps([a, b, h]);
    expect(steps).toHaveLength(1);
    expect(steps[0]?.type === "change" && steps[0].alsoIn.map((x) => x.id)).toEqual([b.id]);
  });

  it("reads a step's status from sign-offs", () => {
    const deps = c("dependencies");
    const maint = c("maintenance");
    const [behind] = walkthroughSteps([deps, maint]);
    expect(stepStatus(behind!, new Map())).toBe("waiting");
    expect(stepStatus(behind!, new Map([[deps.id, "approved"]]))).toBe("waiting");
    expect(stepStatus(behind!, new Map([[deps.id, "approved"], [maint.id, "approved"]]))).toBe("approved");
    expect(stepStatus(behind!, new Map([[deps.id, "approved"], [maint.id, "changes-requested"]]))).toBe("changes-requested");
  });
});
