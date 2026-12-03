import type { Locale } from "@/i18n/config";

const num = { he: new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 }), en: new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }) };

/** "1,190 ₪" in Hebrew, "₪1,190" in English. */
export function formatILS(n: number, locale: Locale = "he"): string {
  return locale === "he" ? `${num.he.format(n)} ₪` : `₪${num.en.format(n)}`;
}

export function formatCm(n: number, locale: Locale = "he"): string {
  return locale === "he" ? `${num.he.format(n)} ס"מ` : `${num.en.format(n)} cm`;
}

/** A discount on screen, "−1,000 ₪": the minus kept next to the number in right-to-left text. */
export function formatCredit(n: number, locale: Locale = "he"): string {
  const v = Math.abs(n);
  return locale === "he" ? `⁦−${num.he.format(v)}⁩ ₪` : `−₪${num.en.format(v)}`;
}
