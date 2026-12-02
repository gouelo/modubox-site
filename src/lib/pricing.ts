import { dict, type Locale } from "@/i18n";
import { addonsFor, getProduct } from "./catalog";
import { formatILS } from "./format";
import { creditCovers, creditFor, creditName } from "./promo-credit";
import { giftFor, giftName, type Gift } from "./promo-gifts";
import { PROFILE_ADDON } from "./profile-color";
import type { Addon, CartItem, DesignExtra, FulfillmentId, Product, Selections } from "./types";

export interface PriceLine {
  id: string;
  label: string;
  qty: number;
  /** null = price on request */
  unitPrice: number | null;
  total: number | null;
  /** the promotion's gift (₪0) */
  gift?: true;
  /** the add-ons credit's discount (a negative total) */
  credit?: true;
}

/** The add-ons credit on a shed (promo-credit.ts): what it covers and what is left of it. */
export interface QuoteCredit {
  /** the credit per shed */
  amount: number;
  /** the add-ons it applies to, at list prices */
  eligible: number;
  /** taken off: min(amount, eligible) */
  used: number;
  /** still to use on this shed */
  left: number;
}

/** The gift a product earns in the cart: its ₪0 line, and for a choice gift (the WPC floor) the add-on and the choice made. */
export interface QuoteGift extends Gift {
  line: PriceLine;
  /** a choice add-on: the customer picks its colour */
  choiceAddon?: Addon;
  /** the choice picked; undefined: not yet */
  choice?: string;
}

export interface Quote {
  lines: PriceLine[];
  /** Sum of all known prices (product + add-ons). */
  total: number;
  /** Add-ons whose price is set by phone. */
  onRequest: PriceLine[];
  /** the promotion's gift, if this product earns one today */
  gift: QuoteGift | null;
  /** the add-ons credit, if this product earns it now */
  credit: QuoteCredit | null;
}

/** Starting selections: every choice at its default, everything else off. */
export function defaultSelections(product: Product): Selections {
  const s: Selections = {};
  for (const a of addonsFor(product)) {
    if (a.kind === "choice") s[a.id] = a.default ?? a.choices?.[0]?.id ?? "";
  }
  return s;
}

/**
 * A choice add-on's options taken by the unit (two glass walls, a glass wall
 * with a shutter and one without): selections["<add-on>+<choice>"] = how
 * many. Each is its own line, priced here like everything else, so the
 * server's price stays the authority. Not for an add-on priced by floor area
 * (one floor per shed). The admin's phone orders offer it on every such
 * add-on; the product page's builder on those marked `perChoiceQty` (the
 * glass wall). Its lines carry the same ids and labels as the 3D
 * configurator's extra glass walls (configurator.ts).
 */
export const variantKey = (a: Pick<Addon, "id">, choiceId: string) => `${a.id}+${choiceId}`;
export function hasVariantQty(a: Addon): boolean {
  // the profiles' colour is one per shed
  return a.kind === "choice" && !a.pricePerM2 && !a.areaM2 && a.id !== PROFILE_ADDON;
}

/** The builder takes this add-on as a quantity for each option, up to `variantMax` each. */
export function builderVariantQty(a: Addon): boolean {
  return !!a.perChoiceQty && hasVariantQty(a);
}
export const variantMax = (a: Addon) => a.maxQty ?? 10;

/** How many of a choice add-on's options are taken by the unit. */
export function variantCount(a: Addon, selections: Selections): number {
  if (!hasVariantQty(a)) return 0;
  return (a.choices ?? []).reduce((n, c) => {
    const v = selections[variantKey(a, c.id)];
    return n + (c.id !== a.default && typeof v === "number" && v > 0 ? v : 0);
  }, 0);
}

/** The add-on a quote line belongs to ("glass-wall+glass" → "glass-wall"). */
export const lineAddonId = (lineId: string) => lineId.split("+")[0];

function variantLines(a: Addon, selections: Selections): PriceLine[] {
  if (!hasVariantQty(a)) return [];
  const out: PriceLine[] = [];
  for (const c of a.choices ?? []) {
    const n = selections[variantKey(a, c.id)];
    if (c.id === a.default || typeof n !== "number" || n <= 0) continue;
    out.push({ id: variantKey(a, c.id), label: `${a.name}: ${c.label}`, qty: n, unitPrice: c.price, total: c.price === null ? null : c.price * n });
  }
  return out;
}

