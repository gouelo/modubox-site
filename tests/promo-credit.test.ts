import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addonsFor, getProduct, products } from "@/lib/catalog";
import { paymentItems, priceCheckout } from "@/lib/checkout";
import { parseCoupons } from "@/lib/coupons";
import { orderRows } from "@/lib/orders";
import { quote, summarizeCart } from "@/lib/pricing";
import { afterDiscount, creditActive, creditRules, israelNow } from "@/lib/promo-credit";
import { configMessage, orderMessage } from "@/lib/whatsapp";
import type { CartItem, Selections } from "@/lib/types";

// The January 2027 add-ons promotion: 35% off every add-on, no cap.
const AT = "2027-01-10T12:00";
const LABEL = "35% הנחה על התוספות";
const customer = { name: "ישראל ישראלי", phone: "0521234567", email: "", city: "חיפה", address: "הרצל 1", notes: "" };

beforeEach(() => {
  creditRules.enabled = true;
});
afterEach(() => {
  creditRules.enabled = false;
});

/** What the customer pays for a product's add-ons. */
const addonsPaid = (slug: string, selections: Selections, at = AT) => {
  const p = getProduct(slug)!;
  return quote(p, selections, [], at).total - p.price;
};

describe("when the promotion runs", () => {
  it("starts Sunday 3.1.2027 at 06:00 and ends 28.1.2027 at 23:59, by the clock in Israel", () => {
    expect(creditActive(israelNow(new Date("2027-01-03T03:59:59Z")))).toBe(false);
    expect(creditActive(israelNow(new Date("2027-01-03T04:00:00Z")))).toBe(true);
    expect(creditActive(israelNow(new Date("2027-01-28T21:59:59Z")))).toBe(true);
    expect(creditActive(israelNow(new Date("2027-01-28T22:00:00Z")))).toBe(false);
  });

  it("leaves no December credit, before or after", () => {
    for (const at of ["2026-12-10T12:00", "2026-12-31T23:59", "2027-01-01T12:00", "2027-01-03T05:59", "2027-01-29T00:00"]) {
      const q = quote(getProduct("modubox-3x2")!, { "shelf-4": 1 }, [], at);
      expect(q.credit, at).toBeNull();
      expect(q.total, at).toBe(7800 + 250);
    }
  });
});

