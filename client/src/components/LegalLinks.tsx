import React from "react";
import { useLocale } from "@/i18n/LocaleContext";

export function LegalLinks() {
  const { locale, t } = useLocale();
  const base = locale === "en" ? "/en" : "";
  return (
    <span>
      <a className="underline" href={`${base}/privacy.html`}>{t("auth.privacy")}</a>
      {" · "}
      <a className="underline" href={`${base}/terms.html`}>{t("auth.terms")}</a>
    </span>
  );
}
