import type { Metadata } from "next";

import { AppFrame } from "@/components/landing/app-frame";
import { Guarantees } from "@/components/landing/guarantees";
import { Hero } from "@/components/landing/hero";
import { Pipeline } from "@/components/landing/pipeline";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";

export const metadata: Metadata = {
  title: "DocLens — Chat with your documents",
  description:
    "Upload private contracts, manuals, and table-heavy PDFs. DocLens answers in plain language with citations you can verify against the exact source page.",
};

export default function Page() {
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <SiteHeader />
      <main className="flex flex-col">
        <section aria-label="Introduction" className="border-b border-border">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-6 pt-14 pb-16 sm:pt-20 sm:pb-20">
            <Hero />
            <AppFrame />
          </div>
        </section>
        <section id="how-it-works" aria-label="How it works" className="scroll-mt-16 border-b border-border">
          <div className="mx-auto w-full max-w-6xl px-6 py-16 sm:py-20">
            <Pipeline />
          </div>
        </section>
        <section id="guarantees" aria-label="Guarantees" className="scroll-mt-16">
          <div className="mx-auto w-full max-w-6xl px-6 py-16 sm:py-20">
            <Guarantees />
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
