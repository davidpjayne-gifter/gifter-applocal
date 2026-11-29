import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type Stripe from "stripe";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getStripe } from "@/lib/stripe";

function isProStatus(status: string | null | undefined) {
  return status === "active" || status === "trialing";
}

function checkoutPaymentSettled(session: Stripe.Checkout.Session) {
  return session.payment_status === "paid" || session.payment_status === "no_payment_required";
}

async function loadSubscription(stripe: Stripe, session: Stripe.Checkout.Session) {
  const subscription = session.subscription;
  if (!subscription) return null;
  if (typeof subscription === "string") {
    return stripe.subscriptions.retrieve(subscription);
  }
  return subscription;
}

async function getUserIdFromCookie() {
  const store = await cookies();
  const token = store.get("sb-access-token")?.value ?? null;
  if (!token) return null;

  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
  if (userErr || !userData?.user?.id) return null;
  return userData.user.id;
}

export default async function BillingSuccessPage(props: {
  searchParams?: Promise<{ session_id?: string }> | { session_id?: string };
}) {
  const searchParams = props.searchParams ? await props.searchParams : undefined;
  const sessionId =
    typeof searchParams?.session_id === "string" ? searchParams.session_id : null;

  const returnLink = (
    <Link
      href="/gifts"
      className="mt-6 inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
    >
      Return to my GIFTs
    </Link>
  );

  if (!sessionId) {
    return (
      <main className="mx-auto w-full max-w-md px-6 py-12 text-center text-slate-900 dark:text-slate-100">
        <h1 className="text-2xl font-black">You’re all set</h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Your checkout completed. Return to your GIFTs to get started.
        </p>
        {returnLink}
      </main>
    );
  }

  const userId = await getUserIdFromCookie();
  if (!userId) {
    return (
      <main className="mx-auto w-full max-w-md px-6 py-12 text-center text-slate-900 dark:text-slate-100">
        <h1 className="text-2xl font-black">Checkout complete</h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Please sign in to access your upgraded plan.
        </p>
        <Link
          href="/login?next=/gifts"
          className="mt-6 inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          Sign in to continue
        </Link>
      </main>
    );
  }

  let granted = false;

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["subscription", "customer"],
    });

    const ownsSession = session.client_reference_id === userId;
    const subscription = ownsSession ? await loadSubscription(stripe, session) : null;
    const subscriptionStatus = subscription?.status ?? null;
    const grantsPro =
      ownsSession &&
      session.status === "complete" &&
      session.mode === "subscription" &&
      checkoutPaymentSettled(session) &&
      isProStatus(subscriptionStatus);

    if (!grantsPro || !subscription) {
      return (
        <main className="mx-auto w-full max-w-md px-6 py-12 text-center text-slate-900 dark:text-slate-100">
          <h1 className="text-2xl font-black">Checkout complete</h1>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            {ownsSession
              ? "Pro isn’t active on this checkout yet. You can return to your GIFTs."
              : "This checkout isn’t linked to the account you’re signed in with, so your plan wasn’t changed."}
          </p>
          {returnLink}
        </main>
      );
    }

    const stripeCustomerId =
      typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;
    const cpe = (subscription as any).current_period_end;
    const currentPeriodEnd = typeof cpe === "number" ? new Date(cpe * 1000).toISOString() : null;

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        stripe_customer_id: stripeCustomerId,
        stripe_subscription_id: subscription.id,
        subscription_status: subscriptionStatus,
        is_pro: true,
        current_period_end: currentPeriodEnd,
      })
      .eq("id", userId);

    if (error) {
      return (
        <main className="mx-auto w-full max-w-md px-6 py-12 text-center text-slate-900 dark:text-slate-100">
          <h1 className="text-2xl font-black">Checkout complete</h1>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            Your payment went through. You can return to your GIFTs now.
          </p>
          {returnLink}
        </main>
      );
    }

    granted = true;
  } catch {
    return (
      <main className="mx-auto w-full max-w-md px-6 py-12 text-center text-slate-900 dark:text-slate-100">
        <h1 className="text-2xl font-black">Checkout complete</h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Your payment went through. You can return to your GIFTs now.
        </p>
        {returnLink}
      </main>
    );
  }

  if (granted) {
    redirect("/gifts?upgraded=1");
  }

  return (
    <main className="mx-auto w-full max-w-md px-6 py-12 text-center text-slate-900 dark:text-slate-100">
      <h1 className="text-2xl font-black">Checkout complete</h1>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
        Your payment went through. You can return to your GIFTs now.
      </p>
      {returnLink}
    </main>
  );
}
