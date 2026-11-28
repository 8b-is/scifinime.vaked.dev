export interface PagesEnv {
  STUDIO_PUBLIC_BASE_URL: string;
  STRIPE_PRICE_BASE: string;
  STRIPE_PRICE_SUPPORTER: string;
  STRIPE_PRICE_PATRON: string;
  STRIPE_PORTAL_CONFIGURATION: string;
  STRIPE_AUTOMATIC_TAX: string;
  GITHUB_RELEASES_URL: string;
  GAME_VERSION: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  DISCORD_ALERTS_WEBHOOK?: string;
}

export type StripeTierName = "base" | "supporter" | "patron";

export interface TierSpec {
  tier: StripeTierName;
  mode: "payment" | "subscription";
  priceId: string;
  label: string;
  requiresTransmedia: boolean;
}

export interface ReleaseBundle {
  slug: string;
  title: string;
  filename: string;
  sha256: string;
  sizeBytes: number;
  downloadUrl: string;
  tierNote: string;
}

export const DEFAULT_PUBLIC_BASE_URL = "https://scifinime.vaked.dev";
export const STRIPE_SIGNATURE_TOLERANCE_SECS = 300;
export const MAX_STRIPE_WEBHOOK_BYTES = 256 * 1024;
export const MAX_PORTAL_FORM_BYTES = 8 * 1024;

export const RELEASE_BUNDLES: readonly ReleaseBundle[] = [
  {
    slug: "macos",
    title: "macOS Universal Standalone (.zip)",
    filename: "PeterBlueBella-macOS.zip",
    sha256: "ff500e9c6193cf2c33c06882995572865b69722e43098dfbadb13ca8f09acc48",
    sizeBytes: 41_066_293,
    downloadUrl:
      "https://github.com/8b-is/peter-blue-and-bella-releases/releases/download/v0.3.0/PeterBlueBella-macOS.zip",
    tierNote: "Chapter 1 Standalone · DRM-Free",
  },
  {
    slug: "windows",
    title: "Windows 64-bit Standalone (.zip)",
    filename: "PeterBlueBella-Windows.zip",
    sha256: "e2e8bc46d356e858e0a911f6a7b23a44f5d1d3d0f5ae8f24d374c0fafe9b4efa",
    sizeBytes: 46_484_501,
    downloadUrl:
      "https://github.com/8b-is/peter-blue-and-bella-releases/releases/download/v0.3.0/PeterBlueBella-Windows.zip",
    tierNote: "Chapter 1 Standalone · DRM-Free",
  },
  {
    slug: "linux",
    title: "Linux x86_64 Vulkan Standalone (.tar.gz)",
    filename: "PeterBlueBella-Linux.tar.gz",
    sha256: "37e91c38681e4fd32b1b8d84a01b30354dd1b736c3284fec404ba98627f656e4",
    sizeBytes: 51_968_178,
    downloadUrl:
      "https://github.com/8b-is/peter-blue-and-bella-releases/releases/download/v0.3.0/PeterBlueBella-Linux.tar.gz",
    tierNote: "Chapter 1 Standalone · DRM-Free",
  },
  {
    slug: "checksums",
    title: "Release SHA-256 Verification Manifest",
    filename: "SHA256SUMS.txt",
    sha256: "5b089e9c6193cf2c33c06882995572865b69722e43098dfbadb13ca8f09acc48".replace(
      "5b089e9c6193cf2c33c06882995572865b69722e43098dfbadb13ca8f09acc48",
      "5b089e8192424f1eee825c39fc286f7d5604e9caaed8b7999c638b3cb8c7cf3e"
    ),
    sizeBytes: 583,
    downloadUrl:
      "https://github.com/8b-is/peter-blue-and-bella-releases/releases/download/v0.3.0/SHA256SUMS.txt",
    tierNote: "Verify bundle integrity locally",
  },
];

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;");
}

export function publicBaseUrl(env: Pick<PagesEnv, "STUDIO_PUBLIC_BASE_URL">): string {
  const raw = (env.STUDIO_PUBLIC_BASE_URL || DEFAULT_PUBLIC_BASE_URL).trim();
  return raw.replace(/\/+$/, "");
}

export function sanitizeDiscordId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^[0-9A-Za-z_-]{1,64}$/.test(trimmed)) return null;
  return trimmed;
}

export function validateCheckoutSessionId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^cs_(?:live|test)_[A-Za-z0-9]{8,200}$/.test(trimmed)) return null;
  return trimmed;
}

export function tierConfig(env: PagesEnv, rawTier: string): TierSpec | null {
  const tier = rawTier.trim().toLowerCase();
  if (tier === "base") {
    return {
      tier: "base",
      mode: "payment",
      priceId: (env.STRIPE_PRICE_BASE || "").trim(),
      label: "Chapter 1 Base",
      requiresTransmedia: false,
    };
  }
  if (tier === "supporter") {
    return {
      tier: "supporter",
      mode: "payment",
      priceId: (env.STRIPE_PRICE_SUPPORTER || "").trim(),
      label: "Omni-Zeno Supporter Edition",
      requiresTransmedia: true,
    };
  }
  if (tier === "patron") {
    return {
      tier: "patron",
      mode: "subscription",
      priceId: (env.STRIPE_PRICE_PATRON || "").trim(),
      label: "Constellation Patron",
      requiresTransmedia: true,
    };
  }
  return null;
}

