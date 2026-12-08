"use client";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useT } from "@/i18n/client";
import { site } from "@/lib/catalog";

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "elevenlabs-convai": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        "agent-id": string;
        placement?: string;
        "start-collapsed"?: string;
        "mobile-fullscreen"?: string;
      };
    }
  }
}

const DISMISSED = "modubox:agent-dismissed";
const noop = () => () => {};
const wasDismissed = () => {
  try {
    return !!sessionStorage.getItem(DISMISSED);
  } catch {
    return false; // storage blocked: show it
  }
};

/**
 * Yoel's ElevenLabs agent (site.json → elevenlabsAgentId): a floating bubble on every page
 * to chat with, by text or by voice. ElevenLabs' own embed, loaded once the page is idle.
 * It sits on the side of the call and WhatsApp buttons, above them (globals.css), and above the
 * cookie banner while that is open. Its look, language and allowed domains are set in ElevenLabs.
 * On phones (under 768px, the widget's own line) it starts as a small round button, and an open
 * conversation is a panel above it, not the full screen, so the site and the button that closes
 * it stay in view; its own ✕ shrinks the open bubble back. A label by it says it is a digital agent;
 * the label's ✕ hides the agent for the session.
 */
export function ElevenLabsAgent() {
  const [dismissed, setDismissed] = useState(false);
  const dismissedBefore = useSyncExternalStore(noop, wasDismissed, () => false);
  if (!site.elevenlabsAgentId || dismissed || dismissedBefore) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISSED, "1");
    } catch {
      /* fine: hidden until the next page load */
    }
    document.getElementById("main")?.focus({ preventScroll: true });
  };
  return <Agent agent={site.elevenlabsAgentId} onDismiss={dismiss} />;
}

function Agent({ agent, onDismiss }: { agent: string; onDismiss: () => void }) {
  const pathname = usePathname() ?? "";
  const ref = useRef<HTMLElement>(null);
  const t = useT().agent;
  const [touched, setTouched] = useState(false);
  const [at, setAt] = useState<CSSProperties | null>(null);

  // while the cookie banner is open, the bubble moves up above it
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let banner: Element | null = null;
    const place = () => {
      const r = banner?.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(host).getPropertyValue("--el-overlay-padding")) || 0;
      if (r && r.height) host.style.setProperty("--convai-banner", `${Math.ceil(window.innerHeight - r.top + 36 - pad)}px`);
      else host.style.removeProperty("--convai-banner");
    };
    const size = new ResizeObserver(place);
    const find = () => {
      const now = document.querySelector("[data-cookie-banner]");
      if (now === banner) return;
      if (banner) size.unobserve(banner);
      banner = now;
      if (banner) size.observe(banner);
      place();
    };
    const dom = new MutationObserver(find);
    dom.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", place);
    find();
    return () => {
      dom.disconnect();
      size.disconnect();
      window.removeEventListener("resize", place);
    };
  }, []);

  // the widget's "Powered by ElevenAgents" line is 10px text at 30% opacity, right on the page (contrast ~2:1):
  // full opacity on a white chip instead, so it reads on any background (WCAG 1.4.3)
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let gone = false;
    customElements.whenDefined("elevenlabs-convai").then(() => {
      const root = host.shadowRoot;
      if (gone || !root || typeof CSSStyleSheet === "undefined") return;
      const sheet = new CSSStyleSheet();
      sheet.replaceSync("p.whitespace-nowrap:has(> .opacity-30){background:#fff;color:#46575b;border-radius:9999px}p.whitespace-nowrap > .opacity-30{opacity:1}");
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    });
    return () => {
      gone = true;
    };
  }, []);

  // on phones the widget's own ✕ on its open bubble shrinks it back to the small round button
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const phone = window.matchMedia("(max-width: 767.98px)");
    const set = () => (phone.matches ? host.setAttribute("dismissible", "true") : host.removeAttribute("dismissible"));
    set();
    phone.addEventListener("change", set);
    return () => phone.removeEventListener("change", set);
  }, []);

  // the label goes by the widget's bubble, wherever it is now: beside the small round button
  // (phones), above the wider one; once the visitor has used the widget it is not needed
  useEffect(() => {
    const host = ref.current;
    if (!host || touched) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      const shown = [...(host.shadowRoot?.querySelectorAll<HTMLElement>(".launcher, button.rounded-full.w-12") ?? [])]
        .map((el) => el.getBoundingClientRect())
        .find((r) => r.width && r.height);
      if (!shown) return setAt(null);
      const vw = document.documentElement.clientWidth;
      const left = shown.left + shown.width / 2 < vw / 2;
      const side: CSSProperties = left ? { left: shown.left } : { right: vw - shown.right };
      if (shown.width <= 72)
        setAt(left
          ? { left: shown.right + 8, top: shown.top + shown.height / 2, maxWidth: vw - shown.right - 24 }
          : { right: vw - shown.left + 8, top: shown.top + shown.height / 2, maxWidth: shown.left - 24 });
      else setAt({ ...side, bottom: window.innerHeight - shown.top + 8, maxWidth: vw - 32 });
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    const touch = () => setTouched(true);
    const seen = new MutationObserver(soon);
    let root: ShadowRoot | null = null;
    const watch = () => {
      if (root || !host.shadowRoot) return;
      root = host.shadowRoot;
      seen.observe(root, { childList: true, subtree: true, attributes: true });
      root.addEventListener("transitionend", soon);
      soon();
    };
    seen.observe(host, { attributes: true });
    const ready = new MutationObserver(() => (watch(), soon()));
    ready.observe(host, { attributes: true, childList: true });
    customElements.whenDefined("elevenlabs-convai").then(() => setTimeout(watch, 0));
    host.addEventListener("pointerdown", touch);
    host.addEventListener("keydown", touch);
    window.addEventListener("resize", soon);
    watch();
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      ready.disconnect();
      root?.removeEventListener("transitionend", soon);
      host.removeEventListener("pointerdown", touch);
      host.removeEventListener("keydown", touch);
      window.removeEventListener("resize", soon);
    };
  }, [touched]);

  const open = () => {
    setTouched(true);
    document.dispatchEvent(new CustomEvent("elevenlabs-agent:expand", { detail: { action: "expand" } }));
  };

  // the call button stands alone, higher, where WhatsApp is hidden (as in CallFab)
  const alone = /^(\/en)?\/(product|cart|checkout)/.test(pathname);
  return (
    <>
      {/* "bottom-right" is the inline end, as the widget follows the page's direction: left in Hebrew, right in English */}
      {/* start-collapsed / mobile-fullscreen act on phones only (the widget's own 768px line) */}
      <elevenlabs-convai
        ref={ref}
        agent-id={agent}
        placement="bottom-right"
        start-collapsed="mobile"
        mobile-fullscreen="false"
        data-place={alone ? "alone" : undefined}
      />
      {at && !touched && (
        <div
          data-agent-label
          style={at}
          className={`fixed z-50 flex items-center rounded-2xl border border-line bg-white shadow-soft ${"top" in at ? "-translate-y-1/2" : ""}`}
        >
          <button type="button" onClick={open} className="min-w-0 py-1.5 ps-3 pe-1 text-start text-[13px] font-bold leading-tight text-ink sm:py-2 sm:ps-4 sm:text-sm">
            {t.label}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t.dismiss}
            className="me-1 grid size-7 shrink-0 place-items-center rounded-full text-ink/70 transition hover:bg-ink/5 hover:text-ink"
          >
            <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      )}
      <Script id="elevenlabs-convai" src="https://unpkg.com/@elevenlabs/convai-widget-embed" strategy="lazyOnload" />
    </>
  );
}
