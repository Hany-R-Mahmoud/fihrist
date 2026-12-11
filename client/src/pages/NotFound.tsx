import React from "react";
import { useLocale } from "@/i18n/LocaleContext";

export default function NotFound() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  return (
    <main className="fihrist-app grid min-h-screen place-items-center bg-background px-6 text-foreground">
      <section className="max-w-lg rounded-xl border border-border bg-card p-8">
        <p className="mb-3 text-sm text-muted-foreground">{ar ? "فهرست · ٤٠٤" : "Fihrist · 404"}</p>
        <h1 className="fihrist-display mb-4 text-3xl">
          {ar ? "الصفحة دي مش موجودة." : "This page wasn’t found."}
        </h1>
        <a href="/" className="font-semibold text-primary underline">
          {ar ? "ارجع لفهرست" : "Back to Fihrist"}
        </a>
      </section>
    </main>
  );
}
