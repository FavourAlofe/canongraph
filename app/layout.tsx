import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Fraunces, Geist_Mono, Outfit } from "next/font/google";
import { AppNav } from "@/components/AppNav";
import { ProjectProvider } from "@/components/ProjectProvider";
import { isDemo } from "@/lib/demo";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CanonGraph — Continuity Tracker",
  description:
    "Upload scripts and series canons. Ask about character arcs, wardrobe, props, and atmosphere with Episode and Scene citations.",
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const demo = isDemo();
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${fraunces.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <AppNav demo={demo} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
          <ProjectProvider demo={demo}>{children}</ProjectProvider>
        </main>
      </body>
    </html>
  );
}
