import { connection } from "next/server";
import { devSignIn } from "@/app/actions/auth";
import { authentikConfigured } from "@/lib/auth/oidc";
import { devSignInEnabled } from "@/lib/auth/session";

export const metadata = { title: "Sign in" };

export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  await connection();
  const { next = "/", error } = await searchParams;
  const sso = authentikConfigured();
  const dev = devSignInEnabled();
  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <h1 className="mb-2 font-bold text-3xl">Showroom</h1>
      <p className="mb-8 text-muted-foreground">Sign in to see what shipped.</p>
      {error && (
        <p className="mb-4 rounded-md bg-destructive/10 p-3 text-destructive text-sm">
          {error}
        </p>
      )}
      {sso && (
        <a
          href={`/auth/login?next=${encodeURIComponent(next)}`}
          className="mb-8 flex h-11 items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground"
        >
          Sign in with Authentik
        </a>
      )}
      {!sso && !dev && (
        <p className="text-muted-foreground">Sign-in is not configured here.</p>
      )}
      {dev && (
        <form
          action={devSignIn}
          className="space-y-4 rounded-lg border bg-card p-5"
        >
          <p className="font-semibold text-sm">
            Development sign-in (local only, off when deployed)
          </p>
          <input type="hidden" name="next" value={next} />
          <label className="block text-sm">
            Email
            <input
              name="email"
              type="email"
              required
              defaultValue="team@showroom.test"
              className="mt-1 h-10 w-full rounded-md border bg-background px-3"
            />
          </label>
          <label className="block text-sm">
            Name
            <input
              name="name"
              defaultValue="Delivery team"
              className="mt-1 h-10 w-full rounded-md border bg-background px-3"
            />
          </label>
          <fieldset className="flex gap-4 text-sm">
            <legend className="mb-1">Role</legend>
            <label className="flex items-center gap-1">
              <input type="radio" name="role" value="team" defaultChecked />{" "}
              Team
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" name="role" value="client" /> Client
            </label>
          </fieldset>
          <button
            type="submit"
            className="h-10 w-full rounded-md border font-semibold hover:bg-muted"
          >
            Sign in
          </button>
        </form>
      )}
    </main>
  );
}
