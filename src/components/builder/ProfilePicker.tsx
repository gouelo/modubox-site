"use client";
import { motion } from "framer-motion";
import { useT } from "@/i18n/client";
import type { Addon } from "@/lib/types";
import { Icon } from "../Icon";
import { PriceTag } from "./AddonControls";

/** White or black profiles, as two big swatches with a little shed in that colour: the builder's first choice, and the only one on a product without a builder (ProductBuyBox). */
export function ProfilePicker({ addon, title, value, onChange }: { addon: Addon; title: string; value: string; onChange: (id: string) => void }) {
  const b = useT().builder;
  return (
    <div className="rounded-3xl bg-white p-4 shadow-soft sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-lg font-extrabold">{title}</p>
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
