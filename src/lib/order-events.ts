import { getDb } from "@/db";
import { newOrderId, type PricedOrder } from "./checkout";
import { customerEmailConfig, customerOrderEmail, emailConfig, orderAlertEmail, orderEmail, sendEmail, type OrderAlert } from "./notify";
import { dropUnpaidOrder, notifyPaidOrder, recordPayment, saveNewOrder, setOrderSession, type FullOrder, type Payment } from "./orders";

/**
 * What the checkout routes do with orders, in one place: save the new order,
 * and on a verified payment mark it paid and email the business. Without a
 * database (DATABASE_URL) they do nothing, and orders stay only in the logs.
 */

/** Tries to save a new order: 3 tries, each with a new order number (a number already used, deleted orders too, is never reused). */
export const SAVE_TRIES = 3;

/**
 * POST /api/checkout, before the payment page: the customer goes to pay only
 * once the order is saved. Answers its order number, or null when it couldn't
 * be saved (the business is emailed, and the customer is stopped). Without a
 * database (DATABASE_URL) the order stays only in the logs, as before.
 */
export async function saveOrderBeforePayment(order: PricedOrder, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<string | null> {
  const db = getDb();
  if (!db) return newOrderId();
  let error = "";
  for (let i = 0; i < SAVE_TRIES; i++) {
    const orderId = newOrderId();
    try {
      await saveNewOrder(db, orderId, "", order);
      return orderId;
    } catch (e) {
      error = String(e);
      console.error("[orders] saving the new order failed", { orderId, try: i + 1, error });
      if (i < SAVE_TRIES - 1) await wait(300);
    }
  }
  await alertBusiness({ kind: "not_saved", orderId: "(לא נשמרה)", total: order.total, customer: order.customer, error });
  return null;
}

/** The payment page made for a saved order; if this fails the payment still records it (by order number). */
export async function attachSession(orderId: string, sessionId: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  await setOrderSession(db, orderId, sessionId).catch((e) => console.error("[orders] saving the session failed", { orderId, sessionId, error: String(e) }));
}

/** The payment page couldn't be made: the saved order goes, as the customer never reached payment. */
export async function dropOrder(orderId: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  await dropUnpaidOrder(db, orderId).catch((e) => console.error("[orders] removing the unpaid order failed", { orderId, error: String(e) }));
}

/** An email to the business about an order the database failed on, straight through Resend: never throws. */
export async function alertBusiness(a: OrderAlert): Promise<void> {
  const email = emailConfig();
  if (!email) {
    console.error("[orders] ALERT not emailed: RESEND_API_KEY or ORDER_EMAIL_TO is missing", { kind: a.kind, orderId: a.orderId, total: a.total, error: a.error });
    return;
  }
  try {
    const id = await sendEmail(email, orderAlertEmail(a));
    console.info("[orders] alert email sent", { kind: a.kind, orderId: a.orderId, resendId: id });
  } catch (e) {
    console.error("[orders] ALERT email failed", { kind: a.kind, orderId: a.orderId, total: a.total, error: a.error, emailError: String(e) });
  }
}

/**
 * A verified payment (the callback, or the success page's check). Throws when
 * the database fails, so the callback answers an error and Z-Credit posts it again.
 */
export async function orderPaid(p: Payment, origin: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  let recorded: Awaited<ReturnType<typeof recordPayment>>;
  try {
    recorded = await recordPayment(db, p);
  } catch (e) {
    // paid, but not in the database: the business hears of it anyway
    const d = p.data;
    await alertBusiness({
      kind: "paid_not_recorded",
      orderId: p.orderId,
      total: p.total,
      customer: { name: d.CustomerName, phone: d.CustomerPhone, email: d.CustomerEmail },
      error: String(e),
      details: [
        ["Z-Credit session", p.sessionId],
        ["אסמכתה", d.ReferenceNumber ? String(d.ReferenceNumber) : ""],
        ["מספר אישור", d.ApprovalNumber ? String(d.ApprovalNumber) : ""],
      ],
    });
    throw e;
  }
  const { newlyPaid, deleted } = recorded;
  if (deleted) {
    console.warn("[orders] payment for an order deleted in the admin: acknowledged, not recreated", { orderId: p.orderId, total: p.total });
    return;
  }
  if (newlyPaid) console.info("[orders] order marked paid", { orderId: p.orderId });
  const email = emailConfig();
  if (!email && !process.env.RESEND_API_KEY?.trim()) return;
  await notifyPaidOrder(db, p.orderId, async (full) => {
    const sent: string[] = [];
    // the business first: if it fails, the claim is released and both go on the next try
    if (email) {
      const msg = orderEmail(full, `${origin}/admin/orders/${encodeURIComponent(p.orderId)}/`);
      const id = await sendEmail(email, { ...msg, replyTo: full.order.customerEmail ?? undefined });
      console.info("[orders] business email sent", { orderId: p.orderId, to: email.to, from: email.from, resendId: id });
      sent.push(`נשלח מייל לעסק על ההזמנה (אל ${email.to.join(", ")})`);
    } else {
      // never silent: the order's history and the logs say why the business wasn't emailed
      console.warn("[orders] business email skipped: ORDER_EMAIL_TO is missing or invalid", { orderId: p.orderId });
      sent.push("לא נשלח מייל לעסק: ORDER_EMAIL_TO לא מוגדר ב־Vercel");
    }
    const customer = await sendCustomerEmail(full, origin);
    if (customer) sent.push(`נשלח מייל אישור הזמנה ללקוח (אל ${customer})`);
    return sent;
  });
}

/** The customer's confirmation, answering the address it went to: never throws, so it never holds up the callback or resends the business email. */
async function sendCustomerEmail(full: FullOrder, origin: string): Promise<string | null> {
  const c = customerEmailConfig(full);
  if (!c.ok) {
    console.info("[orders] customer email skipped", { orderId: full.order.id, reason: c.reason });
    return null;
  }
  try {
    const id = await sendEmail(c.config, { ...customerOrderEmail(full, origin), replyTo: c.replyTo });
    console.info("[orders] customer email sent", { orderId: full.order.id, resendId: id });
    return c.config.to[0];
  } catch (e) {
    console.error("[orders] customer email failed", { orderId: full.order.id, error: String(e) });
    return null;
  }
}
