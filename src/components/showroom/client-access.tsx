"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { invite, removeClient } from "@/app/actions/clients";

const field = "h-9 rounded-md border bg-background px-3 text-sm";

/** Who the client is on one project: invite by email, copy the one-time link, remove access. */
export function ClientAccess({
  slug,
  projectName,
  clients,
  published,
  canInvite,
  linkDays,
}: {
  slug: string;
  projectName: string;
  clients: string[];
  published: boolean;
  canInvite: boolean;
  linkDays: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [made, setMade] = useState<{ email: string; link?: string }>();
  const [copied, setCopied] = useState(false);

  function send(email: string, name?: string, newLink?: boolean) {
    setError(undefined);
    setMade(undefined);
    setCopied(false);
    start(async () => {
      const res = await invite({ slug, email, name, newLink });
      if (!res.success) return setError(res.error);
      setMade(res.data);
      router.refresh();
    });
  }

  return (
    <details data-project={slug} className="basis-full text-sm">
      <summary className="cursor-pointer text-muted-foreground">
        Clients ({clients.length})
      </summary>
      <div className="mt-3 space-y-3 rounded-md border p-4">
        {clients.length > 0 && (
          <ul className="space-y-1">
            {clients.map((email) => (
              <li key={email} className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1 break-all">{email}</span>
                {canInvite && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => send(email, undefined, true)}
                    className="underline disabled:opacity-50"
                  >
                    New link
                  </button>
                )}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const res = await removeClient(slug, email);
                      if (!res.success) return setError(res.error);
                      router.refresh();
                    })
                  }
                  className="text-muted-foreground underline disabled:opacity-50"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {canInvite ? (
          <form
            action={(form) =>
              send(
                String(form.get("email") ?? ""),
                String(form.get("name") ?? "") || undefined,
              )
            }
            className="flex flex-wrap items-end gap-3"
          >
            <label>
              <span className="block">Client's email</span>
              <input
                name="email"
                type="email"
                required
                placeholder="client@example.com"
                className={field}
              />
            </label>
            <label>
              <span className="block">
                Name <span className="text-muted-foreground">(optional)</span>
              </span>
              <input name="name" className={field} />
            </label>
            <button
              type="submit"
              disabled={pending}
              className="h-9 rounded-md bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-60"
            >
              {pending ? "Working…" : "Invite client"}
            </button>
          </form>
        ) : (
          <p className="text-muted-foreground">
            Inviting is off here: AUTHENTIK_API_TOKEN is not set.
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {made && (
          <div role="status" className="space-y-2 rounded-md bg-muted p-3">
            {made.link ? (
              <>
                <p>
                  Send this link to <strong>{made.email}</strong> yourself;
                  Showroom sends no email. It works once, for {linkDays} days,
                  and lets them set a password.
                </p>
                <div className="flex gap-2">
                  <input
                    readOnly
                    aria-label="One-time link"
                    value={made.link}
                    onFocus={(e) => e.currentTarget.select()}
                    className={`${field} min-w-0 flex-1`}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(made.link ?? "");
                      setCopied(true);
                    }}
                    className="h-9 rounded-md border bg-background px-3 font-semibold"
                  >
                    {copied ? "Copied" : "Copy link"}
                  </button>
                </div>
              </>
            ) : (
              <p>
                <strong>{made.email}</strong> already has an account here and
                can now open {projectName}. Use New link only if they lost their
                password.
              </p>
            )}
            {!published && (
              <p className="text-muted-foreground">
                They see nothing until you publish the walkthrough.
              </p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
