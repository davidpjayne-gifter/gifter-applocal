import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getStripe, invoiceSubscriptionId, subscriptionPeriodEndIso } from "@/lib/stripe";

export const runtime = "nodejs"; // REQUIRED
export const dynamic = "force-dynamic"; // REQUIRED

function isUniqueViolation(error: { code?: string } | null) {
  return error?.code === "23505";
}

function errorMessage(err: unknown) {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    const message = (err as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return "Unable to process webhook";
}

function stripeObjectId(value: string | { id: string } | null | undefined) {
  if (typeof value === "string") return value || null;
  if (value && typeof value.id === "string") return value.id;
  return null;
}

async function hasProcessedEvent(eventId: string) {
  const { data, error } = await supabaseAdmin
    .from("stripe_events")
    .select("event_id")
    .eq("event_id", eventId)
    .maybeSingle();

  if (error) throw error;
  return Boolean(data?.event_id);
}

async function markEventProcessed(eventId: string) {
  const { error } = await supabaseAdmin.from("stripe_events").insert({ event_id: eventId });
  if (error && !isUniqueViolation(error)) throw error;
}

async function recordBillingEvent(event: Stripe.Event, userId: string | null) {
  const { error } = await supabaseAdmin.from("billing_events").insert({
    user_id: userId,
    event_type: event.type,
    stripe_event_id: event.id,
    payload: event,
  });
  if (error && !isUniqueViolation(error)) throw error;
}

function isProStatus(status: string | null | undefined) {
  // past_due stays Pro. Canceled, unpaid, incomplete, incomplete_expired, and paused do not.
  return status === "active" || status === "trialing" || status === "past_due";
}

function checkoutGrantsPro(status: string | null | undefined) {
  return status === "active" || status === "trialing";
}

function checkoutPaymentSettled(session: Stripe.Checkout.Session) {
  return session.payment_status === "paid" || session.payment_status === "no_payment_required";
}

function statusScore(status: string | null | undefined) {
  if (status === "active") return 3;
  if (status === "trialing") return 2;
  if (status === "past_due") return 1;
  return 0;
}

function pickBestSubscription(subscriptions: Stripe.Subscription[]) {
  const sorted = [...subscriptions].sort((a, b) => {
    const scoreDiff = statusScore(b.status) - statusScore(a.status);
    if (scoreDiff !== 0) return scoreDiff;
    return (b.created ?? 0) - (a.created ?? 0);
  });
  return sorted[0] ?? null;
}

async function resolveProfileId(params: {
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
}) {
  const { stripeCustomerId, stripeSubscriptionId } = params;

  if (stripeCustomerId) {
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("stripe_customer_id", stripeCustomerId)
      .maybeSingle();

    if (error) throw error;
    if (data?.id) return data.id as string;
  }

  if (stripeSubscriptionId) {
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("stripe_subscription_id", stripeSubscriptionId)
      .maybeSingle();

    if (error) throw error;
    if (data?.id) return data.id as string;
  }

  return null;
}

async function handleCheckoutCompleted(params: {
  stripe: Stripe;
  session: Stripe.Checkout.Session;
}) {
  const { stripe, session } = params;

  const userId =
    typeof session.client_reference_id === "string" && session.client_reference_id
      ? session.client_reference_id
      : null;

  if (!userId) {
    console.error("[stripe-webhook] checkout.session.completed missing client_reference_id", {
      sessionId: session.id,
    });
    return null;
  }

  const stripeCustomerId = stripeObjectId(session.customer);
  const stripeSubscriptionId = stripeObjectId(session.subscription);

  let subscription: Stripe.Subscription | null = null;
  if (stripeSubscriptionId) {
    subscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);
  }

  const subscriptionStatus = subscription?.status ?? null;
  const grantsPro =
    session.status === "complete" &&
    session.mode === "subscription" &&
    checkoutPaymentSettled(session) &&
    checkoutGrantsPro(subscriptionStatus);

  if (!grantsPro || !subscription) {
    console.error("[stripe-webhook] checkout.session.completed did not grant Pro", {
      sessionId: session.id,
      sessionStatus: session.status,
      paymentStatus: session.payment_status,
      subscriptionStatus,
    });
    return userId;
  }

  const periodEnd = subscriptionPeriodEndIso(subscription);
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({
      stripe_customer_id: stripeCustomerId,
      stripe_subscription_id: subscription.id,
      subscription_status: subscriptionStatus,
      is_pro: true,
      current_period_end: periodEnd,
      pro_expires_at: periodEnd,
    })
    .eq("id", userId);

  if (error) throw error;
  return userId;
}

