import { createHmac, timingSafeEqual } from "node:crypto";
import { lp } from "@/i18n/config";
import type { Order, OrderItem } from "@/db/schema";
import { discounted, paymentItems, type PaymentItem, type PricedOrder } from "./checkout";
import imageLoader from "./image-loader";
import { zcreditPhone } from "./phone";
import type { Product } from "./types";

/**
 * Z-Credit WebCheckout (the hosted payment page). Server code only (it holds
 * the key): imported by the API routes, never by a page.
 *
 *   1. POST /api/checkout prices the cart from data/ and calls CreateSession;
 *      the browser goes to the SessionUrl it answers (card, Apple Pay, Google Pay).
 *   2. Z-Credit redirects the customer to SuccessUrl (or CancelUrl), and posts
 *      the transaction to CallbackUrl, server to server.
 *   3. The callback asks Z-Credit itself (GetSessionStatus) before it treats
 *      the order as paid: a post to the callback proves nothing by itself.
 *
 * No database: the order number and the amount to charge travel in the
 * callback's address, signed with the WebCheckout key, so the callback knows
 * what it should have been paid without trusting the post.
 *
 * Docs: Z-Credit's WebCheckout API (CreateSession, GetSessionStatus, the
 * callback post data), the same API Shva publishes as "Arena Checkout API":
 * https://developer.shva.co.il/docs/shva-arena-dev-checkout-product/1/overview
 */

export const ZCREDIT_API = "https://pci.zcredit.co.il/webcheckout/api/WebCheckout";

export interface ZCreditConfig {
  key: string;
  terminal: string;
}

/** The terminal's settings from the environment; null when payments aren't set up (the site then offers WhatsApp). */
export function zcreditConfig(env: Record<string, string | undefined> = process.env): ZCreditConfig | null {
  const key = env.ZCREDIT_WEBCHECKOUT_KEY?.trim();
  const terminal = env.ZCREDIT_TERMINAL_NUMBER?.trim();
  return key && terminal ? { key, terminal } : null;
}

/** The signature on an order number and amount, so the callback can trust them. */
export function signOrder(key: string, order: string, total: number): string {
  return createHmac("sha256", key).update(`${order}:${total}`).digest("hex").slice(0, 32);
}

