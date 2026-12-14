import Link from "next/link";
import type { Comment, Release, Signoff } from "@/db/schema";
import { cn } from "@/lib/style-utils";
import {
  KIND_LABEL,
  type Step,
  type StepStatus,
  stepStatus,
} from "@/lib/walkthrough";

const LABEL: Record<StepStatus, string> = {
  approved: "Approved",
  "changes-requested": "Needs changes",
  waiting: "Waiting",
};
const STYLE: Record<StepStatus, string> = {
  approved: "bg-emerald-100 text-emerald-800",
  "changes-requested": "bg-amber-100 text-amber-900",
  waiting: "bg-muted text-muted-foreground",
};

/** Every step of a release with its sign-off and comments. Shared by the client and team views. */
export function ReleaseStatus({
  release,
  steps,
  signoffs,
  comments,
}: {
  release: Release;
  steps: Step[];
  signoffs: Signoff[];
  comments: Comment[];
}) {
  const latest = new Map(signoffs.map((s) => [s.changeId, s.decision]));
  const statuses = steps.map((s) => stepStatus(s, latest));
  const count = (k: StepStatus) => statuses.filter((s) => s === k).length;
  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-4" aria-label="Summary">
        {(
          [
            [
              "Reviewed",
              `${steps.length - count("waiting")} of ${steps.length}`,
            ],
            ["Approved", count("approved")],
            ["Needs changes", count("changes-requested")],
            ["Comments", comments.length],
          ] as const
        ).map(([t, n]) => (
          <div key={t} className="rounded-lg border bg-card p-4">
            <p className="text-muted-foreground text-sm">{t}</p>
            <p className="font-bold text-2xl tabular-nums">{n}</p>
          </div>
        ))}
      </section>
      <ol className="divide-y rounded-lg border bg-card">
        {steps.map((step, i) => {
          const ids =
            step.type === "change"
              ? [step.change.id, ...step.alsoIn.map((m) => m.id)]
              : step.changes.map((c) => c.id);
          const who = signoffs.filter((s) => ids.includes(s.changeId));
          const names = [...new Map(who.map((s) => [s.author, s])).values()];
          const cs = comments.filter((c) => ids.includes(c.changeId));
          const status = statuses[i] ?? "waiting";
          return (
            <li
              key={step.type === "change" ? step.change.id : "behind"}
              className="space-y-2 p-4"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="w-8 text-muted-foreground text-sm tabular-nums">
                  {i + 1}
                </span>
                <Link
                  href={`/r/${release.id}?step=${i + 1}`}
                  className="min-w-0 flex-1 font-medium hover:text-primary"
                >
                  {step.type === "change"
                    ? step.change.title
                    : `${step.changes.length} changes behind the scenes`}
                </Link>
                <span className="text-muted-foreground text-xs">
                  {step.type === "change"
                    ? KIND_LABEL[step.change.kind ?? "maintenance"]
                    : "Behind the scenes"}
                </span>
                <span
                  className={cn(
                    "rounded px-2 py-0.5 font-medium text-xs",
                    STYLE[status],
                  )}
                >
                  {LABEL[status]}
                </span>
              </div>
              {(names.length > 0 || cs.length > 0) && (
                <div className="ml-11 space-y-1 text-sm">
                  {names.map((s) => (
                    <p key={s.author} className="text-muted-foreground">
                      {s.decision === "approved" ? "Approved" : "Needs changes"}{" "}
                      by {s.authorName ?? s.author},{" "}
                      {s.createdAt.toLocaleString("en-CA")}
                    </p>
                  ))}
                  {cs.map((c) => (
                    <p key={c.id}>
                      <span className="font-medium">
                        {c.authorName ?? c.author}
                      </span>
                      {c.evidenceId ? (
                        <span className="text-muted-foreground">
                          {" "}
                          (pinned to a screenshot)
                        </span>
                      ) : null}
                      : {c.body}
                    </p>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
