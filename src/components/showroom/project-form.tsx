"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveProject } from "@/app/actions/projects";
import type { ReleaseRule } from "@/db/schema";

export type ProjectFormValues = {
  repo: string;
  name?: string;
  releaseRule: ReleaseRule;
  tryItUrl?: string;
  clientEmails?: string;
  hasToken?: boolean;
  captureBaseUrl?: string;
  capturePages?: string;
};

const field = "mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm";

/** Add a repo, or edit one: the repo, how a release is cut, the try-it address, who the client is, a read-only token. */
export function ProjectForm({
  initial,
  then = "gather",
}: {
  initial?: ProjectFormValues;
  then?: "gather" | "projects";
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [kind, setKind] = useState<ReleaseRule["kind"]>(
    initial?.releaseRule.kind ?? "dates",
  );
  const rule = initial?.releaseRule;

  function submit(form: FormData) {
    setError(undefined);
    const get = (k: string) => String(form.get(k) ?? "").trim();
    const releaseRule: ReleaseRule =
      kind === "dates"
        ? { kind, from: get("from"), to: get("to") }
        : kind === "tags"
          ? { kind, fromTag: get("fromTag"), toTag: get("toTag") }
          : { kind, milestone: get("milestone") };
    const token = get("githubToken");
    const baseUrl = get("captureBaseUrl");
    const pages = get("capturePages")
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((path) => ({ path: path.startsWith("/") ? path : `/${path}` }));
    start(async () => {
      const res = await saveProject({
        repo: get("repo"),
        name: get("name") || undefined,
        releaseRule,
        tryItUrl: get("tryItUrl"),
        clientEmails: get("clientEmails"),
        ...(token ? { githubToken: token } : {}),
        ...(baseUrl
          ? { captureRecipe: { baseUrl, ...(pages.length ? { pages } : {}) } }
          : {}),
      });
      if (!res.success) return setError(res.error);
      router.push(
        then === "gather" ? `/p/${res.data.slug}/gather` : "/projects",
      );
      router.refresh();
    });
  }

  return (
    <form action={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          GitHub repo
          <input
            name="repo"
            required
            placeholder="owner/name"
            defaultValue={initial?.repo}
            className={field}
          />
        </label>
        <label className="block text-sm">
          Name shown to the client{" "}
          <span className="text-muted-foreground">(optional)</span>
          <input name="name" defaultValue={initial?.name} className={field} />
        </label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm">Release is cut by</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["dates", "Date range"],
              ["tags", "Two tags"],
              ["milestone", "Milestone"],
            ] as const
          ).map(([k, label]) => (
            <label
              key={k}
              className="flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/10"
            >
              <input
                type="radio"
                name="kind"
                value={k}
                checked={kind === k}
                onChange={() => setKind(k)}
              />
              {label}
            </label>
          ))}
        </div>
        {kind === "dates" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              From
              <input
                type="date"
                name="from"
                required
                defaultValue={rule?.kind === "dates" ? rule.from : ""}
                className={field}
              />
            </label>
            <label className="block text-sm">
              To
              <input
                type="date"
                name="to"
                required
                defaultValue={rule?.kind === "dates" ? rule.to : ""}
                className={field}
              />
            </label>
          </div>
        )}
        {kind === "tags" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              From tag
              <input
                name="fromTag"
                required
                defaultValue={rule?.kind === "tags" ? rule.fromTag : ""}
                className={field}
              />
            </label>
            <label className="block text-sm">
              To tag
              <input
                name="toTag"
                required
                defaultValue={rule?.kind === "tags" ? rule.toTag : ""}
                className={field}
              />
            </label>
          </div>
        )}
        {kind === "milestone" && (
          <label className="block text-sm">
            Milestone title
            <input
              name="milestone"
              required
              defaultValue={rule?.kind === "milestone" ? rule.milestone : ""}
              className={field}
            />
          </label>
        )}
      </fieldset>
      <label className="block text-sm">
        Try-it address{" "}
        <span className="text-muted-foreground">
          (optional; the repo's homepage is used otherwise)
        </span>
        <input
          name="tryItUrl"
          type="url"
          placeholder="https://"
          defaultValue={initial?.tryItUrl}
          className={field}
        />
      </label>
      <label className="block text-sm">
        Client emails{" "}
        <span className="text-muted-foreground">
          (who may open the published walkthrough)
        </span>
        <input
          name="clientEmails"
          placeholder="client@example.com"
          defaultValue={initial?.clientEmails}
          className={field}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          Capture address{" "}
          <span className="text-muted-foreground">
            (optional; a running build Showroom screenshots)
          </span>
          <input
            name="captureBaseUrl"
            type="url"
            placeholder="https://"
            defaultValue={initial?.captureBaseUrl}
            className={field}
          />
        </label>
        <label className="block text-sm">
          Pages to capture{" "}
          <span className="text-muted-foreground">
            (paths, comma-separated)
          </span>
          <input
            name="capturePages"
            placeholder="/, /pricing"
            defaultValue={initial?.capturePages}
            className={field}
          />
        </label>
      </div>
      <label className="block text-sm">
        Read-only GitHub token{" "}
        <span className="text-muted-foreground">
          {initial?.hasToken
            ? "(one is saved; leave blank to keep it)"
            : "(optional; stored encrypted; the server's token is used otherwise)"}
        </span>
        <input
          name="githubToken"
          type="password"
          autoComplete="off"
          className={field}
        />
      </label>
      {error && (
        <p className="rounded-md bg-destructive/10 p-3 text-destructive text-sm">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="h-10 rounded-md bg-primary px-5 font-semibold text-primary-foreground text-sm disabled:opacity-60"
      >
        {pending ? "Saving…" : initial ? "Save project" : "Add project"}
      </button>
    </form>
  );
}
