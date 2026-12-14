import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";
import { Header } from "@/components/header";
import { Toaster } from "@/components/ui/sonner";
import Providers from "./providers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return {
    title: {
      default: "Next.js Template for Agentic Development",
      template: "%s | Next.js Template for Agentic Development",
    },
    description:
      "A production-ready Next.js 16 template designed for AI-assisted development workflows. Leverage Claude Code and other coding agents to build faster with comprehensive tooling, testing, and best practices built-in.",
    keywords: [
      "Next.js",
      "AI-assisted coding",
      "Claude Code",
      "Agentic Development",
      "TypeScript",
      "Tailwind CSS",
      "Template",
      "React Query",
    ],
    authors: [{ name: "Hint" }],
    openGraph: {
      title: "Next.js Template for Agentic Development",
      description:
        "A production-ready Next.js 16 template designed for AI-assisted development workflows",
      type: "website",
      siteName: "Next.js Template for Agentic Development",
      images: [
        {
          url: "/images/og-image.png",
          width: 1200,
          height: 630,
          alt: "Next.js Template for Agentic Development by Hint",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "Next.js Template for Agentic Development",
      description:
        "A production-ready Next.js 16 template designed for AI-assisted development workflows",
      images: ["/images/og-image.png"],
    },
    robots: {
      index: true,
      follow: true,
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await connection();

  return (
    <html lang="en" suppressHydrationWarning>
      {/* suppressHydrationWarning is needed because next-themes modifies the html class/style attributes on the client, causing a mismatch with the server-rendered HTML. This only suppresses warnings for the html tag attributes, not children. */}
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Providers>
          <Header />
          {children}
          <Toaster position="bottom-right" />
        </Providers>
      </body>
    </html>
  );
}
