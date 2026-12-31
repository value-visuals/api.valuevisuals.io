import { Resolver } from "node:dns/promises";
import { domainToASCII } from "node:url";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INTEREST_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const missingRecord = (error) => ["ENODATA", "ENOTFOUND"].includes(error?.code);
const unavailable = (res) => res.status(503).json({ error: "Form verification is temporarily unavailable" });

const getEmailDomain = (email) => {
  const raw = email.slice(email.lastIndexOf("@") + 1);
  if (!/^[\p{L}\p{N}\p{M}.-]+$/u.test(raw)) return null;
  const domain = domainToASCII(raw);
  return domain && domain.length <= 253 && domain.includes(".") && domain.split(".").every(label => DOMAIN_LABEL.test(label)) ? domain : null;
};

export async function validateEmailDomain(email, resolver = new Resolver({ timeout: 2000, tries: 2 })) {
  const domain = getEmailDomain(email);
  if (!domain) return false;

  let mx = [];
  try {
    mx = await resolver.resolveMx(domain);
  } catch (error) {
    if (error?.code === "ENOTFOUND") return false;
    if (error?.code !== "ENODATA") throw error;
  }

  if (mx.length) return mx.some(({ exchange }) => Boolean(exchange) && exchange !== ".");

  const addresses = await Promise.allSettled([resolver.resolve4(domain), resolver.resolve6(domain)]);
  if (addresses.some(result => result.status === "fulfilled" && result.value.length > 0)) return true;
  if (addresses.some(result => result.status === "rejected" && !missingRecord(result.reason))) throw new Error("DNS lookup unavailable");
  return false;
}

export function validateForm({ action, secretEnv, hostnameEnv, verifyDomain = true, validateFields }) {
  return async (req, res, next) => {
    const body = req.body || {};
    const { email, turnstileToken } = body;
    const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!EMAIL_PATTERN.test(normalized) || normalized.length > 254 || normalized.includes("/") || !getEmailDomain(normalized)) return res.status(400).json({ error: "Valid email required" });

    const fieldError = validateFields?.(body);
    if (fieldError) return res.status(400).json({ error: fieldError });

    if (typeof turnstileToken !== "string" || !turnstileToken.trim() || turnstileToken.length > 2048) return res.status(403).json({ error: "Human verification required" });

    const secret = process.env[secretEnv]?.trim();
    const hostname = process.env[hostnameEnv]?.trim().toLowerCase();
    if (!secret || !hostname) return unavailable(res);

    try {
      const challenge = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        body: new URLSearchParams({ secret, response: turnstileToken }),
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });

      if (!challenge.ok) return unavailable(res);

      const verification = await challenge.json();
      if (verification?.["error-codes"]?.some(code => ["internal-error", "missing-input-secret", "invalid-input-secret"].includes(code))) return unavailable(res);
      if (verification?.success !== true || verification.hostname !== hostname || verification.action !== action) return res.status(403).json({ error: "Human verification failed" });
      if (verifyDomain && !(await validateEmailDomain(normalized))) return res.status(422).json({ error: "Email domain could not be verified" });

      return next();
    } catch (error) {
      console.error("Form verification failed:", action, error?.name || "Error");
      return unavailable(res);
    }
  };
}

export const validateEmail = validateForm({
  action: "subscribe", secretEnv: "CLOUDFLARE_TURNSTILE_SECRET_KEY", hostnameEnv: "CLOUDFLARE_TURNSTILE_HOSTNAME",
  validateFields: ({ interests }) => {
    if (interests !== undefined && (!Array.isArray(interests) || interests.length < 1 || interests.length > 20 || !interests.every(i => typeof i === "string" && INTEREST_PATTERN.test(i)) || new Set(interests).size !== interests.length)) return "Invalid subscription interests";
    return null;
  },
});