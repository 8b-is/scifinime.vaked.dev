import {
  buildCheckoutFormBody,
  escapeHtml,
  noStoreHtmlHeaders,
  stripeApiRequest,
  tierConfig,
  type PagesEnv,
} from "../../../lib/stripe";

interface CheckoutSessionResp {
  id: string;
  url?: string | null;
}

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const rawTier = Array.isArray(context.params.tier)
    ? context.params.tier[0]
    : context.params.tier;
  const spec = rawTier ? tierConfig(context.env, rawTier) : null;

  if (!spec) {
    return new Response("Unknown edition tier.", { status: 404 });
  }
  const secretKey = context.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey || !spec.priceId) {
    return new Response("Stripe Checkout is not configured for this tier.", {
      status: 503,
    });
  }

  const reqUrl = new URL(context.request.url);
  const discordId = reqUrl.searchParams.get("discord_id");
  const formBody = buildCheckoutFormBody(context.env, spec, discordId);

  const created = await stripeApiRequest<CheckoutSessionResp>(
    secretKey,
    "POST",
    "/v1/checkout/sessions",
    formBody,
    `scifinime_${spec.tier}_${crypto.randomUUID()}`
  );

  if (!created.ok) {
    console.error(
      JSON.stringify({
        event: "stripe_checkout_create_failed",
        tier: spec.tier,
        status: created.status,
      })
    );
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Checkout Error</title></head><body style="background:#05131a;color:#cfe3e0;font-family:system-ui,sans-serif;max-width:620px;margin:48px auto;padding:0 20px"><h1>Unable to start Stripe Checkout</h1><p>${escapeHtml(created.message)}</p><p><a href="/downloads" style="color:#4fe3d0">Return to Direct Downloads</a></p></body></html>`;
    return new Response(html, {
      status: created.status >= 400 && created.status < 500 ? 400 : 502,
      headers: noStoreHtmlHeaders(),
    });
  }

  const checkoutUrl = created.data.url?.trim() || "";
  if (!checkoutUrl.startsWith("https://checkout.stripe.com/")) {
    return new Response("Invalid Stripe Checkout redirect origin.", { status: 502 });
  }

  return new Response(null, {
    status: 303,
    headers: {
      Location: checkoutUrl,
      "Cache-Control": "no-store",
    },
  });
};
