import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getProduct, productsIn } from "@/lib/catalog";
import { paymentItems, priceCheckout } from "@/lib/checkout";
import { orderRows } from "@/lib/orders";
import { quote, summarizeCart } from "@/lib/pricing";
import { creditActive, creditFor, creditRules, israelNow } from "@/lib/promo-credit";
import { configMessage, orderMessage } from "@/lib/whatsapp";
import type { Selections } from "@/lib/types";

// The December 2026 add-ons credit: ₪1,000 per Modubox shed on the promotion's add-ons.
const AT = "2026-12-10T12:00";
const customer = { name: "ישראל ישראלי", phone: "0521234567", email: "", city: "חיפה", address: "הרצל 1", notes: "" };

beforeEach(() => {
  creditRules.enabled = true;
});
afterEach(() => {
  creditRules.enabled = false;
});

/** What the customer pays for a shed's add-ons with the credit. */
const addonsPaid = (slug: string, selections: Selections) => {
  const p = getProduct(slug)!;
  return quote(p, selections, [], AT).total - p.price;
};

describe("when the credit runs", () => {
  it("starts Sunday 6.12.2026 at 06:00 and ends 31.12.2026 at 23:59, Israel time", () => {
    expect(creditActive("2026-12-05T23:59")).toBe(false);
    expect(creditActive("2026-12-06T05:59")).toBe(false);
    expect(creditActive("2026-12-06T06:00")).toBe(true);
    expect(creditActive("2026-12-31T23:59")).toBe(true);
    expect(creditActive("2027-01-01T00:00")).toBe(false);
    creditRules.enabled = false;
    expect(creditActive(AT)).toBe(false);
  });

  it("reads the clock in Israel, wherever the server runs", () => {
    expect(israelNow(new Date("2026-12-06T03:59:00Z"))).toBe("2026-12-06T05:59");
    expect(israelNow(new Date("2026-12-06T04:00:00Z"))).toBe("2026-12-06T06:00");
    expect(israelNow(new Date("2026-12-31T21:59:30Z"))).toBe("2026-12-31T23:59");
    expect(creditActive(israelNow(new Date("2026-12-31T22:00:00Z")))).toBe(false);
    // the November gift promotion is over by then: the two never meet
    expect(creditActive("2026-12-03T12:00")).toBe(false);
  });

  it("is on every Modubox shed, and on nothing else", () => {
    const sheds = productsIn("modubox");
    expect(sheds).toHaveLength(18);
    for (const p of sheds) expect(creditFor(p, AT), p.slug).toBe(1000);
    for (const slug of ["toilet-1x1", "toilet-shower-3x1", "guard-booth-2x2", "gilboa-xl", "gilboa-s"]) {
      expect(creditFor(getProduct(slug)!, AT), slug).toBe(0);
    }
  });
});

describe("the credit in the price", () => {
  it("matches Yoel's examples", () => {
    expect(addonsPaid("modubox-3x2", { "shelf-4": 3, "vent-grill": 1 })).toBe(0); // 940
    expect(addonsPaid("modubox-3x2", { "wpc-floor": "teak", "shelf-4": 1 })).toBe(0); // 720 + 250
    expect(addonsPaid("modubox-3x2", { "sliding-window": 1, "vent-grill": 1 })).toBe(380); // 1,380
    expect(addonsPaid("modubox-3x2", { "sliding-window": 2 })).toBe(1380); // 2,380
    expect(addonsPaid("modubox-3x3", { "wpc-floor": "grey" })).toBe(80); // 1,080
    expect(addonsPaid("modubox-6x3", { "wpc-floor": "light" })).toBe(1160); // 2,160
    expect(addonsPaid("modubox-3x2", { "shelf-5": 3 })).toBe(0);
    expect(addonsPaid("modubox-3x2", { "vent-grill": 5 })).toBe(0);
  });

  it("covers each promotion add-on at its list price", () => {
    const p = getProduct("modubox-4x3")!;
    const cases: [Selections, number][] = [
      [{ "extra-door": 1 }, 1190],
      [{ "double-door": 1 }, 1190],
      [{ "glass-wall": "glass" }, 1190],
      [{ "glass-wall": "glass-shutter" }, 1990],
      [{ "glass-wall+glass": 2 }, 2380],
      [{ "electric-panel": 1 }, 1790],
    ];
    for (const [sel, list] of cases) {
      const q = quote(p, sel, [], AT);
      expect(q.credit, JSON.stringify(sel)).toMatchObject({ amount: 1000, eligible: list, used: 1000, left: 0 });
      expect(q.total, JSON.stringify(sel)).toBe(p.price + list - 1000);
    }
  });

  it("puts one discount line on the shed, with list prices left as they are", () => {
    const p = getProduct("modubox-3x2")!;
    const q = quote(p, { "sliding-window": 1, "vent-grill": 1 }, [], AT);
    expect(q.lines.find((l) => l.id === "sliding-window")?.total).toBe(1190);
    expect(q.lines.filter((l) => l.credit)).toEqual([{ id: "credit", label: "הטבת מבצע דצמבר", qty: 1, unitPrice: -1000, total: -1000, credit: true }]);
    expect(q.credit).toMatchObject({ used: 1000, left: 0 });
  });

  it("shows what is left of the credit, and no line before anything is chosen", () => {
    const p = getProduct("modubox-3x2")!;
    expect(quote(p, {}, [], AT).credit).toEqual({ amount: 1000, eligible: 0, used: 0, left: 1000 });
    expect(quote(p, {}, [], AT).lines.some((l) => l.credit)).toBe(false);
    expect(quote(p, { "shelf-4": 2 }, [], AT).credit).toMatchObject({ used: 500, left: 500 });
  });

  it("never uses the credit on other add-ons (the air conditioner), which stay at full price", () => {
    const p = getProduct("modubox-3x2")!;
    const q = quote(p, { ac: "tornado-12", "shelf-4": 1 }, [], AT);
    expect(q.credit).toMatchObject({ eligible: 250, used: 250 });
    expect(q.total).toBe(p.price + 1400);
    expect(quote(p, { ac: "tornado-12" }, [], AT).total).toBe(p.price + 1400);
  });

  it("covers the 3D configurator's extra doors and glass walls too", () => {
    const p = getProduct("modubox-3x2")!;
    const q = quote(p, {}, [{ id: "extra-door+", label: "דלת נוספת", qty: 1, unitPrice: 1190 }, { id: "cfg-kipp", label: "קיפ", qty: 1, unitPrice: null }], AT);
    expect(q.credit).toMatchObject({ eligible: 1190, used: 1000 });
  });

  it("is off outside its days, and when the builder asks for it off", () => {
    const p = getProduct("modubox-3x2")!;
    expect(quote(p, { "shelf-4": 1 }, [], "2026-12-05T20:00").total).toBe(p.price + 250);
    expect(quote(p, { "shelf-4": 1 }, [], AT, { credit: false }).total).toBe(p.price + 250);
    expect(quote(p, { "shelf-4": 1 }, [], AT, { credit: false }).credit).toBeNull();
  });

  it("gives one credit per shed: two sheds, two credits, each on its own add-ons", () => {
    const cart = summarizeCart([
      { id: "a", slug: "modubox-3x2", qty: 2, selections: { "sliding-window": 2 }, fulfillment: "deliveryAndInstallation" },
      { id: "b", slug: "modubox-2x2", qty: 1, selections: { "shelf-4": 1 }, fulfillment: "deliveryAndInstallation" },
    ], "he", AT);
    expect(cart.lines[0].itemsTotal).toBe(2 * (7800 + 2380 - 1000));
    expect(cart.lines[1].itemsTotal).toBe(5990);
  });

  it("reads in English on the English site", () => {
    const p = getProduct("modubox-3x2", "en")!;
    expect(quote(p, { "shelf-4": 1 }, [], AT).lines.find((l) => l.credit)?.label).toBe("December offer credit");
  });
});

