import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildCheckoutFormBody,
  isSafeDiscordWebhookUrl,
  readBoundedText,
  RELEASE_BUNDLES,
  tierConfig,
  validateCheckoutSessionId,
  verifyStripeSignature,
  type PagesEnv,
} from "../lib/stripe";

const MOCK_ENV: PagesEnv = {
  STUDIO_PUBLIC_BASE_URL: "https://scifinime.vaked.dev",
  STRIPE_PRICE_BASE: "price_1UgnveDKWikTuBCu7iQmDPZN",
  STRIPE_PRICE_SUPPORTER: "price_1UgnvmDKWikTuBCueqWv9pv2",
  STRIPE_PRICE_PATRON: "price_1UgnvtDKWikTuBCuw9q48LtG",
  STRIPE_PORTAL_CONFIGURATION: "bpc_1UgnvwDKWikTuBCuL5oaNLuX",
  STRIPE_AUTOMATIC_TAX: "true",
  GITHUB_RELEASES_URL:
    "https://github.com/8b-is/peter-blue-and-bella-releases/releases/tag/v0.3.0",
  GAME_VERSION: "0.3.0",
};

async function signStripePayload(secret: string, ts: number, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(`${ts}.${payload}`));
  const hex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `t=${ts},v1=${hex}`;
}

describe("scifinime.vaked.dev Stripe Pages helpers", () => {
  test("verifies valid Stripe-Signature and rejects tampered, stale, or malformed headers", async () => {
    const secret = "local_hmac_signing_key_fixture";
    const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
    const now = 1_795_882_000;
    const validSig = await signStripePayload(secret, now - 30, body);

    const ok = await verifyStripeSignature(secret, validSig, body, now);
    expect(ok).toEqual({ valid: true, timestamp: now - 30 });

    const multiV1 = await verifyStripeSignature(
      secret,
      `t=${now - 30},v1=deadbeef,${validSig.split(",")[1]}`,
      body,
      now
    );
    expect(multiV1).toEqual({ valid: true, timestamp: now - 30 });

    const tampered = await verifyStripeSignature(secret, validSig, `${body} `, now);
    expect(tampered.valid).toBe(false);

    const stale = await verifyStripePayloadAgeCheck(secret, body, now);
    expect(stale.valid).toBe(false);
  });

  test("builds checkout form bodies with automatic tax, tax_id_collection, and tier gating", () => {
    const baseSpec = tierConfig(MOCK_ENV, "base");
    expect(baseSpec).not.toBeNull();
    const baseParams = buildCheckoutFormBody(MOCK_ENV, baseSpec!, "discord_42");
    expect(baseParams.get("mode")).toBe("payment");
    expect(baseParams.get("line_items[0][price]")).toBe(MOCK_ENV.STRIPE_PRICE_BASE);
    expect(baseParams.get("automatic_tax[enabled]")).toBe("true");
    expect(baseParams.get("tax_id_collection[enabled]")).toBe("true");
    expect(baseParams.get("invoice_creation[enabled]")).toBe("true");
    expect(baseParams.get("client_reference_id")).toBe("discord_42");

    const patronSpec = tierConfig(MOCK_ENV, "patron");
    expect(patronSpec).not.toBeNull();
    const patronParams = buildCheckoutFormBody(
      MOCK_ENV,
      patronSpec!,
      "<script>alert(1)</script>"
    );
    expect(patronParams.get("mode")).toBe("subscription");
    expect(patronParams.get("invoice_creation[enabled]")).toBeNull();
    expect(patronParams.get("client_reference_id")).toBeNull();

    expect(tierConfig(MOCK_ENV, "enterprise")).toBeNull();
  });

  test("enforces bounded webhook payload size limit", async () => {
    const oversizedHeader = new Request("https://scifinime.vaked.dev/stripe/webhook", {
      method: "POST",
      headers: { "content-length": "300" },
      body: "a",
    });
    expect(await readBoundedText(oversizedHeader, 128)).toEqual({
      ok: false,
      status: 413,
      message: "Payload too large",
    });

    const oversizedStream = new Request("https://scifinime.vaked.dev/stripe/webhook", {
      method: "POST",
      body: "a".repeat(300),
    });
    const rejected = await readBoundedText(oversizedStream, 128);
    expect(rejected).toEqual({ ok: false, status: 413, message: "Payload exceeds limit" });

    const valid = new Request("https://scifinime.vaked.dev/stripe/webhook", {
      method: "POST",
      body: "hello",
    });
    const accepted = await readBoundedText(valid, 128);
    expect(accepted).toEqual({ ok: true, text: "hello" });
  });

  test("validates session IDs, Discord webhook URLs, bundles, and clean HTML pages", () => {
    expect(validateCheckoutSessionId("cs_live_a1b2c3d4e5")).toBe("cs_live_a1b2c3d4e5");
    expect(validateCheckoutSessionId("cs_live_../etc")).toBeNull();

    expect(
      isSafeDiscordWebhookUrl("https://discord.com/api/webhooks/123456/abcdef")
    ).toBe(true);
    expect(isSafeDiscordWebhookUrl("http://169.254.169.254/latest")).toBe(false);

    expect(RELEASE_BUNDLES.length).toBe(4);
    for (const bundle of RELEASE_BUNDLES) {
      expect(bundle.sha256).toMatch(/^[0-9a-f]{64}$/);
    }

    const forbiddenPrefixes = ["rk_live", "sk_live", "pk_live", "whsec", "sk_test"].map(
      (prefix) => `${prefix}_`
    );
    const repoRoot = join(import.meta.dir, "..");
    for (const file of [
      "index.html",
      "peter-blue-and-bella.html",
      "downloads.html",
      "press.html",
    ]) {
      const html = readFileSync(join(repoRoot, file), "utf8");
      expect(html.toLowerCase()).not.toContain("steampowered.com");
      for (const prefix of forbiddenPrefixes) {
        expect(html).not.toContain(prefix);
      }
    }
  });
});

async function verifyStripePayloadAgeCheck(secret: string, body: string, now: number) {
  const staleSig = await signStripePayload(secret, now - 600, body);
  return verifyStripeSignature(secret, staleSig, body, now, 300);
}
