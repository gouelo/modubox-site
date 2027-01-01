import creditFile from "../../data/promo-credit.json";

/**
 * The add-ons promotion (data/promo-credit.json, January 2027): a percentage
 * off every paid add-on, with no cap, on every product that takes add-ons;
 * never off the structure, delivery or installation. It comes off in one line
 * per shed (`credit`, as December 2026's ₪1,000 credit did: saved orders keep
 * theirs). It switches itself on and off by the clock in Israel. The builder,
 * the cart and the server's checkout all price with this (quote() in
 * pricing.ts), so they agree.
 */
export interface CreditRules {
  enabled: boolean;
  /** first and last minute, inclusive, YYYY-MM-DDTHH:MM in Israel */
  start: string;
  end: string;
  /** percent off each add-on's list price */
  percent: number;
  /** the discount line's name, Hebrew and English */
  label: string;
  en: string;
  banner: { he: CreditBannerWords; en: CreditBannerWords };
}

export interface CreditBannerWords {
  /** artwork under public/images, shown whole; empty: the add-ons' own pictures */
  image: string;
  /** the artwork's words */
  alt: string;
  title: string;
  tagline: string;
  text: string;
  fine: string;
  ctaLabel: string;
  ctaHref: string;
}

/** The rules in force (tests switch them off in tests/setup.ts). */
export const creditRules: CreditRules = creditFile as CreditRules;

/** Now in Israel, YYYY-MM-DDTHH:MM. */
export function israelNow(now = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** True while the promotion runs. `at`: Israel time, YYYY-MM-DDTHH:MM, or a day (YYYY-MM-DD, taken at noon). */
export function creditActive(at = israelNow(), rules = creditRules): boolean {
  const t = at.length === 10 ? `${at}T12:00` : at.slice(0, 16);
  return rules.enabled && t >= rules.start && t <= rules.end;
}

/** The percentage off add-ons at `at`, or 0 (not its days). */
export const creditPercent = (at?: string, rules = creditRules) => (creditActive(at, rules) ? rules.percent : 0);

/** An add-on's unit price after the discount: whole shekels, rounded down (never less than the percentage promised). */
export const afterDiscount = (price: number, percent: number) => Math.floor((price * (100 - percent)) / 100);

/** The discount line's name in a language. */
export const creditName = (locale: "he" | "en", rules = creditRules) => (locale === "en" ? rules.en : rules.label);
