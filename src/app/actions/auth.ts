"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  devSignInEnabled,
  SESSION_COOKIE,
  sealSession,
  sessionCookieOptions,
} from "@/lib/auth/session";

/** Development sign-in: only where SHOWROOM_DEV_SIGNIN=1 (local dev loop). Never in a deployed build. */
export async function devSignIn(formData: FormData) {
  if (!devSignInEnabled()) throw new Error("Development sign-in is off");
  const role = formData.get("role") === "team" ? "team" : "client";
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error("Enter an email");
  const name =
    String(formData.get("name") ?? "").trim() || email.split("@")[0] || email;
  const jar = await cookies();
  jar.set(
    SESSION_COOKIE,
    sealSession({ email, name, role, via: "dev" }),
    sessionCookieOptions,
  );
  const next = String(formData.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function signOut() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/signin");
}
