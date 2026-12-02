"use client";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { lp } from "@/i18n";
import { useLocale, useT } from "@/i18n/client";
import { builderSteps, chosenIn, profileAddon, type BuilderStep } from "@/lib/builder";
import { useCart } from "@/lib/cart-store";
import { useHydrated } from "@/lib/use-hydrated";
import { addonsFor, plain } from "@/lib/catalog";
import { formatCredit, formatILS } from "@/lib/format";
import { builderVariantQty, defaultFulfillment, defaultSelections, fulfillmentOptions, lineAddonId, quote, variantKey, variantMax, type Quote } from "@/lib/pricing";
import type { Addon, Product, Selections } from "@/lib/types";
import { configMessage, waLink } from "@/lib/whatsapp";
import { AnimatedPrice } from "../AnimatedPrice";
import { Footprint } from "../Footprint";
import { Icon } from "../Icon";
import { ChoiceGroup, ChoiceQtyGroup, PriceTag, QtyCard, ToggleCard } from "./AddonControls";

const ease = [0.16, 1, 0.3, 1] as const;

/**
 * The heart of a product page: a guided builder for the page's own size. The
 * profile colour comes first, above the steps; then doors and windows → power
 * → interior → summary, with a running total and the add-ons carried into the
 * cart.
 */
