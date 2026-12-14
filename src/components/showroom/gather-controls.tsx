"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runGathering, setReleaseRule } from "@/app/actions/gather";
import type { ReleaseRule } from "@/db/schema";

const field = "mt-1 h-10 rounded-md border bg-background px-3 text-sm";

/** The rule form and Run gathering button. Saves the rule if it changed, then gathers. */
export function GatherControls({
  slug,
  rule,
}: {
  slug: string;
  rule: ReleaseRule;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState(rule.kind);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  function submit(form: FormData) {
    const get = (k: string) => String(form.get(k) ?? "").trim();
    const next: ReleaseRule =
      kind === "dates"
        ? { kind, from: get("from"), to: get("to") }
        : kind === "tags"
          ? { kind, fromTag: get("fromTag"), toTag: get("toTag") }
          : { kind, milestone: get("milestone") };
    setMessage(undefined);
    start(async () => {
      if (JSON.stringify(next) !== JSON.stringify(rule)) {
        const saved = await setReleaseRule(slug, next);
        if (!saved.success) return setMessage({ ok: false, text: saved.error });
      }
      const res = await runGathering(slug);
      if (!res.success) return setMessage({ ok: false, text: res.error });
      setMessage({
        ok: true,
        text: `Gathered ${res.data.total} changes in ${res.data.seconds}s (${res.data.added} new).`,
      });
      router.refresh();
    });
  }

  return (
    <form
      action={submit}
      className="flex flex-wrap items-end gap-4 rounded-lg border bg-card p-5"
    >
      <label className="text-sm">
        Release is cut by
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as ReleaseRule["kind"])}
          className={`${field} block w-40`}
        >
          <option value="dates">Date range</option>
          <option value="tags">Two tags</option>
          <option value="milestone">Milestone</option>
        </select>
      </label>
      {kind === "dates" && (
        <>
          <label className="text-sm">
            From
            <input
              type="date"
              name="from"
              required
              defaultValue={rule.kind === "dates" ? rule.from : ""}
              className={`${field} block`}
            />
          </label>
          <label className="text-sm">
            To
            <input
              type="date"
              name="to"
              required
              defaultValue={rule.kind === "dates" ? rule.to : ""}
              className={`${field} block`}
            />
          </label>
        </>
      )}
      {kind === "tags" && (
        <>
          <label className="text-sm">
            From tag
            <input
              name="fromTag"
              required
              defaultValue={rule.kind === "tags" ? rule.fromTag : ""}
              className={`${field} block`}
            />
          </label>
          <label className="text-sm">
            To tag
            <input
              name="toTag"
              required
              defaultValue={rule.kind === "tags" ? rule.toTag : ""}
              className={`${field} block`}
            />
          </label>
        </>
      )}
      {kind === "milestone" && (
        <label className="text-sm">
          Milestone
          <input
            name="milestone"
            required
            defaultValue={rule.kind === "milestone" ? rule.milestone : ""}
            className={`${field} block w-64`}
          />
        </label>
      )}
      <button
        type="submit"
        disabled={pending}
        className="h-10 rounded-md bg-primary px-5 font-semibold text-primary-foreground text-sm disabled:opacity-60"
      >
        {pending ? "Gathering… (can take a few minutes)" : "Run gathering"}
      </button>
      {message && (
        <p
          role="status"
          className={
            message.ok ? "text-emerald-700 text-sm" : "text-destructive text-sm"
          }
        >
          {message.text}
        </p>
      )}
    </form>
  );
}
