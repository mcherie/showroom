import { cn } from "@/lib/style-utils";

describe("cn utility", () => {
  it("merges class names correctly", () => {
    expect(cn("px-4", "py-2")).toBe("px-4 py-2");
  });

  it("handles conflicting Tailwind classes", () => {
    expect(cn("px-4", "px-6")).toBe("px-6");
  });

  it("handles conditional classes", () => {
    expect(cn("base", false && "conditional")).toBe("base");
    expect(cn("base", true && "conditional")).toBe("base conditional");
  });

  it("handles arrays of classes", () => {
    expect(cn(["px-4", "py-2"])).toBe("px-4 py-2");
  });

  it("removes falsy values", () => {
    expect(cn("px-4", null, undefined, false, "py-2")).toBe("px-4 py-2");
  });
});
