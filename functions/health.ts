import type { PagesEnv } from "../lib/stripe";

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const { env } = context;
  return Response.json(
    {
      status: "ok",
      service: "scifinime-vaked-dev",
      game_version: env.GAME_VERSION || "0.4.0",
      stripe_configured: Boolean(
        env.STRIPE_SECRET_KEY?.trim() && env.STRIPE_PRICE_BASE?.trim()
      ),
      webhook_configured: Boolean(env.STRIPE_WEBHOOK_SECRET?.trim()),
      automatic_tax: env.STRIPE_AUTOMATIC_TAX === "true",
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
};
