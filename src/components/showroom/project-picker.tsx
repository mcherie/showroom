"use client";

import { usePathname, useRouter } from "next/navigation";

/** The Project dropdown at the top of every team screen; its last option adds a project. */
export function ProjectPicker({
  projects,
  current,
}: {
  projects: { slug: string; repo: string }[];
  current?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <label className="flex items-center gap-2 text-muted-foreground text-sm">
      Project
      <select
        className="h-9 min-w-56 rounded-md border bg-background px-2 font-medium text-foreground text-sm"
        value={current ?? ""}
        onChange={(e) => {
          const slug = e.target.value;
          if (slug === "__add") return router.push("/projects?new=1");
          const section = pathname.match(/^\/p\/[^/]+\/(\w+)/)?.[1] ?? "gather";
          router.push(`/p/${slug}/${section}`);
        }}
      >
        {!current && <option value="">Choose a project</option>}
        {projects.map((p) => (
          <option key={p.slug} value={p.slug}>
            {p.repo}
          </option>
        ))}
        <option value="__add">Add a project…</option>
      </select>
    </label>
  );
}
