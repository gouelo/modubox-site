import Script from "next/script";
import { asset } from "@/lib/paths";

/**
 * Gambot's WhatsApp click tracking (public/gambot-wa.js: the script from Gambot, kept as it is).
 * It tags each WhatsApp link the visitor clicks, so Gambot knows which page and source it came from.
 * Loaded like GambotCall: after the page is interactive, and only on the hosts GTM loads on.
 */
export function GambotWa({ hosts }: { hosts: string[] }) {
  return (
    <Script id="gambot-wa" strategy="afterInteractive">
      {`if(${JSON.stringify(hosts)}.indexOf(location.hostname.toLowerCase())>=0){var s=document.createElement('script');s.src=${JSON.stringify(asset("/gambot-wa.js"))};s.async=true;document.body.appendChild(s)}`}
    </Script>
  );
}
