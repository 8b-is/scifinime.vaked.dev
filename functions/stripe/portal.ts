import {
  MAX_PORTAL_FORM_BYTES,
  publicBaseUrl,
  readBoundedText,
  stripeApiRequest,
  validateCheckoutSessionId,
  type PagesEnv,
} from "../../lib/stripe";

interface CheckoutCustomerLookup {
  id: string;
  customer?: string | { id?: string } | null;
}

interface BillingPortalResp {
  id: string;
  url?: string | null;
}

export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const secretKey = context.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return new Response("Stripe Billing Portal unavailable.", { status: 503 });
  }

  const bodyRes = await readBoundedText(context.request, MAX_PORTAL_FORM_BYTES);
  if (!bodyRes.ok) {
    return new Response(bodyRes.message, { status: bodyRes.status });
  }

  const form = new URLSearchParams(bodyRes.text);
  const sessionId = validateCheckoutSessionId(form.get("session_id"));
  if (!sessionId) {
    return new Response("Valid checkout session_id required.", { status: 400 });
  }

  const lookup = await stripeApiRequest<CheckoutCustomerLookup>(
    secretKey,
    "GET",
    `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`
  );
  if (!lookup.ok) {
    return new Response("Could not verify Checkout session customer.", {
      status: 400,
    });
  }

  const customerId =
    typeof lookup.data.customer === "string"
      ? lookup.data.customer
      : lookup.data.customer?.id || "";

  if (!customerId.startsWith("cus_")) {
    return new Response("No customer record attached to this session.", {
      status: 400,
    });
  }

  const params = new URLSearchParams();
  params.set("customer", customerId);
  params.set("return_url", `${publicBaseUrl(context.env)}/downloads`);
  if (context.env.STRIPE_PORTAL_CONFIGURATION?.trim()) {
    params.set("configuration", context.env.STRIPE_PORTAL_CONFIGURATION.trim());
  }

  const portal = await stripeApiRequest<BillingPortalResp>(
    secretKey,
    "POST",
    "/v1/billing_portal/sessions",
    params
  );
  if (!portal.ok || !portal.data.url?.startsWith("https://billing.stripe.com/")) {
    return new Response("Failed creating Stripe Billing Portal session.", {
      status: 502,
    });
  }

  return new Response(null, {
    status: 303,
    headers: {
      Location: portal.data.url,
      "Cache-Control": "no-store",
    },
  });
};
