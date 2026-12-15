import type { Evidence } from "@/db/schema";
import { ShotCaption } from "./shot-source";

export function fileUrl(storageKey: string) {
  return `/api/files/${storageKey.split("/").map(encodeURIComponent).join("/")}`;
}

/** The stored screenshots, the ones the PR's author chose first. */
export function shotsOf(ev: Evidence[]) {
  const shots = ev.filter((e) => e.type === "screenshot" && e.storageKey);
  return [
    ...shots.filter((e) => e.origin === "pr-body"),
    ...shots.filter((e) => e.origin !== "pr-body"),
  ];
}

/** Screenshots split into before and after. Unphased ones count as after. */
export function splitShots(ev: Evidence[]) {
  const shots = shotsOf(ev);
  return {
    before: shots.filter((e) => e.phase === "before"),
    after: shots.filter((e) => e.phase !== "before"),
  };
}

/** Everything but screenshots: plain-words summaries, routes, tests, data shape, try-it, and why something is missing. */
export function EvidenceText({ ev }: { ev: Evidence[] }) {
  const rest = ev.filter((e) => e.type !== "screenshot");
  if (!rest.length) return null;
  return (
    <dl className="space-y-3 text-sm">
      {rest.map((e) => (
        <div
          key={e.id}
          className={
            e.type === "missing"
              ? "rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900"
              : ""
          }
        >
          <dt className="font-medium">
            {e.type === "missing" ? `Missing: ${e.label}` : e.label}
          </dt>
          <dd className="whitespace-pre-line text-muted-foreground">
            {e.type === "try-it" && e.url ? (
              <a
                href={e.url}
                target="_blank"
                rel="noreferrer"
                className="text-primary underline"
              >
                {e.text || e.url}
              </a>
            ) : (
              e.text
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Before and after screenshots, plain (the walkthrough uses the pinnable version). */
export function ShotsView({ ev }: { ev: Evidence[] }) {
  const { before, after } = splitShots(ev);
  if (!before.length && !after.length) return null;
  const col = (title: string, list: Evidence[]) => (
    <div className="space-y-2">
      <p className="font-medium text-sm">{title}</p>
      {list.length ? (
        list.map((e) => (
          <figure key={e.id}>
            {/* biome-ignore lint/performance/noImgElement: stored files served through an access-checked route */}
            <img
              src={fileUrl(e.storageKey ?? "")}
              alt={e.label}
              className="w-full rounded-md border"
              loading="lazy"
            />
            <ShotCaption origin={e.origin} label={e.label} />
          </figure>
        ))
      ) : (
        <p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
          No {title.toLowerCase()} screenshot
        </p>
      )}
    </div>
  );
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {col("Before", before)}
      {col("After", after)}
    </div>
  );
}