function addonLine(a: Addon, value: number | string | undefined, locale: Locale): PriceLine | null {
  if (a.kind === "choice") {
    const choice = a.choices?.find((c) => c.id === value);
    if (!choice || choice.id === a.default) return null;
    const area = a.areaM2 ? dict(locale).pricing.areaSuffix(a.areaM2) : "";
    return { id: a.id, label: `${a.name}: ${choice.label}${area}`, qty: 1, unitPrice: choice.price, total: choice.price };
  }
  const qty = typeof value === "number" ? value : 0;
  if (qty <= 0) return null;
  const unit = a.price ?? null;
  return { id: a.id, label: a.name, qty, unitPrice: unit, total: unit === null ? null : unit * qty };
}

/**
 * The gift's ₪0 line. A choice add-on as the gift (the WPC floor) takes the
 * customer's choice of it, at no charge, so a floor already added is not
 * charged twice; until a colour is picked the line asks for one.
 */
function giftOf(g: Gift, product: Product, selections: Selections, locale: Locale): QuoteGift {
  const t = dict(locale).gift;
  const name = giftName(g, locale);
  const choiceAddon = addonsFor(product).find((a) => a.id === g.addon && a.kind === "choice");
  if (!choiceAddon) return { ...g, line: { id: "gift", label: t.line(name), qty: 1, unitPrice: 0, total: 0, gift: true } };
  const choice = choiceAddon.choices?.find((c) => c.id === selections[choiceAddon.id] && c.id !== choiceAddon.default);
  const area = choiceAddon.areaM2 ? dict(locale).pricing.areaSuffix(choiceAddon.areaM2) : "";
  const label = choice ? t.picked(name, choice.label) + area : t.pick(name);
  return { ...g, choiceAddon, choice: choice?.id, line: { id: "gift", label, qty: 1, unitPrice: 0, total: 0, gift: true } };
}

/**
 * The price of a product with the builder's selections, plus any lines the 3D
 * configurator added, the promotion's gift and the add-ons credit at `today`
 * (Israel, YYYY-MM-DD or YYYY-MM-DDTHH:MM; default now). `credit: false`
 * leaves the credit out (the builder's first render, before the browser's clock).
 */
export function quote(product: Product, selections: Selections, extras: DesignExtra[] = [], today?: string, { credit: withCredit = true }: { credit?: boolean } = {}): Quote {
  const lines: PriceLine[] = [
    { id: "base", label: product.name, qty: 1, unitPrice: product.price, total: product.price },
  ];
  const locale = product.locale ?? "he";
  const earned = giftFor(product, today?.slice(0, 10));
  const gift = earned ? giftOf(earned, product, selections, locale) : null;
  for (const a of addonsFor(product)) {
    if (gift?.choiceAddon?.id === a.id) continue; // the gift's own line holds it, at ₪0
    const line = addonLine(a, selections[a.id], locale);
    if (line) lines.push(line);
    lines.push(...variantLines(a, selections));
  }
  for (const x of extras) {
    if (x.qty > 0) lines.push({ id: x.id, label: extraLabel(x, product), qty: x.qty, unitPrice: x.unitPrice, total: x.unitPrice === null ? null : x.unitPrice * x.qty });
  }
  if (gift) lines.push(gift.line);
  const credit = withCredit ? creditOf(product, lines, today) : null;
  if (credit?.used) lines.push({ id: "credit", label: creditName(locale), qty: 1, unitPrice: -credit.used, total: -credit.used, credit: true });
  return {
    gift,
    credit,
    lines,
    total: lines.reduce((sum, l) => sum + (l.total ?? 0), 0),
    onRequest: lines.filter((l) => l.total === null),
  };
}

/** The credit's line as text: "הטבת מבצע דצמבר: −940 ₪". */
export const creditText = (l: Pick<PriceLine, "label" | "total">, locale: Locale) => `${l.label}: −${formatILS(Math.abs(l.total ?? 0), locale)}`;

/** The credit on a shed's lines: the promotion's add-ons at list price, up to the credit's amount. */
function creditOf(product: Product, lines: PriceLine[], at?: string): QuoteCredit | null {
  const amount = creditFor(product, at);
  if (!amount) return null;
  const eligible = lines.reduce((sum, l) => sum + (l.id !== "base" && !l.gift && l.total && l.total > 0 && creditCovers(l.id) ? l.total : 0), 0);
  const used = Math.min(amount, eligible);
  return { amount, eligible, used, left: amount - used };
}

