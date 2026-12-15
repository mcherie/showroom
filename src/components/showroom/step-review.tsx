"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addComment, decide } from "@/app/actions/review";
import { cn } from "@/lib/style-utils";
import { ShotCaption } from "./shot-source";

export type Shot = {
  id: number;
  src: string;
  label: string;
  phase: "before" | "after";
  origin: string | null;
};
export type PinnedComment = {
  id: number;
  authorName: string;
  body: string;
  evidenceId: number | null;
  pinX: number | null;
  pinY: number | null;
  createdAt: string;
};

type Pin = { evidenceId: number; x: number; y: number };

/**
 * Before and after screenshots a reviewer clicks to pin a comment, plus the "Your review" panel:
 * comments (numbered pins), add a comment, Approve / Needs changes.
 */
export function StepReview({
  changeIds,
  commentChangeId,
  shots,
  comments,
  decision,
  canReview,
}: {
  changeIds: number[];
  commentChangeId: number;
  shots: Shot[];
  comments: PinnedComment[];
  decision: "approved" | "changes-requested" | null;
  canReview: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [pin, setPin] = useState<Pin>();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string>();
  const pinned = comments.filter(
    (c) => c.evidenceId && c.pinX != null && c.pinY != null,
  );
  const pinNo = new Map(pinned.map((c, i) => [c.id, i + 1]));

  function run(
    fn: () => Promise<{ success: boolean; error?: string }>,
    after?: () => void,
  ) {
    setError(undefined);
    start(async () => {
      const res = await fn();
      if (!res.success) return setError(res.error ?? "Something went wrong");
      after?.();
      router.refresh();
    });
  }

  const column = (phase: "before" | "after") => {
    const list = shots.filter((s) => s.phase === phase);
    return (
      <div className="space-y-2">
        <p className="font-semibold text-sm">
          {phase === "before" ? "Before" : "After"}
        </p>
        {list.length === 0 && (
          <p className="rounded-md border border-dashed p-8 text-center text-muted-foreground text-sm">
            No {phase} screenshot
          </p>
        )}
        {list.map((s) => (
          <figure key={s.id}>
            <div className="relative">
              <button
                type="button"
                disabled={!canReview}
                aria-label={`${s.label}: click a spot to comment on it`}
                className="block w-full cursor-crosshair disabled:cursor-default"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setPin({
                    evidenceId: s.id,
                    x: (e.clientX - r.left) / r.width,
                    y: (e.clientY - r.top) / r.height,
                  });
                }}
              >
                {/* biome-ignore lint/performance/noImgElement: stored files served through an access-checked route */}
                <img
                  src={s.src}
                  alt={s.label}
                  className="w-full rounded-md border"
                />
              </button>
              {pinned
                .filter((c) => c.evidenceId === s.id)
                .map((c) => (
                  <span
                    key={c.id}
                    title={`${c.authorName}: ${c.body}`}
                    style={{
                      left: `${(c.pinX ?? 0) * 100}%`,
                      top: `${(c.pinY ?? 0) * 100}%`,
                    }}
                    className="pointer-events-none absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-primary font-bold text-primary-foreground text-xs shadow"
                  >
                    {pinNo.get(c.id)}
                  </span>
                ))}
              {pin?.evidenceId === s.id && (
                <span
                  style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}
                  className="pointer-events-none absolute size-7 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full border-2 border-white bg-amber-500 shadow"
                />
              )}
            </div>
            <ShotCaption origin={s.origin} label={s.label} />
          </figure>
        ))}
      </div>
    );
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      {shots.length > 0 ? (
        <div className="space-y-2">
          {canReview && (
            <p className="text-muted-foreground text-sm">
              Click a spot on a screenshot to comment on it.
            </p>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {column("before")}
            {column("after")}
          </div>
        </div>
      ) : (
        <div />
      )}
      <aside
        className="space-y-4 self-start rounded-lg border bg-card p-4 lg:sticky lg:top-4"
        aria-label="Your review"
      >
        <h2 className="font-semibold">Your review</h2>
        {comments.length > 0 && (
          <ol className="space-y-3 text-sm">
            {comments.map((c) => (
              <li key={c.id} className="flex gap-2">
                {pinNo.has(c.id) ? (
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground text-xs">
                    {pinNo.get(c.id)}
                  </span>
                ) : (
                  <span className="size-6 shrink-0" />
                )}
                <div>
                  <p className="font-medium">{c.authorName}</p>
                  <p className="whitespace-pre-line">{c.body}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
        {canReview && (
          <form
            action={() =>
              run(
                () =>
                  addComment({
                    changeId: commentChangeId,
                    body,
                    evidenceId: pin?.evidenceId ?? null,
                    pinX: pin?.x ?? null,
                    pinY: pin?.y ?? null,
                  }),
                () => {
                  setBody("");
                  setPin(undefined);
                },
              )
            }
            className="space-y-2"
          >
            <label className="block text-sm">
              {pin ? "Comment on the spot you marked" : "Add a comment"}
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={3}
                required
                className="mt-1 w-full rounded-md border bg-background p-2 text-sm"
              />
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={pending || !body.trim()}
                className="h-9 rounded-md border px-3 font-semibold text-sm disabled:opacity-50"
              >
                Comment
              </button>
              {pin && (
                <button
                  type="button"
                  onClick={() => setPin(undefined)}
                  className="text-muted-foreground text-sm underline"
                >
                  Clear spot
                </button>
              )}
            </div>
          </form>
        )}
        {canReview && (
          <div className="flex gap-2 border-t pt-4">
            <button
              type="button"
              disabled={pending}
              aria-pressed={decision === "approved"}
              onClick={() => run(() => decide(changeIds, "approved"))}
              className={cn(
                "h-10 flex-1 rounded-md font-semibold text-sm disabled:opacity-50",
                decision === "approved"
                  ? "bg-emerald-600 text-white"
                  : "border border-emerald-600 text-emerald-700 dark:text-emerald-400",
              )}
            >
              {decision === "approved" ? "Approved" : "Approve"}
            </button>
            <button
              type="button"
              disabled={pending}
              aria-pressed={decision === "changes-requested"}
              onClick={() => run(() => decide(changeIds, "changes-requested"))}
              className={cn(
                "h-10 flex-1 rounded-md font-semibold text-sm disabled:opacity-50",
                decision === "changes-requested"
                  ? "bg-amber-500 text-black"
                  : "border border-amber-500 text-amber-700 dark:text-amber-400",
              )}
            >
              Needs changes
            </button>
          </div>
        )}
        {error && <p className="text-destructive text-sm">{error}</p>}
      </aside>
    </div>
  );
}
