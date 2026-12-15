"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveProject } from "@/app/actions/projects";
import type { ProjectInput } from "@/collector/projects";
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
  /** The whole recipe as JSON, when it holds more than an address and pages. */
  captureRecipeJson?: string;
};

const field = "mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm";

/** The exact token the collector needs; checked against every GitHub call it makes (see README.md). */
function TokenHelp() {
  return (
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer">Which token to make</summary>
      <div className="mt-2 space-y-2 text-muted-foreground">
        <p>
          On GitHub: Settings, Developer settings, Personal access tokens,{" "}
          <a
            href="https://github.com/settings/personal-access-tokens/new"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Fine-grained tokens, Generate new token
          </a>
          . Set Resource owner to the repo's owner, choose Only select
          repositories, and pick just this repo.
        </p>
        <p>
          Under Repository permissions, set these to <strong>Read-only</strong>{" "}
          and leave the rest at No access:
        </p>
        <ul className="list-disc pl-5">
          {TOKEN_PERMISSIONS.map(([name, why]) => (
            <li key={name}>
              <strong className="text-foreground">{name}</strong>: {why}
            </li>
          ))}
        </ul>
        <p>
          Organization and account permissions: none. An organization may have
          to approve the token before it works.
        </p>
      </div>
    </details>
  );
}

const TOKEN_PERMISSIONS = [
  ["Contents", "commits, changed files, screenshots kept in the repo"],
  ["Pull requests", "merged pull requests, their descriptions and files"],
  ["Issues", "linked issues and labels"],
  ["Actions", "deploy runs and check results"],
  ["Deployments", "what was deployed, and preview addresses"],
  ["Metadata", "the repo's name and homepage (GitHub adds this one itself)"],
] as const;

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
    const recipeJson = get("captureRecipeJson");
    let captureRecipe: ProjectInput["captureRecipe"] = baseUrl
      ? { baseUrl, ...(pages.length ? { pages } : {}) }
      : undefined;
    if (recipeJson)
      try {
        captureRecipe = JSON.parse(recipeJson);
      } catch {
        return setError("The full capture recipe is not valid JSON");
      }
    start(async () => {
      const res = await saveProject({
        repo: get("repo"),
        name: get("name") || undefined,
        releaseRule,
        tryItUrl: get("tryItUrl"),
        clientEmails: get("clientEmails"),
        ...(token ? { githubToken: token } : {}),
        ...(captureRecipe ? { captureRecipe } : {}),
        fullRecipe: Boolean(recipeJson),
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
          (who may open the published walkthrough; to give someone a sign-in
          link, use Clients under the project)
        </span>
        <input
          name="clientEmails"
          placeholder="client@example.com"
          defaultValue={initial?.clientEmails}
          className={field}
        />
      </label>
      {!initial?.captureRecipeJson && (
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
      )}
      <details className="text-sm" open={Boolean(initial?.captureRecipeJson)}>
        <summary className="cursor-pointer text-muted-foreground">
          Full capture recipe (Vercel previews, sign-in, pages per change)
        </summary>
        <label className="mt-2 block">
          Recipe as JSON{" "}
          <span className="text-muted-foreground">
            (secrets are named here, never written; README.md explains each
            field)
          </span>
          <textarea
            name="captureRecipeJson"
            rows={initial?.captureRecipeJson ? 14 : 5}
            spellCheck={false}
            defaultValue={initial?.captureRecipeJson}
            placeholder={
              '{ "previews": { "environment": "Preview", "bypassEnv": "MYAPP_VERCEL_BYPASS" }, "pages": [{ "path": "/" }] }'
            }
            className="mt-1 w-full rounded-md border bg-background p-3 font-mono text-xs"
          />
        </label>
      </details>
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
      <TokenHelp />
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