async function subscriptionsForAccess(params: {
  stripe: Stripe;
  customerId: string | null;
  eventType: string;
  subscription: Stripe.Subscription;
}) {
  const { stripe, customerId, eventType, subscription } = params;
  let subscriptions: Stripe.Subscription[] = [];

  if (customerId) {
    const listed = await stripe.subscriptions.list({
      customer: customerId,
      status: "all",
      limit: 100,
    });
    subscriptions = listed.data;
  }

  const withoutEventSubscription = () =>
    subscriptions.filter((item) => item.id !== subscription.id);

  if (eventType === "customer.subscription.deleted") {
    return withoutEventSubscription();
  }

  // A cancellation or expiration in this event wins over a stale "active" list row
  // for the same subscription. A stale "active" delivery does not overwrite a
  // newer non-Pro row already returned by Stripe.
  if (!isProStatus(subscription.status)) {
    return [...withoutEventSubscription(), subscription];
  }

  if (!subscriptions.some((item) => item.id === subscription.id)) {
    return [...subscriptions, subscription];
  }

  return subscriptions;
}

async function syncSubscriptionAccess(params: {
  stripe: Stripe;
  userId: string;
  eventType: string;
  subscription: Stripe.Subscription;
  stripeCustomerId: string | null;
}) {
  const { stripe, userId, eventType, subscription, stripeCustomerId } = params;
  const customerId = stripeCustomerId ?? stripeObjectId(subscription.customer);
  const subscriptions = await subscriptionsForAccess({
    stripe,
    customerId,
    eventType,
    subscription,
  });
  const best = pickBestSubscription(subscriptions);

  if (best && isProStatus(best.status)) {
    const periodEnd = subscriptionPeriodEndIso(best);
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        stripe_customer_id: customerId ?? undefined,
        stripe_subscription_id: best.id,
        subscription_status: best.status,
        is_pro: true,
        current_period_end: periodEnd,
        pro_expires_at: periodEnd,
      })
      .eq("id", userId);

    if (error) throw error;
    return;
  }

  const offSource =
    eventType === "customer.subscription.deleted" || !isProStatus(subscription.status)
      ? subscription
      : (best ?? subscription);
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({
      stripe_customer_id: customerId ?? undefined,
      stripe_subscription_id: offSource.id,
      subscription_status: offSource.status || "canceled",
      is_pro: false,
      current_period_end: subscriptionPeriodEndIso(offSource),
      pro_expires_at: null,
    })
    .eq("id", userId);

  if (error) throw error;
}

async function handlePaymentFailed(params: {
  userId: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}) {
  const { data, error: readError } = await supabaseAdmin
    .from("profiles")
    .select("subscription_status")
    .eq("id", params.userId)
    .maybeSingle();

  if (readError) throw readError;

  // A failed invoice still grants the past_due grace period. It must not turn
  // Pro back on after a cancellation or an incomplete-checkout expiration.
  const current = data?.subscription_status ?? null;
  if (current === "canceled" || current === "incomplete_expired") return;

  const { error } = await supabaseAdmin
    .from("profiles")
    .update({
      stripe_customer_id: params.stripeCustomerId ?? undefined,
      stripe_subscription_id: params.stripeSubscriptionId ?? undefined,
      subscription_status: "past_due",
      is_pro: true,
    })
    .eq("id", params.userId);

  if (error) throw error;
}

async function dispatch(stripe: Stripe, event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed": {
      return handleCheckoutCompleted({
        stripe,
        session: event.data.object as Stripe.Checkout.Session,
      });
    }

    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      const stripeCustomerId = stripeObjectId(subscription.customer);
      const userId = await resolveProfileId({
        stripeCustomerId,
        stripeSubscriptionId: subscription.id,
      });
      if (!userId) return null;

      await syncSubscriptionAccess({
        stripe,
        userId,
        eventType: event.type,
        subscription,
        stripeCustomerId,
      });
      return userId;
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      const stripeCustomerId = stripeObjectId(invoice.customer);
      const stripeSubscriptionId = invoiceSubscriptionId(invoice);
      const userId = await resolveProfileId({
        stripeCustomerId,
        stripeSubscriptionId,
      });
      if (!userId) return null;

      await handlePaymentFailed({
        userId,
        stripeCustomerId,
        stripeSubscriptionId,
      });
      return userId;
    }

    default:
      return null;
  }
}

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    return NextResponse.json({ error: "Stripe is not configured" }, { status: 500 });
  }

  const stripe = getStripe();
  const signature = req.headers.get("stripe-signature");
  const rawBody = await req.text();

  if (!signature) {
    return NextResponse.json({ error: "Missing Stripe signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err: unknown) {
    console.error("[stripe-webhook] signature verification failed", errorMessage(err));
    return NextResponse.json({ error: "Webhook signature verification failed" }, { status: 400 });
  }

  try {
    if (await hasProcessedEvent(event.id)) {
      return NextResponse.json({ received: true });
    }
  } catch (err: unknown) {
    console.error("[stripe-webhook] idempotency check failed", event.id, errorMessage(err));
    return NextResponse.json({ error: "Idempotency failure" }, { status: 500 });
  }

  try {
    const userId = await dispatch(stripe, event);
    await recordBillingEvent(event, userId);
    await markEventProcessed(event.id);
    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    console.error("[stripe-webhook] failed", event.type, event.id, errorMessage(err));
    return NextResponse.json({ error: "Unable to process webhook" }, { status: 500 });
  }
}
