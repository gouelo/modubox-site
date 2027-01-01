"use client";
import { formatILS } from "@/lib/format";
import { afterDiscount, creditPercent } from "@/lib/promo-credit";
import { useHydrated } from "@/lib/use-hydrated";
import { useLocale, useT } from "@/i18n/client";

/** A price before a discount (struck through) and after it. */
export function WasNow({ was, now }: { was: string; now: string }) {
  const t = useT().credit;
  return (
    <>
      <span className="sr-only">{t.was} </span>
      <s className="whitespace-nowrap font-normal">{was}</s> <span className="sr-only">{t.now} </span>
      <span className="whitespace-nowrap">{now}</span>
    </>
  );
}

/** An add-on's price: before and after while the add-ons promotion runs (by the browser's clock), the list price otherwise. */
export function DiscountedPrice({ amount, format }: { amount: number; format?: (n: number) => string }) {
  const locale = useLocale();
  const hydrated = useHydrated();
  const percent = hydrated ? creditPercent() : 0;
  const f = format ?? ((n: number) => formatILS(n, locale));
  return percent ? <WasNow was={f(amount)} now={f(afterDiscount(amount, percent))} /> : <>{f(amount)}</>;
}

/** An add-on's price on the accessories page (addonListPrice): fixed, "from", or per m². */
export function AddonListPrice({ price }: { price: { kind: "fixed" | "from" | "perM2"; amount: number } }) {
  const locale = useLocale();
  const c = useT().categoryPage;
  return <DiscountedPrice amount={price.amount} format={(n) => (price.kind === "from" ? c.addonFrom(formatILS(n, locale)) : price.kind === "perM2" ? c.addonPerM2(formatILS(n, locale)) : formatILS(n, locale))} />;
}
