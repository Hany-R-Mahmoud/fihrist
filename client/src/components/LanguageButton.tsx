import React from "react";
import { useLocale } from "@/i18n/LocaleContext";

export function LanguageButton({ className }: { className?: string }) {
  const { locale, toggleLocale, t } = useLocale();
  const next = locale === "ar" ? "en" : "ar";
  return (
    <button
      type="button"
      className={className}
      aria-label={t(next === "en" ? "app.switchToEnglish" : "app.switchToArabic")}
      onClick={toggleLocale}
    >
      <span lang={next}>{next === "en" ? "English" : "العربية"}</span>
    </button>
  );
}