export function verifyOrder(key: string, order: string, total: number, sig: string): boolean {
  const want = Buffer.from(signOrder(key, order, total));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/**
 * The browser's receipt for a session (the success page asks the server with
 * it whether the order was paid). Its own signature, not the callback's.
 */
export function signReceipt(key: string, order: string, total: number, session: string): string {
  return signOrder(key, `receipt:${order}:${session}`, total);
}

export function verifyReceipt(key: string, order: string, total: number, session: string, sig: string): boolean {
  return verifyOrder(key, `receipt:${order}:${session}`, total, sig);
}

/** The CreateSession request body (POST {ZCREDIT_API}/CreateSession). */
export interface CreateSessionRequest {
  Key: string;
  TerminalNumber: string;
  Local: "He" | "En";
  UniqueId: string;
  SuccessUrl: string;
  CancelUrl: string;
  CallbackUrl: string;
  PaymentType: "regular";
  CreateInvoice: boolean;
  AdditionalText: string;
  ShowCart: boolean;
  ThemeColor: string;
  /** all the methods the terminal has (card, Apple Pay, Google Pay); never CreditCardOnly */
  FocusType: "None";
  ApplePayButtonEnabled: boolean;
  GooglePayButtonEnabled: boolean;
  ShowTotalSumInPayButton: boolean;
  Installments: { Type: "none" | "regular"; MinQuantity: number; MaxQuantity: number };
  Customer: { Name: string; PhoneNumber: string; Email: string };
  CartItems: ReturnType<typeof paymentItems>;
}

/** Where Z-Credit sends the customer and the callback, on the site the request came from. */
export function returnUrls(origin: string, order: Pick<PricedOrder, "locale" | "total">, orderId: string, sig: string) {
  const page = (path: string) => `${origin}${lp(order.locale, path)}`;
  const q = new URLSearchParams({ order: orderId });
  return {
    SuccessUrl: `${page("/checkout/success/")}?${q}`,
    CancelUrl: `${page("/checkout/failed/")}?${q}&reason=cancel`,
    // trailing slash: the site redirects /x to /x/, and a redirected post may be lost
    CallbackUrl: `${origin}/api/checkout/callback/?${new URLSearchParams({ order: orderId, total: String(order.total), sig })}`,
  };
}

/**
 * The CreateSession body for a priced order. Regular payments only: one
 * payment is "none"; more are "regular" installments of exactly the number the
 * customer chose (never "credit"). A payment link from the admin
 * (`installmentsUpTo`) lets the customer pick 1 to that many on Z-Credit's page
 * (MinQuantity/MaxQuantity: the range offered, Arena Checkout spec).
 * Apple Pay and Google Pay stay on.
 */
export function buildCreateSession(config: ZCreditConfig, order: PricedOrder, orderId: string, origin: string): CreateSessionRequest {
  const https = origin.startsWith("https://");
  // product photos in Z-Credit's cart, which shows only https images
  const image = (p: Product) => (https && p.images[0] ? origin + imageLoader({ src: p.images[0], width: 480 }) : undefined);
  return sessionRequest(config, order, orderId, origin, order.coupon?.code ?? "", order.coupon?.amount ?? 0, installments(order.installments, order.installmentsUpTo), paymentItems(order, image));
}

/**
 * A new CreateSession body for a manual order already saved, from what it
 * keeps (its customer as now edited, its lines and total): another payment
 * link from the admin when the first failed or the details changed. The
 * customer picks 1 to `upTo` installments, as on a new manual order.
 */
export function buildStoredSession(config: ZCreditConfig, order: Order, items: OrderItem[], upTo: number, origin: string): CreateSessionRequest {
  const locale = order.locale === "en" ? "en" : "he";
  const lines: PaymentItem[] = [];
  for (const it of items) {
    lines.push({ Amount: it.unitTotal, Currency: "ILS", Name: it.productName.slice(0, 100), Description: it.addons.map((x) => x.label + (x.qty > 1 ? ` ×${x.qty}` : "")).join(", ").slice(0, 250), Quantity: it.qty, IsTaxFree: false });
    if (!it.payToInstaller && it.fulfillmentPrice && it.fulfillmentTotal > 0)
      lines.push({ Amount: it.fulfillmentPrice, Currency: "ILS", Name: `${it.fulfillmentLabel} – ${it.productName}`.slice(0, 100), Description: "", Quantity: it.qty, IsTaxFree: false, isDelivery: true });
  }
  const coupon = order.discount > 0 ? { code: order.couponCode ?? "MANUAL", amount: order.discount, delivery: true } : null;
  let cart = (coupon ? discounted(lines, { coupon, locale }) : lines).map(({ isDelivery: _, ...x }) => x);
  // lines that don't add up to what the order charges (an older order's rows): one line for the whole order
  if (!cart.length || cart.some((x) => x.Amount < 0) || cart.reduce((s, x) => s + x.Amount * x.Quantity, 0) !== order.total)
    cart = [{ Amount: order.total, Currency: "ILS", Name: locale === "en" ? `Order ${order.id}` : `הזמנה ${order.id}`, Description: "", Quantity: 1, IsTaxFree: false }];
  const customer = { name: order.customerName, phone: order.customerPhone, email: order.customerEmail ?? "" };
  return sessionRequest(config, { locale, total: order.total, customer }, order.id, origin, order.couponCode ?? "", order.discount, installments(1, upTo), cart);
}

/**
 * The CreateSession body itself. Apple Pay and Google Pay stay on. The phone
 * goes as Z-Credit takes it, digits only (zcreditPhone): "050-1234567" or
 * "+972…" fails the whole session ("Parameter 'Customer PhoneNumber' was send
 * with an invalid value").
 */
function sessionRequest(
  config: ZCreditConfig,
  order: Pick<PricedOrder, "locale" | "total"> & { customer: { name: string; phone: string; email?: string } },
  orderId: string,
  origin: string,
  couponCode: string,
  couponAmount: number,
  plan: CreateSessionRequest["Installments"],
  cart: CreateSessionRequest["CartItems"],
): CreateSessionRequest {
  const c = order.customer;
  // Z-Credit takes only letters and digits here ("-97 Input Error ... non AlphaNumeric
  // characters"): the order number, and the coupon code. The customer is in Customer.
  const note = [`Order ${orderId}`, couponAmount ? `coupon ${couponCode} minus ${couponAmount}` : ""].filter(Boolean).join(" ");
  return {
    Key: config.key,
    TerminalNumber: config.terminal,
    Local: order.locale === "en" ? "En" : "He",
    UniqueId: orderId,
    ...returnUrls(origin, order, orderId, signOrder(config.key, orderId, order.total)),
    PaymentType: "regular",
    CreateInvoice: false,
    AdditionalText: note.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 250),
    ShowCart: true,
    ThemeColor: "029f9f",
    FocusType: "None",
    ApplePayButtonEnabled: true,
    GooglePayButtonEnabled: true,
    ShowTotalSumInPayButton: true,
    Installments: plan,
    Customer: { Name: c.name, PhoneNumber: zcreditPhone(c.phone), Email: c.email ?? "" },
    CartItems: cart,
  };
}

function installments(n: number, upTo?: number): CreateSessionRequest["Installments"] {
  if (upTo !== undefined) return upTo > 1 ? { Type: "regular", MinQuantity: 1, MaxQuantity: upTo } : { Type: "none", MinQuantity: 1, MaxQuantity: 1 };
  return n > 1 ? { Type: "regular", MinQuantity: n, MaxQuantity: n } : { Type: "none", MinQuantity: 1, MaxQuantity: 1 };
}

/** Z-Credit answers some calls inside { HasError, Data: {…} } and some flat. */
function unwrap(json: unknown): Record<string, unknown> {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  return o.Data && typeof o.Data === "object" ? (o.Data as Record<string, unknown>) : o;
}

