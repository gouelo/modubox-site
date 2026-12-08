"use client";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { site } from "@/lib/catalog";

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "elevenlabs-convai": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        "agent-id": string;
        placement?: string;
      };
    }
  }
}

/**
 * Yoel's ElevenLabs agent (site.json → elevenlabsAgentId): a floating bubble on every page
 * to chat with, by text or by voice. ElevenLabs' own embed, loaded once the page is idle.
 * It sits on the side of the call and WhatsApp buttons, above them (globals.css), and above the
 * cookie banner while that is open. Its look, language and allowed domains are set in ElevenLabs.
 */
export function ElevenLabsAgent() {
  const pathname = usePathname() ?? "";
  const ref = useRef<HTMLElement>(null);
  const agent = site.elevenlabsAgentId;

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

  if (!agent) return null;
  // the call button stands alone, higher, where WhatsApp is hidden (as in CallFab)
  const alone = /^(\/en)?\/(product|cart|checkout)/.test(pathname);
  return (
    <>
      {/* "bottom-right" is the inline end, as the widget follows the page's direction: left in Hebrew, right in English */}
      <elevenlabs-convai ref={ref} agent-id={agent} placement="bottom-right" data-place={alone ? "alone" : undefined} />
      <Script id="elevenlabs-convai" src="https://unpkg.com/@elevenlabs/convai-widget-embed" strategy="lazyOnload" />
    </>
  );
}