/**
 * A configurator line's label in the product's language: the cart keeps the
 * label it was added with, but the ids say what it is (src/lib/configurator.ts),
 * so a cart shared across languages reads right in both.
 */
export function extraLabel(x: DesignExtra, product: Product): string {
  const locale = product.locale ?? "he";
  const t = dict(locale).configurator;
  if (x.id === "cfg-kipp") return t.kipp;
  if (x.id === "cfg-glass-door") return t.glassDoor;
  const [addonId, choiceId] = x.id.replace(/\+$/, "").split("+");
  const a = addonsFor(product).find((y) => y.id === addonId);
  if (!a) return x.label;
  if (!choiceId) return a.name;
  const c = a.choices?.find((y) => y.id === choiceId);
  return c ? `${a.name}: ${c.label}` : x.label;
}

export interface FulfillmentOption {
  id: FulfillmentId;
  label: string;
  /** null = price on request */
  price: number | null;
  note?: string;
  payToInstaller?: boolean;
}

export function fulfillmentOptions(product: Product): FulfillmentOption[] {
  const f = product.fulfillment;
  const t = dict(product.locale ?? "he").pricing;
  const opts: FulfillmentOption[] = [];
  if (f.deliveryAndInstallation !== null) {
    opts.push({
      id: "deliveryAndInstallation",
      label: f.deliveryAndInstallation === 0 ? t.deliveryIncluded : t.delivery,
      price: f.deliveryAndInstallation,
      note: f.note ?? undefined,
      payToInstaller: f.payToInstaller,
    });
  } else if (f.delivery !== null && f.installation !== null) {
    opts.push({
      id: "deliveryAndInstallation",
      label: t.delivery,
      price: f.delivery + f.installation,
      note: f.note ?? undefined,
      payToInstaller: f.payToInstaller,
    });
  }
  if (f.delivery !== null) {
    opts.push({ id: "delivery", label: t.deliveryOnly, price: f.delivery, note: f.deliveryNote });
  }
  if (f.pickup !== null) {
    opts.push({ id: "pickup", label: t.pickup, price: f.pickup, note: f.pickupNote });
  }
  if (opts.length === 0) {
    opts.push({ id: "deliveryAndInstallation", label: t.deliveryOnRequest, price: null, note: f.note ?? undefined });
  }
  return opts;
}

export function defaultFulfillment(product: Product): FulfillmentId {
  return fulfillmentOptions(product)[0].id;
}

export interface CartLine {
  item: CartItem;
  product: Product;
  quote: Quote;
  fulfillment: FulfillmentOption;
  /** product + add-ons, times qty */
  itemsTotal: number;
  /** delivery/installation charged online, times qty */
  fulfillmentTotal: number;
  /** delivery/installation paid to the installer on the day */
  payLater: number;
}

export interface CartSummary {
  lines: CartLine[];
  itemsTotal: number;
  fulfillmentTotal: number;
  payLater: number;
  total: number;
  hasOnRequest: boolean;
  count: number;
}

/** The cart, with names and labels in the page's language (the cart itself is shared by both). */
export function summarizeCart(items: CartItem[], locale: Locale = "he", today?: string): CartSummary {
  const lines: CartLine[] = [];
  for (const item of items) {
    const product = getProduct(item.slug, locale);
    if (!product) continue;
    const q = quote(product, item.selections, item.design?.extras, today);
    const options = fulfillmentOptions(product);
    const f = options.find((o) => o.id === item.fulfillment) ?? options[0];
    const fPrice = (f.price ?? 0) * item.qty;
    lines.push({
      item,
      product,
      quote: q,
      fulfillment: f,
      itemsTotal: q.total * item.qty,
      fulfillmentTotal: f.payToInstaller ? 0 : fPrice,
      payLater: f.payToInstaller ? fPrice : 0,
    });
  }
  const itemsTotal = lines.reduce((s, l) => s + l.itemsTotal, 0);
  const fulfillmentTotal = lines.reduce((s, l) => s + l.fulfillmentTotal, 0);
  return {
    lines,
    itemsTotal,
    fulfillmentTotal,
    payLater: lines.reduce((s, l) => s + l.payLater, 0),
    total: itemsTotal + fulfillmentTotal,
    hasOnRequest: lines.some((l) => l.quote.onRequest.length > 0 || l.fulfillment.price === null),
    count: lines.reduce((s, l) => s + l.item.qty, 0),
  };
}