describe("the discount in the price", () => {
  it("rounds each unit's price down to a whole shekel", () => {
    expect(afterDiscount(1190, 35)).toBe(773); // 773.5
    expect(afterDiscount(250, 35)).toBe(162); // 162.5
    expect(afterDiscount(1400, 35)).toBe(910);
    expect(addonsPaid("modubox-3x2", { "sliding-window": 1 })).toBe(773);
    expect(addonsPaid("modubox-3x2", { "sliding-window": 3 })).toBe(3 * 773);
    expect(addonsPaid("modubox-3x2", { "wpc-floor": "teak" })).toBe(468); // 720
  });

  it("covers every paid add-on, each option of it, on every product that takes it", () => {
    let checked = 0;
    for (const p of products) {
      for (const a of addonsFor(p)) {
        const options: [Selections, number | null | undefined][] = a.kind === "choice" ? (a.choices ?? []).filter((c) => c.id !== a.default).map((c) => [{ [a.id]: c.id }, c.price]) : [[{ [a.id]: 1 }, a.price]];
        for (const [sel, price] of options) {
          if (!price) continue;
          expect(addonsPaid(p.slug, sel), `${p.slug} ${JSON.stringify(sel)}`).toBe(afterDiscount(price, 35));
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
  });

  it("has no cap on the number or value of add-ons", () => {
    expect(addonsPaid("modubox-6x3", { "electric-panel": 10, "shelf-4": 6, "sliding-window": 4, "glass-wall+glass": 2, "glass-wall+glass-shutter": 2 })).toBe(10 * 1163 + 6 * 162 + 4 * 773 + 2 * 773 + 2 * 1293);
  });

  it("leaves the products themselves, restroom units and delivery at full price", () => {
    for (const p of products) expect(quote(p, {}, [], AT).total, p.slug).toBe(p.price);
    const items: CartItem[] = [{ id: "a", slug: "modubox-3x2", qty: 1, selections: { "shelf-4": 1 }, fulfillment: "deliveryAndInstallation" }, { id: "b", slug: "toilet-1x1", qty: 1, selections: { "profile-color": "black" }, fulfillment: "deliveryAndInstallation" }];
    const on = summarizeCart(items, "he", AT);
    const off = summarizeCart(items, "he", "2027-01-03T05:59");
    expect(on.fulfillmentTotal).toBe(off.fulfillmentTotal);
    expect(on.payLater).toBe(off.payLater);
    expect(on.lines[1].itemsTotal).toBe(getProduct("toilet-1x1")!.price);
    expect(off.total - on.total).toBe(250 - 162);
  });

  it("puts one discount line on the shed, with list prices left as they are", () => {
    const q = quote(getProduct("modubox-3x2")!, { "sliding-window": 1, "vent-grill": 1 }, [], AT);
    expect(q.lines.find((l) => l.id === "sliding-window")?.total).toBe(1190);
    expect(q.lines.filter((l) => l.credit)).toEqual([{ id: "credit", label: LABEL, qty: 1, unitPrice: -484, total: -484, credit: true }]);
    expect(q.credit).toEqual({ percent: 35, eligible: 1380, used: 484 });
    expect(quote(getProduct("modubox-3x2")!, {}, [], AT).lines.some((l) => l.credit)).toBe(false);
  });

  it("covers the 3D configurator's extra doors too; a price on request stays one", () => {
    const q = quote(getProduct("modubox-3x2")!, {}, [{ id: "extra-door+", label: "דלת נוספת", qty: 2, unitPrice: 1190 }, { id: "cfg-kipp", label: "קיפ", qty: 1, unitPrice: null }], AT);
    expect(q.credit).toMatchObject({ eligible: 2380, used: 2 * 417 });
    expect(q.onRequest).toHaveLength(1);
  });

  it("is off when the builder asks for it off (its first render)", () => {
    const q = quote(getProduct("modubox-3x2")!, { "shelf-4": 1 }, [], AT, { credit: false });
    expect(q.total).toBe(7800 + 250);
    expect(q.credit).toBeNull();
  });

  it("reads in English on the English site", () => {
    expect(quote(getProduct("modubox-3x2", "en")!, { "shelf-4": 1 }, [], AT).lines.find((l) => l.credit)?.label).toBe("35% off add-ons");
  });
});

describe("WhatsApp messages", () => {
  it("put the discount on its own line, in the builder's quote and the cart's order", () => {
    const p = getProduct("modubox-3x2")!;
    const sel = { "sliding-window": 1 };
    expect(configMessage(p, quote(p, sel, [], AT), sel)).toContain(`🎁 ${LABEL}: −417 ₪`);
    const cart = summarizeCart([{ id: "a", slug: "modubox-3x2", qty: 1, selections: sel, fulfillment: "deliveryAndInstallation" }], "he", AT);
    expect(orderMessage(cart)).toContain(`🎁 ${LABEL}: −417 ₪`);
  });
});

describe("the server's checkout agrees", () => {
  const body = {
    locale: "he",
    customer,
    installments: 1,
    items: [
      { slug: "modubox-3x3", qty: 1, selections: { "wpc-floor": "teak" }, fulfillment: "deliveryAndInstallation" },
      { slug: "modubox-3x2", qty: 2, selections: { "sliding-window": 1, "vent-grill": 1, ac: "tornado-12" }, fulfillment: "deliveryAndInstallation" },
    ],
  };
  // off: 1,080 → 702; per shed 1,190 → 773, 190 → 123, 1,400 → 910
  const OFF = 378 + 2 * (417 + 67 + 490);

  it("prices by the clock at both ends, the same as the cart", () => {
    const total = (today: string) => {
      const r = priceCheckout(body, { today });
      if (!r.ok) throw new Error(r.error);
      expect(summarizeCart(body.items.map((x, i) => ({ id: String(i), ...x })) as never, "he", today).total).toBe(r.order.total);
      return r.order.total;
    };
    const full = total("2027-01-03T05:59");
    expect(total("2027-01-03T06:00")).toBe(full - OFF);
    expect(total("2027-01-28T23:59")).toBe(full - OFF);
    expect(total("2027-01-29T00:00")).toBe(full);
  });

  it("takes no price or discount from the browser", () => {
    const forged = { ...body, total: 1, items: body.items.map((x) => ({ ...x, price: 1, unitPrice: 1, credit: 99999 })) };
    const a = priceCheckout(body, { today: AT });
    const b = priceCheckout(forged, { today: AT });
    if (!a.ok || !b.ok) throw new Error("not priced");
    expect(b.order.total).toBe(a.order.total);
  });

  it("sends Z-Credit the net amount, with the discount in the description, and saves it on the order's lines", () => {
    const r = priceCheckout(body, { today: AT });
    if (!r.ok) throw new Error(r.error);
    const items = paymentItems(r.order);
    expect(items[0].Amount).toBe(9800 + 702);
    expect(items[0].Description).toContain(`${LABEL}: −378 ₪`);
    expect(items.reduce((s, x) => s + x.Amount * x.Quantity, 0)).toBe(r.order.total);
    const rows = orderRows("270110000001", "s", r.order);
    expect(rows.items[0].addons).toContainEqual({ label: LABEL, qty: 1, unitPrice: -378, total: -378, credit: true });
    expect(rows.items[0].unitTotal).toBe(9800 + 702);
  });

  it("takes a coupon off the discounted price", () => {
    const r = priceCheckout({ ...body, coupon: "TEN", items: [{ slug: "modubox-3x2", qty: 1, selections: { "sliding-window": 1 }, fulfillment: "deliveryAndInstallation" }] }, { today: AT, coupons: parseCoupons("TEN=10%") });
    if (!r.ok) throw new Error(r.error);
    expect(r.order.coupon?.amount).toBe(Math.round((7800 + 773) * 0.1));
  });
});
