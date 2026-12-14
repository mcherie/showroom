import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";

export function Header() {
  return (
    <header className="border-border border-b bg-background">
      <div className="container mx-auto flex h-16 max-w-2xl items-center justify-between">
        <Link href="/" className="font-semibold text-lg hover:text-primary">
          NextJS 16 Template for Agentic Development
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="/about"
            className="text-muted-foreground text-sm hover:text-foreground"
          >
            About
          </Link>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