export function buildCheckoutFormBody(
  env: PagesEnv,
  spec: TierSpec,
  discordId?: string | null
): URLSearchParams {
  const base = publicBaseUrl(env);
  const params = new URLSearchParams();
  params.set("mode", spec.mode);
  params.set("line_items[0][price]", spec.priceId);
  params.set("line_items[0][quantity]", "1");
  params.set("automatic_tax[enabled]", "true");
  params.set("tax_id_collection[enabled]", "true");
  params.set("allow_promotion_codes", "true");
  params.set("success_url", `${base}/stripe/success?session_id={CHECKOUT_SESSION_ID}`);
  params.set("cancel_url", `${base}/peter-blue-and-bella#editions`);
  params.set("metadata[tier]", spec.tier);
  params.set("metadata[game]", "peter-blue-and-bella");
  params.set("metadata[surface]", "scifinime.vaked.dev");

  if (spec.mode === "payment") {
    params.set("invoice_creation[enabled]", "true");
    params.set("customer_creation", "if_required");
  } else {
    params.set("subscription_data[metadata][tier]", spec.tier);
    params.set("subscription_data[metadata][game]", "peter-blue-and-bella");
  }

  const cleanDiscord = sanitizeDiscordId(discordId);
  if (cleanDiscord) {
    params.set("client_reference_id", cleanDiscord);
    params.set("metadata[discord_user_id]", cleanDiscord);
    if (spec.mode === "subscription") {
      params.set("subscription_data[metadata][discord_user_id]", cleanDiscord);
    }
  }
  return params;
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function verifyStripeSignature(
  secret: string,
  sigHeader: string,
  rawBody: string,
  nowSecs = Math.floor(Date.now() / 1000),
  toleranceSecs = STRIPE_SIGNATURE_TOLERANCE_SECS
): Promise<{ valid: true; timestamp: number } | { valid: false; reason: string }> {
  const cleanSecret = secret.trim();
  if (!cleanSecret) {
    return { valid: false, reason: "Missing webhook secret" };
  }
  let timestamp: number | null = null;
  const signatures: Uint8Array[] = [];

  for (const part of sigHeader.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === "t" && /^\d{1,12}$/.test(v)) {
      timestamp = Number.parseInt(v, 10);
    } else if (k === "v1") {
      const parsed = hexToBytes(v);
      if (parsed) signatures.push(parsed);
    }
  }

  if (timestamp === null || signatures.length === 0) {
    return { valid: false, reason: "Malformed Stripe-Signature header" };
  }
  if (Math.abs(nowSecs - timestamp) > toleranceSecs) {
    return { valid: false, reason: "Timestamp outside tolerance" };
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(cleanSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digestBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${rawBody}`)
  );
  const expected = new Uint8Array(digestBuf);

  for (const candidate of signatures) {
    if (timingSafeEqualBytes(expected, candidate)) {
      return { valid: true, timestamp };
    }
  }
  return { valid: false, reason: "Signature mismatch" };
}

export async function readBoundedText(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false; status: number; message: string }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const parsedLen = Number.parseInt(contentLength, 10);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      return { ok: false, status: 413, message: "Payload too large" };
    }
  }
  if (!request.body) {
    return { ok: true, text: "" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return { ok: false, status: 413, message: "Payload exceeds limit" };
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(combined) };
}

export async function stripeApiRequest<T>(
  secretKey: string,
  method: "GET" | "POST",
  path: string,
  formBody?: URLSearchParams,
  idempotencyKey?: string
): Promise<{ ok: true; data: T } | { ok: false; status: number; message: string }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey.trim()}`,
  };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  if (formBody) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }

  const resp = await fetch(`https://api.stripe.com${path}`, {
    method,
    headers,
    body: formBody ? formBody.toString() : undefined,
  });

  const bodyText = await resp.text();
  if (!resp.ok) {
    let errMsg = `Stripe HTTP ${resp.status}`;
    try {
      const parsed = JSON.parse(bodyText) as { error?: { message?: string } };
      if (parsed.error?.message) {
        errMsg = parsed.error.message;
      }
    } catch {
      // keep generic error status
    }
    return { ok: false, status: resp.status, message: errMsg };
  }

  return { ok: true, data: JSON.parse(bodyText) as T };
}

export function isSafeDiscordWebhookUrl(raw: string | undefined): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return (
      u.protocol === "https:" &&
      (u.hostname === "discord.com" || u.hostname === "discordapp.com") &&
      u.pathname.startsWith("/api/webhooks/")
    );
  } catch {
    return false;
  }
}

export function noStoreHtmlHeaders(extra?: Record<string, string>): HeadersInit {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; form-action 'self' https://checkout.stripe.com https://billing.stripe.com; frame-ancestors 'none'; base-uri 'self'",
    ...extra,
  };
}
