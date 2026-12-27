import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db";
import { builderSteps } from "../src/lib/builder";
import { addonsFor, getProduct, products } from "../src/lib/catalog";
import { paymentItems, priceCheckout } from "../src/lib/checkout";
import { customerOrderEmail, orderEmail } from "../src/lib/notify";
import { getOrder, recordPayment, saveNewOrder } from "../src/lib/orders";
import { defaultSelections, quote } from "../src/lib/pricing";
import { orderProfileTag } from "../src/lib/profile-color";
import { orderMessage, productMessage } from "../src/lib/whatsapp";
import { testDb } from "./db";

const PRICES: Record<string, [price: number, installation: number]> = {
  "toilet-1x1": [4300, 800],
  "toilet-1-6x1": [6600, 1000],
  "toilet-2x1": [6900, 1050],
  "toilet-shower-3x1": [9000, 2000],
};
const slugs = Object.keys(PRICES);
const customer = { name: "רון בדיקה", phone: "052-1234567", email: "a@b.co", city: "חיפה", address: "הרצל 1" };

const priced = (slug: string, color: string) => {
  const r = priceCheckout({ locale: "he", items: [{ slug, qty: 1, selections: { "profile-color": color, "sliding-window": 2 }, fulfillment: "deliveryAndInstallation" }], customer, installments: 1 });
  if (!r.ok) throw new Error(r.error);
  return r.order;
};

let db: Db;
beforeEach(async () => {
  db = await testDb();
});

describe("restroom units: white or black profiles", () => {
  it.each(slugs)("%s keeps its price and installation, in either colour", (slug) => {
    const p = getProduct(slug)!;
    expect([p.price, p.fulfillment.deliveryAndInstallation]).toEqual(PRICES[slug]);
    expect(defaultSelections(p)).toEqual({ "profile-color": "white" });
    for (const c of ["white", "black"]) expect(quote(p, { "profile-color": c }).total).toBe(p.price);
  });

  it.each(slugs)("%s offers the colour and nothing else, with no builder", (slug) => {
    for (const locale of ["he", "en"] as const) {
      const p = getProduct(slug, locale)!;
      expect(addonsFor(p).map((a) => a.id)).toEqual(["profile-color"]);
      expect(p.configurable).toBe(false);
      expect(builderSteps(p).map((s) => s.id)).toEqual(["summary"]);
    }
  });

  it("leaves the guard booth and the Gilboa sheds without it", () => {
    for (const p of products.filter((x) => x.category !== "modubox" && !slugs.includes(x.slug))) expect(addonsFor(p), p.slug).toEqual([]);
  });

  it("charges 9,000 + 2,000 for the restroom and shower unit, and drops add-ons it does not offer", () => {
    const o = priced("toilet-shower-3x1", "black");
    expect(o.total).toBe(11000);
    expect(o.cart.lines[0].item.selections).toEqual({ "profile-color": "black" });
  });

  it.each(slugs)("%s carries the colour to the order, the emails, Z-Credit and WhatsApp", async (slug) => {
    const o = priced(slug, "black");
    expect(orderMessage(o.cart)).toContain("צבע פרופיל: שחור");
    expect(paymentItems(o)[0].Description).toContain("צבע פרופיל: שחור");
    await saveNewOrder(db, "261227000001", "s", o);
    await recordPayment(db, { orderId: "261227000001", total: o.total, sessionId: "s", data: { ReferenceNumber: "R" } });
    const full = (await getOrder(db, "261227000001"))!;
    expect(full.items[0].profileColor).toBe("black");
    expect(orderProfileTag(full.items)).toBe("שחור");
    expect(orderEmail(full, "https://x.test/admin/").text).toContain("צבע פרופיל: שחור");
    expect(customerOrderEmail(full, "https://x.test").text).toContain("צבע פרופיל: שחור");
  });

  it("puts the colour picked on the page in its WhatsApp question", () => {
    expect(productMessage(getProduct("toilet-2x1")!, { "profile-color": "black" })).toContain("צבע פרופיל: שחור");
    expect(productMessage(getProduct("toilet-2x1", "en")!, { "profile-color": "white" })).toContain("Profile colour: White");
    expect(productMessage(getProduct("guard-booth-2x2")!)).not.toContain("צבע פרופיל");
  });
});