async function post(endpoint: string, body: unknown, fetcher: typeof fetch): Promise<Record<string, unknown>> {
  const res = await fetcher(`${ZCREDIT_API}/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Accept: "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Z-Credit ${endpoint}: HTTP ${res.status}`);
  return unwrap(await res.json());
}

export type SessionResult =
  | { ok: true; sessionId: string; url: string }
  /** status: Z-Credit's HTTP status (0: no answer); body: its answer, the key redacted, cut short */
  | { ok: false; status: number; code: unknown; message: string; body: string };

/** The key never leaves the server: removed from anything logged or returned. */
export function redact(text: string, key: string): string {
  return key ? text.split(key).join("[KEY]") : text;
}

export async function createSession(request: CreateSessionRequest, fetcher: typeof fetch = fetch): Promise<SessionResult> {
  let status = 0;
  let text = "";
  try {
    const res = await fetcher(`${ZCREDIT_API}/CreateSession`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8", Accept: "application/json" },
      body: JSON.stringify(request),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    status = res.status;
    text = await res.text();
  } catch (e) {
    return { ok: false, status, code: null, message: String(e), body: "" };
  }
  const body = redact(text, request.Key).slice(0, 2000);
  let d: Record<string, unknown> = {};
  try {
    d = unwrap(JSON.parse(text));
  } catch {
    return { ok: false, status, code: null, message: "not JSON", body };
  }
  const url = typeof d.SessionUrl === "string" ? d.SessionUrl : "";
  if (status >= 400 || d.HasError === true || !url.startsWith("https://"))
    return { ok: false, status, code: d.ReturnCode ?? null, message: redact(String(d.ReturnMessage ?? ""), request.Key), body };
  return { ok: true, sessionId: String(d.SessionId ?? ""), url };
}

/** The transaction data Z-Credit posts to the callback (and returns in GetSessionStatus → CallBackJSON). */
export interface CallbackData {
  SessionId?: string;
  ReferenceNumber?: string;
  UniqueID?: string;
  Total?: number | string;
  Currency?: string;
  Installments?: number;
  ApprovalNumber?: string;
  VoucherNumber?: string;
  CardNum?: string;
  CardName?: string;
  CustomerName?: string;
  CustomerPhone?: string;
  CustomerEmail?: string;
  /** 0 = regular charge, 2 = validate (J2), 5 = authorize (J5) */
  J?: number | string;
  /** 0 regular, 1 3DS, 4 Apple Pay, 6 Google Pay */
  PaymentMethod?: number;
  ReturnCode?: number;
}

export type Verification = { paid: true; data: CallbackData } | { paid: false; reason: string };

/**
 * Asks Z-Credit whether a session was paid, and checks that it was paid for
 * this order, in full, as a regular charge. `posted`: the callback's own post,
 * used only when GetSessionStatus has no transaction data yet (see below).
 */
export async function verifyPayment(config: ZCreditConfig, sessionId: string, order: string, total: number, fetcher: typeof fetch = fetch, posted?: CallbackData): Promise<Verification> {
  const s = await post("GetSessionStatus", { Key: config.key, TerminalNumber: config.terminal, SessionId: sessionId }, fetcher);
  return checkSessionStatus(s, order, total, posted);
}

const hasTotal = (d: CallbackData) => d.Total !== undefined && d.Total !== null && d.Total !== "";

/**
 * GetSessionStatus's answer, checked against the order it should have paid.
 * While Z-Credit is still posting the callback, GetSessionStatus already says
 * TransactionSuccess but has no transaction in CallBackJSON yet (live logs:
 * every callback got "paid undefined", while the success page's check of the
 * same session seconds later passed). Then the callback's post is the
 * transaction, and it must name this order and the signed amount.
 */
export function checkSessionStatus(s: Record<string, unknown>, order: string, total: number, posted?: CallbackData): Verification {
  if (s.HasError === true) return { paid: false, reason: `GetSessionStatus error ${s.ReturnCode}: ${s.ReturnMessage}` };
  if (s.TransactionSuccess !== true) return { paid: false, reason: `not paid (result ${s.TransactionResultCode ?? "?"})` };
  let data: CallbackData = {};
  try {
    data = typeof s.CallBackJSON === "string" && s.CallBackJSON ? JSON.parse(s.CallBackJSON) : {};
  } catch {
    return { paid: false, reason: "CallBackJSON is not JSON" };
  }
  if (!hasTotal(data) && posted) {
    if (!hasTotal(posted)) return { paid: false, reason: "no Total in CallBackJSON or in the callback post" };
    if (posted.UniqueID === undefined || posted.UniqueID === null) return { paid: false, reason: "the callback post has no UniqueID" };
    data = posted;
  }
  if (data.UniqueID !== undefined && String(data.UniqueID) !== order) return { paid: false, reason: `paid for order ${data.UniqueID}, not ${order}` };
  if (Number(data.Total) !== total) return { paid: false, reason: `paid ${data.Total}, expected ${total}` };
  if (data.J !== undefined && Number(data.J) !== 0) return { paid: false, reason: `not a regular charge (J=${data.J})` };
  return { paid: true, data };
}