describe("WhatsApp messages", () => {
  it("puts the credit on its own line in the builder's quote, and takes it off the total", () => {
    const p = getProduct("modubox-3x2")!;
    const sel = { "sliding-window": 1, "vent-grill": 1 };
    const m = configMessage(p, quote(p, sel, [], AT), sel);
    expect(m).toContain("• חלון הזזה כולל רשת – 1,190 ₪");
    expect(m).toContain("🎁 הטבת מבצע דצמבר: −1,000 ₪");
    expect(m).toContain(`${(7800 + 380 + (p.fulfillment.deliveryAndInstallation ?? 0)).toLocaleString("he-IL")} ₪`);
  });

  it("shows the credit in the cart's WhatsApp order", () => {
    const cart = summarizeCart([{ id: "a", slug: "modubox-3x2", qty: 1, selections: { "shelf-4": 3, "vent-grill": 1 }, fulfillment: "deliveryAndInstallation" }], "he", AT);
    const m = orderMessage(cart);
    expect(m).toContain("🎁 הטבת מבצע דצמבר: −940 ₪");
    expect(m).toContain("1. מחסן");
    expect(m).toContain("7,800 ₪");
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

  it("charges the credit's price, the same as the cart", () => {
    const r = priceCheckout(body, { today: AT });
    if (!r.ok) throw new Error(r.error);
    const p33 = getProduct("modubox-3x3")!;
    const p32 = getProduct("modubox-3x2")!;
    const delivery = (p33.fulfillment.deliveryAndInstallation ?? 0) + (p32.fulfillment.deliveryAndInstallation ?? 0) * 2;
    expect(r.order.total).toBe(9800 + 80 + 2 * (7800 + 380 + 1400) + delivery);
    const client = summarizeCart(body.items.map((x, i) => ({ id: String(i), ...x })) as never, "he", AT);
    expect(client.total).toBe(r.order.total);
  });

  it("prices by the clock: no credit before 6.12 06:00", () => {
    const before = priceCheckout(body, { today: "2026-12-06T05:59" });
    const after = priceCheckout(body, { today: "2026-12-06T06:00" });
    if (!before.ok || !after.ok) throw new Error("not priced");
    expect(before.order.total - after.order.total).toBe(1000 + 2 * 1000);
  });

  it("sends Z-Credit the net amount, with the credit in the description, and saves it on the order's lines", () => {
    const r = priceCheckout(body, { today: AT });
    if (!r.ok) throw new Error(r.error);
    const items = paymentItems(r.order);
    const shed = items.filter((x) => !x.Name.startsWith("הובלה"));
    expect(shed[0].Amount).toBe(9800 + 80);
    expect(shed[0].Description).toContain("הטבת מבצע דצמבר: −1,000 ₪");
    expect(shed[1].Amount).toBe(7800 + 380 + 1400);
    expect(items.reduce((s, x) => s + x.Amount * x.Quantity, 0)).toBe(r.order.total);
    const rows = orderRows("261210000001", "s", r.order);
    expect(rows.items[0].addons).toContainEqual({ label: "הטבת מבצע דצמבר", qty: 1, unitPrice: -1000, total: -1000, credit: true });
    expect(rows.items[0].unitTotal).toBe(9880);
  });
});
