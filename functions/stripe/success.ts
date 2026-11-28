import {
  escapeHtml,
  noStoreHtmlHeaders,
  RELEASE_BUNDLES,
  stripeApiRequest,
  validateCheckoutSessionId,
  type PagesEnv,
} from "../../lib/stripe";

interface CheckoutSessionDetails {
  id: string;
  mode?: string;
  status?: string;
  payment_status?: string;
  amount_total?: number;
  currency?: string;
  customer?: string | { id?: string } | null;
  metadata?: Record<string, string>;
  line_items?: {
    data?: Array<{
      price?: { id?: string } | null;
    }>;
  };
}

function resolveTierLabel(env: PagesEnv, session: CheckoutSessionDetails): string {
  const metaTier = session.metadata?.tier?.toLowerCase();
  const priceId = session.line_items?.data?.[0]?.price?.id;
  if (metaTier === "patron" || priceId === env.STRIPE_PRICE_PATRON) {
    return "Constellation Patron ($9/mo · Tax Included)";
  }
  if (metaTier === "supporter" || priceId === env.STRIPE_PRICE_SUPPORTER) {
    return "Omni-Zeno Supporter Edition ($24.99 · Tax Included)";
  }
  return "Peter, Blue & Bella — Chapter 1 Base ($14.99 · Tax Included)";
}

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const url = new URL(context.request.url);
  const sessionId = validateCheckoutSessionId(url.searchParams.get("session_id"));
  if (!sessionId) {
    return new Response(null, {
      status: 303,
      headers: { Location: "/downloads", "Cache-Control": "no-store" },
    });
  }

  const secretKey = context.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return new Response("Stripe verification unavailable.", { status: 503 });
  }

  const retrieved = await stripeApiRequest<CheckoutSessionDetails>(
    secretKey,
    "GET",
    `/v1/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=line_items`
  );

  if (!retrieved.ok) {
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>Session Lookup Error</title></head><body style="background:#05131a;color:#cfe3e0;font-family:system-ui,sans-serif;max-width:680px;margin:48px auto;padding:0 20px"><h1>Unable to verify Stripe Checkout session</h1><p>${escapeHtml(retrieved.message)}</p><p><a href="/downloads" style="color:#4fe3d0">Back to Direct Downloads</a></p></body></html>`;
    return new Response(html, {
      status: 400,
      headers: noStoreHtmlHeaders({ "X-Robots-Tag": "noindex, nofollow" }),
    });
  }

  const session = retrieved.data;
  const isFulfilled =
    session.payment_status === "paid" ||
    (session.mode === "subscription" && session.status === "complete");

  if (!isFulfilled) {
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>Payment Pending</title></head><body style="background:#05131a;color:#cfe3e0;font-family:system-ui,sans-serif;max-width:680px;margin:48px auto;padding:0 20px"><h1>Confirming Your Stripe Payment</h1><p>Current status: <code>${escapeHtml(session.payment_status || session.status || "pending")}</code>. Refresh this page in a few seconds once Stripe finalizes your payment.</p><p><a href="/stripe/success?session_id=${encodeURIComponent(session.id)}" style="color:#4fe3d0">Refresh Status</a></p></body></html>`;
    return new Response(html, {
      status: 200,
      headers: noStoreHtmlHeaders({ "X-Robots-Tag": "noindex, nofollow" }),
    });
  }

  const tierLabel = resolveTierLabel(context.env, session);
  const rows = RELEASE_BUNDLES.map(
    (b) => `
      <li style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:14px;background:rgba(3,32,41,0.65);border:1px solid rgba(79,227,208,0.22);border-radius:10px">
        <div>
          <strong style="color:#cfe3e0">${escapeHtml(b.title)}</strong><br>
          <code style="font-size:0.8em;color:#7fa8a2">${escapeHtml(b.filename)} · SHA-256: ${escapeHtml(b.sha256)}</code>
        </div>
        <a href="${escapeHtml(b.downloadUrl)}" rel="noopener noreferrer" style="padding:9px 15px;border-radius:8px;background:#4fe3d0;color:#041218;font-weight:700;text-decoration:none">Download</a>
      </li>`
  ).join("");

  const hasCustomer =
    typeof session.customer === "string"
      ? session.customer.startsWith("cus_")
      : Boolean(session.customer?.id);

  const portalBlock = hasCustomer
    ? `<form method="post" action="/stripe/portal" style="margin-top:20px">
         <input type="hidden" name="session_id" value="${escapeHtml(session.id)}">
         <button type="submit" style="padding:11px 18px;border-radius:9px;border:1px solid rgba(232,176,92,0.5);background:rgba(232,176,92,0.14);color:#e8b05c;font-weight:700;cursor:pointer">Manage Invoices &amp; Billing (Stripe Portal)</button>
       </form>`
    : "";

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Fulfillment Unlocked — Peter, Blue &amp; Bella</title>
</head>
<body style="background:#05131a;color:#cfe3e0;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;max-width:860px;margin:40px auto;padding:0 20px">
  <div style="background:rgba(3,32,41,0.75);border:1px solid rgba(79,227,208,0.28);border-radius:16px;padding:28px">
    <p style="font-family:ui-monospace,monospace;font-size:12px;letter-spacing:2px;color:#4fe3d0;text-transform:uppercase;margin:0 0 8px">scifinime.vaked.dev · 8b-is // VAKED Verified Fulfillment</p>
    <h1 style="color:#e8b05c;margin:0 0 12px">Thank You! Your Chapter 1 Builds Are Ready</h1>
    <p><strong>Session:</strong> <code>${escapeHtml(session.id)}</code><br>
       <strong>Edition:</strong> ${escapeHtml(tierLabel)}</p>
    <ul style="list-style:none;padding:0;margin:20px 0;display:grid;gap:12px">${rows}</ul>
    ${portalBlock}
    <p style="margin-top:22px;font-size:0.9rem;color:#7fa8a2"><a href="/peter-blue-and-bella" style="color:#4fe3d0">Back to Peter, Blue &amp; Bella Showcase</a> · <a href="/" style="color:#4fe3d0">𝓼𝓬𝓲𝓕𝓲𝓷𝓲𝓶𝓮 Home</a></p>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: noStoreHtmlHeaders({ "X-Robots-Tag": "noindex, nofollow" }),
  });
};
