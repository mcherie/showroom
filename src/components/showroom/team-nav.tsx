import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import type { Viewer } from "@/lib/auth";
import { cn } from "@/lib/style-utils";
import { ProjectPicker } from "./project-picker";

const SECTIONS = [
  { key: "gather", label: "Gather" },
  { key: "correct", label: "Correct" },
  { key: "status", label: "Release status" },
] as const;

export function TeamNav({
  viewer,
  projects,
  current,
  active,
  action,
}: {
  viewer: Viewer;
  projects: { slug: string; repo: string }[];
  current?: string;
  active: "projects" | (typeof SECTIONS)[number]["key"];
  action?: React.ReactNode;
}) {
  const link = (href: string, label: string, on: boolean) => (
    <Link
      key={href}
      href={href}
      aria-current={on ? "page" : undefined}
      className={cn(
        "rounded-md px-3 py-1.5 text-sm",
        on
          ? "bg-primary/10 font-semibold text-primary"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-2">
        <Link href="/projects" className="font-bold text-lg">
          Showroom
        </Link>
        <ProjectPicker projects={projects} current={current} />
        <nav
          className="flex flex-wrap items-center gap-1"
          aria-label="Team screens"
        >
          {link("/projects", "Projects", active === "projects")}
          {current &&
            SECTIONS.map((s) =>
              link(`/p/${current}/${s.key}`, s.label, active === s.key),
            )}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {action}
          <span className="text-muted-foreground text-sm">{viewer.name}</span>
          <form action={signOut}>
            <button
              type="submit"
              className="text-muted-foreground text-sm underline hover:text-foreground"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
