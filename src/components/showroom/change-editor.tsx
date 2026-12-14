"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { correctChange } from "@/app/actions/corrections";
import { CHANGE_KINDS, type ChangeKind } from "@/db/schema";

/** The Correct screen's editor: the note, the kind, merge into another change, hide from the client. */
export function ChangeEditor({
  change,
  others,
  kindLabels,
}: {
  change: {
    id: number;
    note: string;
    kind: ChangeKind;
    hidden: boolean;
    mergedIntoId: number | null;
    noteSource: string | null;
  };
  others: { id: number; title: string }[];
  kindLabels: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState(change.note);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();

  function save(patch: Parameters<typeof correctChange>[1], done: string) {
    setMsg(undefined);
    start(async () => {
      const res = await correctChange(change.id, patch);
      setMsg(
        res.success ? { ok: true, text: done } : { ok: false, text: res.error },
      );
      if (res.success) router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <label className="block text-sm">
        <span className="flex justify-between">
          <span className="font-medium">
            What shipped (the client reads this)
          </span>
          <span className="text-muted-foreground text-xs">
            written by{" "}
            {change.noteSource === "person"
              ? "a person"
              : (change.noteSource ?? "nobody yet")}
          </span>
        </span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={4}
          className="mt-1 w-full rounded-md border bg-background p-3 text-sm"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending || note.trim() === change.note}
          onClick={() =>
            save({ note }, "Note saved. Gathering again keeps it.")
          }
          className="h-9 rounded-md bg-primary px-4 font-semibold text-primary-foreground text-sm disabled:opacity-50"
        >
          Save note
        </button>
        <label className="flex items-center gap-2 text-sm">
          Kind
          <select
            value={change.kind}
            disabled={pending}
            onChange={(e) =>
              save({ kind: e.target.value as ChangeKind }, "Kind changed.")
            }
            className="h-9 rounded-md border bg-background px-2"
          >
            {CHANGE_KINDS.map((k) => (
              <option key={k} value={k}>
                {kindLabels[k] ?? k}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          Merge with…
          <select
            value={change.mergedIntoId ?? ""}
            disabled={pending}
            onChange={(e) =>
              save(
                {
                  mergedIntoId: e.target.value ? Number(e.target.value) : null,
                },
                e.target.value ? "Merged." : "Unmerged.",
              )
            }
            className="h-9 max-w-64 rounded-md border bg-background px-2"
          >
            <option value="">Not merged</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={change.hidden}
            disabled={pending}
            onChange={(e) =>
              save(
                { hidden: e.target.checked },
                e.target.checked
                  ? "Hidden from the client."
                  : "Shown to the client.",
              )
            }
          />
          Hide from client
        </label>
      </div>
      {msg && (
        <p
          role="status"
          className={
            msg.ok ? "text-emerald-700 text-sm" : "text-destructive text-sm"
          }
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}
