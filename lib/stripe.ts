import "server-only";
import Stripe from "stripe";

/**
 * Billing period end for API version 2025-12-15.clover and later lives on each
 * subscription item. Older webhook payloads still put it on the subscription.
 */
export function subscriptionPeriodEndIso(subscription: Stripe.Subscription): string | null {
  const itemEnds = (subscription.items?.data ?? [])
    .map((item) => item.current_period_end)
    .filter((value): value is number => typeof value === "number");
  const latestItemEnd = itemEnds.length > 0 ? Math.max(...itemEnds) : null;
  const legacyEnd = (
    subscription as Stripe.Subscription & { current_period_end?: number | null }
  ).current_period_end;
  const seconds =
    typeof latestItemEnd === "number"
      ? latestItemEnd
      : typeof legacyEnd === "number"
        ? legacyEnd
        : null;

  if (seconds === null) return null;
  return new Date(seconds * 1000).toISOString();
}

/**
 * Clover invoices put the subscription on `parent.subscription_details`.
 * Older webhook payloads still use `invoice.subscription`.
 */
export function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const parentSubscription = invoice.parent?.subscription_details?.subscription;
  if (typeof parentSubscription === "string") return parentSubscription;
  if (parentSubscription && typeof parentSubscription === "object") {
    return parentSubscription.id;
  }

  const legacy = (
    invoice as Stripe.Invoice & {
      subscription?: string | Stripe.Subscription | null;
    }
  ).subscription;
  if (typeof legacy === "string") return legacy;
  if (legacy && typeof legacy === "object") return legacy.id;
  return null;
}

let stripe: Stripe | null = null;

export function getStripe() {
  if (stripe) return stripe;

  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error("Missing STRIPE_SECRET_KEY");
  }

  stripe = new Stripe(key, {
    apiVersion: "2025-12-15.clover",
  });

  return stripe;
}
