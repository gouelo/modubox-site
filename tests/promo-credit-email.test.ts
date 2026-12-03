import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db";
import { priceCheckout } from "../src/lib/checkout";
import { getOrder, saveNewOrder } from "../src/lib/orders";
import { customerOrderEmail, orderEmail } from "../src/lib/notify";
import { creditRules } from "../src/lib/promo-credit";
import { testDb } from "./db";

// The add-ons credit in the saved order and both order emails.
let db: Db;
const customer = { name: "דנה כהן", phone: "052-1234567", email: "dana@example.com", city: "חיפה", address: "הרצל 1", notes: "" };

beforeEach(async () => {
  creditRules.enabled = true;
  db = await testDb();
});
afterEach(() => {
  creditRules.enabled = false;
});

describe("the add-ons credit in the order emails", () => {
  it("shows 🎁 and the amount taken off, in the seller's and the customer's email", async () => {
    const r = priceCheckout(
      { locale: "he", customer, installments: 1, items: [{ slug: "modubox-3x2", qty: 1, selections: { "sliding-window": 1, "vent-grill": 1 }, fulfillment: "deliveryAndInstallation" }] },
      { today: "2026-12-10T12:00" },
    );
    if (!r.ok) throw new Error(r.error);
    await saveNewOrder(db, "261210000001", "s", r.order);
    const full = (await getOrder(db, "261210000001"))!;
    expect(full.items[0].itemsTotal).toBe(7800 + 380);
    for (const m of [orderEmail(full, "https://x.test/admin"), customerOrderEmail(full, "https://x.test")]) {
      expect(m.text).toContain("🎁 הטבת מבצע דצמבר: −1,000 ₪");
      expect(m.html).toContain("🎁 הטבת מבצע דצמבר: −1,000 ₪");
      expect(m.text).toContain("חלון הזזה כולל רשת");
    }
  });
});
