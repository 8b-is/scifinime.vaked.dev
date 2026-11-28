import {
  isSafeDiscordWebhookUrl,
  MAX_STRIPE_WEBHOOK_BYTES,
  readBoundedText,
  verifyStripeSignature,
  type PagesEnv,
} from "../../lib/stripe";

interface StripeEventEnvelope {
  id?: string;
  type?: string;
  livemode?: boolean;
  data?: {
    object?: {
      id?: string;
      mode?: string;
      status?: string;
      payment_status?: string;
      amount_total?: number;
      currency?: string;
      metadata?: Record<string, string>;
    };
  };
}

export const onRequestPost: PagesFunction<PagesEnv> = async (context) => {
  const { request, env } = context;
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return Response.json(
      { error: "STRIPE_WEBHOOK_SECRET is not configured" },
      { status: 503 }
    );
  }

  const sigHeader = request.headers.get("stripe-signature");
  if (!sigHeader) {
    return Response.json(
      { error: "Missing Stripe-Signature header" },
      { status: 400 }
    );
  }

  const bodyRes = await readBoundedText(request, MAX_STRIPE_WEBHOOK_BYTES);
  if (!bodyRes.ok) {
    return Response.json({ error: bodyRes.message }, { status: bodyRes.status });
  }

  const verified = await verifyStripeSignature(webhookSecret, sigHeader, bodyRes.text);
  if (!verified.valid) {
    console.error(
      JSON.stringify({ event: "stripe_webhook_rejected", reason: verified.reason })
    );
    return Response.json({ error: verified.reason }, { status: 400 });
  }

  let parsed: StripeEventEnvelope;
  try {
    parsed = JSON.parse(bodyRes.text) as StripeEventEnvelope;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const evtId = parsed.id ?? null;
  const evtType = parsed.type ?? "unknown";
  const obj = parsed.data?.object;

  console.log(
    JSON.stringify({
      event: "stripe_webhook_verified",
      id: evtId,
      type: evtType,
      livemode: Boolean(parsed.livemode),
      object_id: obj?.id ?? null,
      payment_status: obj?.payment_status ?? null,
      tier: obj?.metadata?.tier ?? null,
    })
  );

  if (
    isSafeDiscordWebhookUrl(env.DISCORD_ALERTS_WEBHOOK) &&
    (evtType === "checkout.session.completed" ||
      evtType === "customer.subscription.created" ||
      evtType === "customer.subscription.deleted" ||
      evtType === "charge.refunded")
  ) {
    const discordUrl = env.DISCORD_ALERTS_WEBHOOK;
    const summary = `[scifinime.vaked.dev] Stripe \`${evtType}\` (${parsed.livemode ? "live" : "test"}) · event \`${evtId ?? "n/a"}\`${obj?.metadata?.tier ? ` · tier \`${obj.metadata.tier}\`` : ""}`;
    context.waitUntil(
      fetch(discordUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: summary }),
      }).catch(() => {})
    );
  }

  return Response.json(
    {
      received: true,
      event_id: evtId,
      type: evtType,
    },
    { status: 200 }
  );
};
