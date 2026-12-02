import creditFile from "../../data/promo-credit.json";
import type { Category, Product } from "./types";

/**
 * The add-ons credit (data/promo-credit.json, December 2026): every shed in
 * the promotion gets a set amount off the promotion's add-ons, at their list
 * prices. One credit per shed, never per add-on: it covers the first ₪amount
 * of those add-ons, and the customer pays the rest. It switches itself on and
 * off by the clock in Israel. The builder, the cart and the server's checkout
 * all price with this (quote() in pricing.ts), so they agree.
 */
export interface CreditRules {
  enabled: boolean;
  /** first and last minute, inclusive, YYYY-MM-DDTHH:MM in Israel */
  start: string;
  end: string;
  /** whole shekels per shed */
  amount: number;
  categories: Category[];
  /** the add-ons it applies to (data/addons.json ids) */
  addons: string[];
  /** the discount line's name, Hebrew and English */
  label: string;
  en: string;
  banner: CreditBanner;
}

export interface CreditBannerWords {
  eyebrow: string;
  title: string;
  tagline: string;
  text: string;
  fine: string;
  ctaLabel: string;
  ctaHref: string;
}

export interface CreditBanner {
  /** a photo under public/images; empty: the add-ons' own pictures */
  image: string;
  he: CreditBannerWords;
  en: CreditBannerWords;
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

/** True while the credit runs. `at`: Israel time, YYYY-MM-DDTHH:MM, or a day (YYYY-MM-DD, taken at noon). */
export function creditActive(at = israelNow(), rules = creditRules): boolean {
  const t = at.length === 10 ? `${at}T12:00` : at.slice(0, 16);
  return rules.enabled && t >= rules.start && t <= rules.end;
}

/** The credit a product earns at `at`: its amount, or 0 (not a shed in the promotion, or not its days). */
export function creditFor(product: Product, at?: string, rules = creditRules): number {
  if (!creditActive(at, rules) || !rules.categories.includes(product.category)) return 0;
  return rules.amount;
}

/** The credit applies to this quote line ("glass-wall+glass" belongs to "glass-wall"). */
export const creditCovers = (lineId: string, rules = creditRules) => rules.addons.includes(lineId.split("+")[0]);

/** The discount line's name in a language. */
export const creditName = (locale: "he" | "en", rules = creditRules) => (locale === "en" ? rules.en : rules.label);