export function AddonBuilder({ product }: { product: Product }) {
  const steps = useMemo(() => builderSteps(product), [product]);
  const profile = useMemo(() => profileAddon(product), [product]);
  const [selections, setSelections] = useState<Selections>(() => defaultSelections(product));
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [addedAs, setAddedAs] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLOListElement>(null);
  const add = useCart((s) => s.add);
  const locale = useLocale();
  const t = useT();
  const b = t.builder;
  const ils = (n: number) => formatILS(n, locale);
  // steps slide in from the reading direction's "forward" side
  const fwd = locale === "he" ? 1 : -1;

  // the add-ons credit goes by the browser's clock: none in the page as built, so the first render matches it
  const hydrated = useHydrated();
  const q = quote(product, selections, undefined, undefined, { credit: hydrated });
  const extras = q.lines.slice(1).filter((l) => !l.gift && !l.credit).length;
  const added = addedAs === JSON.stringify(selections);
  const delivery = fulfillmentOptions(product)[0];
  const current = steps[step];
  const profileLabel = profile?.choices?.find((c) => c.id === selections[profile.id])?.label;

  // a count of 0 leaves the selections as they were before it (so "added to cart" still matches)
  const set = (id: string, v: number | string) =>
    setSelections((s) => {
      if (v !== 0 || !id.includes("+")) return { ...s, [id]: v };
      const rest = { ...s };
      delete rest[id];
      return rest;
    });
  const goTo = (i: number) => {
    setDir(i > step ? 1 : -1);
    setStep(i);
    setSheet(false);
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: "smooth" });
  };
  const addToCart = () => {
    add(product.slug, selections, defaultFulfillment(product));
    setAddedAs(JSON.stringify(selections));
  };
  // a summary line's id is its add-on's, or "<add-on>+<option>" for a glass wall taken by the unit
  const stepOf = (lineId: string) => steps.findIndex((s) => s.addons.some((a) => a.id === lineAddonId(lineId)));

  // keep the current step's chip in view in the rail, without moving the page
  useEffect(() => {
    const r = rail.current;
    const chip = r?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!r || !chip) return;
    const box = r.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) return;
    chip.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [step]);

  const cta = added ? (
    <Link href={lp(locale, "/cart/")} className="btn-brand w-full py-4 text-base">
      <Icon name="check" /> {b.addedGoToCart}
    </Link>
  ) : (
    <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={addToCart} className="btn-primary w-full py-4 text-base">
      <Icon name="cart" /> {t.common.addToCart}
    </motion.button>
  );

  const panel = (
    <motion.div
      key={current.id}
      custom={dir}
      initial={{ opacity: 0, x: dir * fwd * -36 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: dir * fwd * 36 }}
      transition={{ duration: 0.3, ease }}
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ink text-white" aria-hidden="true">
          <Icon name={current.icon} className="size-5" />
        </span>
        <div>
          <h3 className="font-display text-2xl font-extrabold leading-tight">{current.title}</h3>
          <p className="text-sm text-ink-soft">{current.subtitle}</p>
        </div>
      </div>
      {current.id === "summary" ? (
        <SummaryStep product={product} q={q} selections={selections} profile={profileLabel} goTo={goTo} stepOf={stepOf} cta={cta} />
      ) : (
        <AddonStep step={current} product={product} selections={selections} set={set} giftAddon={q.gift?.choiceAddon?.id} />
      )}
    </motion.div>
  );

  return (
    <section id="build" className="scroll-mt-16 lg:scroll-mt-20" aria-labelledby="build-title">
      <div ref={top} className="scroll-mt-16 lg:scroll-mt-20" />
      <div className="relative overflow-hidden rounded-[2rem] bg-sand p-4 sm:p-6 lg:p-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2 sm:mb-6">
          <div>
            <p className="eyebrow">
              <Icon name="sparkle" className="size-4 text-copper" /> {b.eyebrow}
            </p>
            <h2 id="build-title" className="mt-1 text-[1.9rem] font-extrabold leading-tight sm:text-4xl">
              {b.title}
            </h2>
          </div>
          <p className="flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-bold">
            <Footprint w={product.widthM} d={product.depthM} className="size-5 text-brand-dark" />
            {b.size} <span dir="ltr">{product.sizeLabel}</span>
          </p>
        </div>

        {profile && <ProfilePicker addon={profile} value={String(selections[profile.id] ?? profile.default ?? "")} onChange={(v) => set(profile.id, v)} />}

        <p className="mb-2 mt-6 text-sm font-semibold text-ink-soft" aria-live="polite">
          {b.stepOf(step + 1, steps.length)}
        </p>

        {/* step rail */}
        <ol ref={rail} className="no-scrollbar relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" aria-label={b.steps}>
          {steps.map((s, i) => {
            const n = chosenIn(s, selections);
            const active = i === step;
            const done = i < step;
            return (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={active ? "step" : undefined}
                  className={`relative flex h-11 items-center gap-2 rounded-full px-4 text-sm font-bold transition-colors duration-300 ${active ? "text-white" : done ? "bg-white text-ink" : "bg-white/60 text-ink/75 hover:text-ink"}`}
                >
                  {active && <motion.span layoutId="rail-pill" transition={{ type: "spring", stiffness: 400, damping: 34 }} className="absolute inset-0 rounded-full bg-ink" />}
                  <span className={`relative grid size-5 place-items-center rounded-full text-[11px] ${active ? "bg-white/15" : done ? "bg-brand text-white" : "bg-ink/10"}`}>
                    {done && !active ? <Icon name="check" className="size-3" strokeWidth={3} /> : i + 1}
                  </span>
                  <span className="relative">{s.title}</span>
                  <AnimatePresence>
                    {n > 0 && (
                      <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        exit={{ scale: 0 }}
                        className={`relative grid min-w-5 place-items-center rounded-full px-1 text-[11px] ${active ? "bg-brand-dark text-white" : "bg-brand-tint text-brand-dark"}`}
                      >
                        {n}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-white">
          <motion.div className="h-full rounded-full bg-gradient-to-l from-brand to-glow ltr:bg-gradient-to-r" animate={{ width: `${((step + 1) / steps.length) * 100}%` }} transition={{ duration: 0.6, ease }} />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
          <div className="min-w-0">
            <div className="relative">
              <AnimatePresence mode="wait" custom={dir} initial={false}>
                {panel}
              </AnimatePresence>
            </div>

            <div className="mt-6 flex items-center gap-3">
              {step > 0 && (
                <button type="button" onClick={() => goTo(step - 1)} className="btn-ghost h-12 px-5" aria-label={b.prevStep}>
                  <Icon name="arrow" className="size-4 rotate-180" /> {t.common.back}
                </button>
              )}
              {step < steps.length - 1 ? (
                <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={() => goTo(step + 1)} className="btn-primary h-12 flex-1 sm:flex-none sm:px-8">
                  {step === steps.length - 2 ? b.toSummary : b.next(steps[step + 1].title)} <Icon name="arrow" className="size-4" />
                </motion.button>
              ) : null}
            </div>
          </div>

          {/* desktop: live summary */}
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-3xl bg-ink p-6 text-white shadow-lift">
              <div className="flex items-center gap-3">
                <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-white/10">
                  <Image src={product.images[0]} alt={plain(product.name)} fill sizes="56px" className="object-cover" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm text-white/60">{b.yourShed}</p>
                  <p className="truncate font-bold">{product.name}</p>
                </div>
              </div>
              <Lines q={q} profile={profileLabel} dark onJump={(id) => goTo(stepOf(id))} />
              <div className="mt-4 border-t border-white/15 pt-4">
                <p className="text-sm text-white/60">{t.common.totalInclVat}</p>
                <AnimatedPrice value={q.total} className="font-display text-4xl font-extrabold" />
                {q.onRequest.length > 0 && <p className="mt-1 text-sm text-copper">{b.onRequestCount(q.onRequest.length)}</p>}
                <p className="mt-1 text-xs text-white/60">
                  {delivery.price === null ? b.deliveryOnRequest : delivery.price === 0 ? b.deliveryIncluded : b.deliveryPlus(ils(delivery.price))}
                </p>
              </div>
              <div className="mt-5 grid gap-2">
                {added ? cta : (
                  <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={addToCart} className="btn w-full bg-white py-4 text-base text-ink hover:bg-brand-tint">
                    <Icon name="cart" /> {t.common.addToCart}
                  </motion.button>
                )}
                <a href={waLink(configMessage(product, q, selections))} target="_blank" rel="noopener" className="btn-glass w-full">
                  <Icon name="whatsapp" className="size-5 text-wa" /> {b.sendWhatsapp}
                </a>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* mobile: floating total dock */}
      <div className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        <AnimatePresence>
          {sheet && (
            <>
              <motion.button
                type="button"
                aria-label={b.closeSummary}
                tabIndex={-1}
                className="fixed inset-0 -z-10 bg-night/40 backdrop-blur-[2px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSheet(false)}
              />
              <motion.div
                initial={{ y: 30, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 30, opacity: 0 }}
                transition={{ duration: 0.35, ease }}
                className="mb-2 max-h-[60svh] overflow-y-auto rounded-3xl bg-white p-5 shadow-lift"
              >
                <p className="font-display text-xl font-extrabold">{product.name}</p>
                <Lines q={q} profile={profileLabel} onJump={(id) => goTo(stepOf(id))} />
                <a href={waLink(configMessage(product, q, selections))} target="_blank" rel="noopener" className="btn-wa mt-4 w-full">
                  <Icon name="whatsapp" /> {b.sendWhatsapp}
                </a>
              </motion.div>
            </>
          )}
        </AnimatePresence>
        <div className="mx-auto flex max-w-xl items-center gap-2 rounded-[1.4rem] bg-ink/95 p-2 ps-4 text-white shadow-lift ring-1 ring-white/10 backdrop-blur-md">
          <button type="button" onClick={() => setSheet((v) => !v)} aria-expanded={sheet} className="flex min-w-0 flex-1 items-center gap-2 py-1 text-start">
            <span className="min-w-0">
              <span className="block text-[11px] text-white/60">
                {b.extras(extras)}
                {q.onRequest.length ? b.partOnRequest : ""}
              </span>
              <AnimatedPrice value={q.total} className="text-xl font-black leading-tight" />
            </span>
            <Icon name="chevron" aria-hidden="true" className={`size-4 shrink-0 text-white/60 transition-transform duration-300 ${sheet ? "" : "rotate-180"}`} />
          </button>
          {added ? (
            <Link href={lp(locale, "/cart/")} className="btn-brand h-12 shrink-0 px-5">
              <Icon name="check" /> {t.common.toCart}
            </Link>
          ) : (
            <motion.button type="button" whileTap={{ scale: 0.95 }} onClick={addToCart} className="btn h-12 shrink-0 bg-white px-5 text-ink">
              <Icon name="cart" /> {t.common.addToCart}
            </motion.button>
          )}
        </div>
      </div>
    </section>
  );
}

/** White or black profiles: the first choice, as two big swatches with a little shed in that colour. */
function ProfilePicker({ addon, value, onChange }: { addon: Addon; value: string; onChange: (id: string) => void }) {
  const b = useT().builder;
  return (
    <div className="mt-5 rounded-3xl bg-white p-4 shadow-soft sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-lg font-extrabold">{b.profileQuestion}</p>
        <p className="text-sm text-ink-soft">{addon.description}</p>
      </div>
      <div role="radiogroup" aria-label={addon.name} className="mt-3 grid grid-cols-2 gap-3">
        {(addon.choices ?? []).map((c) => {
          const on = c.id === value;
          return (
            <motion.button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              whileTap={{ scale: 0.97 }}
              onClick={() => onChange(c.id)}
              className={`relative flex flex-col items-center gap-2 rounded-2xl border-2 p-3 transition-colors duration-300 sm:flex-row sm:gap-4 sm:p-4 ${on ? "border-brand bg-brand-tint/60" : "border-line hover:border-ink/30"}`}
            >
              <ShedIcon frame={c.swatch ?? "#1d1f22"} className="h-16 w-20 shrink-0 sm:h-20 sm:w-24" />
              <span className="text-center sm:text-start">
                <span className="block text-lg font-extrabold">{b.profile(c.label)}</span>
                <PriceTag price={c.price} />
              </span>
              {on && (
                <motion.span layoutId="profile-check" transition={{ type: "spring", stiffness: 500, damping: 32 }} className="absolute top-2 end-2 grid size-6 place-items-center rounded-full bg-brand text-white" aria-hidden="true">
                  <Icon name="check" className="size-3.5" strokeWidth={3} />
                </motion.span>
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

/** A Modubox shed, front view: white panels in an aluminium frame of the given colour. */
function ShedIcon({ frame, className = "" }: { frame: string; className?: string }) {
  const light = frame.toLowerCase() > "#888888";
  const edge = light ? "#c9d2d1" : frame;
  return (
    <svg viewBox="0 0 96 76" className={className} aria-hidden="true">
      <rect x="4" y="4" width="88" height="8" rx="1" fill={frame} stroke={edge} />
      <rect x="8" y="12" width="80" height="58" fill={frame} stroke={edge} />
      <rect x="12" y="14" width="22" height="6" fill="#9fc3c7" />
      <rect x="37" y="14" width="22" height="6" fill="#9fc3c7" />
      <rect x="62" y="14" width="22" height="6" fill="#9fc3c7" />
      <rect x="12" y="23" width="22" height="45" fill="#fbfcfc" stroke="#dfe5e4" />
      <rect x="37" y="23" width="22" height="45" fill="#f3f6f6" stroke="#dfe5e4" />
      <rect x="62" y="23" width="22" height="45" fill="#fbfcfc" stroke="#dfe5e4" />
      <rect x="54" y="43" width="2" height="6" rx="1" fill="#5b6466" />
      <rect x="4" y="70" width="88" height="3" rx="1" fill={frame} stroke={edge} />
    </svg>
  );
}

function AddonStep({ step, product, selections, set, giftAddon }: { step: BuilderStep; product: Product; selections: Selections; set: (id: string, v: number | string) => void; giftAddon?: string }) {
  const panel = addonsFor(product).find((a) => a.id === "electric-panel");
  const t = useT();
  const wantsPanel = step.addons.some((a) => a.id === "ac") && selections.ac !== undefined && selections.ac !== "none" && panel && !selections["electric-panel"];
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {step.addons.map((a) => (
        <motion.div key={a.id} layout="position" className={a.kind === "choice" ? "md:col-span-2" : ""}>
          {builderVariantQty(a) ? (
            <ChoiceQtyGroup addon={a} max={variantMax(a)} value={(c) => Number(selections[variantKey(a, c)] ?? 0)} onChange={(c, n) => set(variantKey(a, c), n)} />
          ) : a.kind === "choice" ? (
            <ChoiceGroup addon={a} value={String(selections[a.id] ?? a.default ?? "")} onChange={(v) => set(a.id, v)} gift={giftAddon === a.id} />
          ) : a.kind === "qty" ? (
            <QtyCard addon={a} qty={Number(selections[a.id] ?? 0)} onChange={(v) => set(a.id, v)} />
          ) : (
            <ToggleCard addon={a} on={Number(selections[a.id] ?? 0) > 0} onChange={(on) => set(a.id, on ? 1 : 0)} />
          )}
        </motion.div>
      ))}
      <AnimatePresence>
        {wantsPanel && panel && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden md:col-span-2"
          >
            <div className="flex items-center gap-3 rounded-2xl bg-copper-tint p-3 ring-1 ring-copper/25">
              <Icon name="bolt" className="size-5 shrink-0 text-copper-deep" />
              <p className="flex-1 text-sm font-semibold">{t.builder.acNeedsPower}</p>
              <button type="button" onClick={() => set("electric-panel", 1)} className="btn h-10 shrink-0 bg-ink px-4 text-sm text-white">
                {t.common.add} <PriceTag price={panel.price} className="text-white" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Lines({ q, profile, dark = false, onJump }: { q: Quote; profile?: string; dark?: boolean; onJump: (addonId: string) => void }) {
  const extras = q.lines.slice(1).filter((l) => l.id !== "profile-color" && !l.credit);
  const credit = q.lines.find((l) => l.credit);
  const locale = useLocale();
  const t = useT();
  return (
    <ul className={`mt-4 space-y-1 text-sm ${dark ? "text-white/85" : "text-ink"}`}>
      <li className="flex justify-between gap-3 py-1">
        <span className={dark ? "text-white/60" : "text-ink-soft"}>{t.common.basePrice}</span>
        <span className="font-semibold tabular-nums">{formatILS(q.lines[0].total ?? 0, locale)}</span>
      </li>
      {profile && (
        <li className="flex justify-between gap-3 py-1">
          <span className={dark ? "text-white/60" : "text-ink-soft"}>{t.builder.profiles}</span>
          <span className="font-semibold">{profile}</span>
        </li>
      )}
      <AnimatePresence initial={false}>
        {extras.map((l) => l.gift ? (
          <li key={l.id} className={`flex justify-between gap-3 py-1 font-semibold ${dark ? "text-copper" : "text-copper-deep"}`}>
            <span className="flex items-start gap-1.5"><Icon name="gift" className="mt-0.5 size-4 shrink-0" />{l.label}</span>
            <span className="shrink-0">{t.gift.free}</span>
          </li>
        ) : (
          <motion.li
            key={l.id}
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease }}
            className="overflow-hidden"
          >
            <button type="button" onClick={() => onJump(l.id)} className="flex w-full justify-between gap-3 py-1 text-start hover:underline">
              <span>
                {l.label}
                {l.qty > 1 && <span className={dark ? "text-white/60" : "text-ink-soft"}> ×{l.qty}</span>}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">
                {l.total === null ? <span className={dark ? "text-copper" : "text-copper-deep"}>{t.common.onRequest}</span> : l.total === 0 ? t.common.noExtra : `+${formatILS(l.total, locale)}`}
              </span>
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
      {extras.every((l) => l.gift) && <li className={`py-1 ${dark ? "text-white/60" : "text-ink-soft"}`}>{t.builder.noAddons}</li>}
      {q.credit && (
        <li className={`mt-1 rounded-xl px-3 py-2 ${dark ? "bg-white/10" : "bg-copper-tint"}`}>
          {credit && (
            <span className={`flex justify-between gap-3 font-semibold ${dark ? "text-copper" : "text-copper-deep"}`}>
              <span className="flex items-start gap-1.5"><Icon name="gift" className="mt-0.5 size-4 shrink-0" />{credit.label}</span>
              <span className="shrink-0 tabular-nums">{formatCredit(q.credit.used, locale)}</span>
            </span>
          )}
          <span className={`flex items-start gap-1.5 text-[13px] font-semibold ${credit ? (dark ? "mt-0.5 text-white/75" : "mt-0.5 text-ink-soft") : dark ? "text-copper" : "text-copper-deep"}`} aria-live="polite">
            {!credit && <Icon name="gift" className="mt-0.5 size-4 shrink-0" />}
            {t.credit.left(formatILS(q.credit.left, locale), formatILS(q.credit.amount, locale))}
          </span>
        </li>
      )}
    </ul>
  );
}

function SummaryStep({ product, q, selections, profile, goTo, stepOf, cta }: { product: Product; q: Quote; selections: Selections; profile?: string; goTo: (i: number) => void; stepOf: (id: string) => number; cta: React.ReactNode }) {
  const delivery = fulfillmentOptions(product)[0];
  const locale = useLocale();
  const t = useT();
  const b = t.builder;
  return (
    <div className="overflow-hidden rounded-3xl bg-white shadow-soft">
      <div className="relative h-40 sm:h-52">
        <Image src={product.images[0]} alt={plain(product.name)} fill sizes="(min-width:1024px) 50vw, 100vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/80 to-transparent" aria-hidden="true" />
        <p className="absolute bottom-3 start-4 font-display text-2xl font-extrabold text-white">{product.name}</p>
      </div>
      <div className="p-4 sm:p-6">
        <Lines q={q} profile={profile} onJump={(id) => goTo(stepOf(id))} />
        <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-4">
          <div>
            <p className="text-sm text-ink-soft">{t.common.totalInclVat}</p>
            <AnimatedPrice value={q.total} className="font-display text-4xl font-extrabold" showDelta={false} />
          </div>
          <button type="button" onClick={() => goTo(0)} className="text-sm font-bold text-brand-dark underline underline-offset-4">
            {b.changeAddons}
          </button>
        </div>
        {q.onRequest.length > 0 && (
          <p className="mt-3 rounded-xl bg-copper-tint px-3 py-2 text-sm text-ink ring-1 ring-copper/25">
            <strong className="text-copper-deep">{t.common.priceOnRequest}:</strong> {b.onRequestNote(q.onRequest.map((l) => l.label).join(", "))}
          </p>
        )}
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-soft">
          <Icon name="truck" className="size-4 shrink-0 text-brand-dark" />
          {delivery.price === null ? b.deliveryOnRequest : delivery.price === 0 ? b.deliveryIncluded : b.deliverySummary(formatILS(delivery.price, locale))}
        </p>
        <a href={waLink(configMessage(product, q, selections))} target="_blank" rel="noopener" className="btn-wa mt-4 w-full">
          <Icon name="whatsapp" /> {b.sendWhatsapp}
        </a>
        <div className="mt-3">{cta}</div>
      </div>
    </div>
  );
}
