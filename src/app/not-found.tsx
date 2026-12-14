import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-6 py-16 text-center">
      <h1 className="mb-2 font-bold text-2xl">Not found</h1>
      <p className="mb-6 text-muted-foreground">
        This page does not exist, or your account cannot open it.
      </p>
      <Link href="/" className="underline">
        Go to your walkthroughs
      </Link>
    </main>
  );
}
