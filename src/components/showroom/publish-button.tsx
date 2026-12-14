"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setPublished } from "@/app/actions/corrections";

export function PublishButton({
  releaseId,
  published,
}: {
  releaseId: number;
  published: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await setPublished(releaseId, !published);
          if (res.success) router.refresh();
          else alert(res.error);
        })
      }
      className={
        published
          ? "h-9 rounded-md border px-4 font-semibold text-sm disabled:opacity-50"
          : "h-9 rounded-md bg-primary px-4 font-semibold text-primary-foreground text-sm disabled:opacity-50"
      }
    >
      {pending
        ? "…"
        : published
          ? "Published · take back"
          : "Publish walkthrough"}
    </button>
  );
}
