import { giftRules } from "@/lib/promo-gifts";
import { creditRules } from "@/lib/promo-credit";

// The promotion's gifts depend on today's date; the tests price without them
// unless they turn them on (tests/promo-gifts.test.ts).
giftRules.enabled = false;

// The add-ons credit goes by the clock too; off unless a test turns it on (tests/promo-credit.test.ts).
creditRules.enabled = false;
