import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db";
import { priceCheckout } from "../src/lib/checkout";
import { getOrder, saveNewOrder } from "../src/lib/orders";
import { customerOrderEmail, orderEmail } from "../src/lib/notify";
import { creditRules } from "../src/lib/promo-credit";
import { testDb } from "./db";

// The add-ons promotion in the saved order and both order emails.
let db: Db;
const customer = { name: "דנה כהן", phone: "052-1234567", email: "dana@example.com", city: "חיפה", address: "הרצל 1", notes: "" };

beforeEach(async () => {
  creditRules.enabled = true;
  db = await testDb();
});
afterEach(() => {
  creditRules.enabled = false;
});

describe("the add-ons promotion in the order emails", () => {
  it("shows 🎁 and the amount taken off, in the seller's and the customer's email", async () => {
    const r = priceCheckout(
      { locale: "he", customer, installments: 1, items: [{ slug: "modubox-3x2", qty: 1, selections: { "sliding-window": 1, "vent-grill": 1 }, fulfillment: "deliveryAndInstallation" }] },
      { today: "2027-01-10T12:00" },
    );
    if (!r.ok) throw new Error(r.error);
    await saveNewOrder(db, "261210000001", "s", r.order);
    const full = (await getOrder(db, "261210000001"))!;
    expect(full.items[0].itemsTotal).toBe(7800 + 773 + 123);
    for (const m of [orderEmail(full, "https://x.test/admin"), customerOrderEmail(full, "https://x.test")]) {
      expect(m.text).toContain("🎁 35% הנחה על התוספות: −484 ₪");
      expect(m.html).toContain("🎁 35% הנחה על התוספות: −484 ₪");
      expect(m.text).toContain("חלון הזזה כולל רשת");
    }
  });

  it("keeps December 2026's credit on the orders that used it", async () => {
    const r = priceCheckout(
      { locale: "he", customer, installments: 1, items: [{ slug: "modubox-3x2", qty: 1, selections: { "sliding-window": 1 }, fulfillment: "deliveryAndInstallation" }] },
      { today: "2026-12-10T12:00" },
    );
    if (!r.ok) throw new Error(r.error);
    await saveNewOrder(db, "261210000002", "s", r.order);
    const full = (await getOrder(db, "261210000002"))!;
    // as December's checkout saved it
    full.items[0].addons = [...full.items[0].addons, { label: "הטבת מבצע דצמבר", qty: 1, unitPrice: -1000, total: -1000, credit: true }];
    for (const m of [orderEmail(full, "https://x.test/admin"), customerOrderEmail(full, "https://x.test")]) {
      expect(m.text).toContain("🎁 הטבת מבצע דצמבר: −1,000 ₪");
      expect(m.text).not.toContain("35%");
    }
  });
});
