// Checks shared by the contact form and blog comments (app/api/contact and
// app/api/comment): Cloudflare Turnstile and the Workers AI junk verdict.

import { AI_MODEL, AI_SCHEMA, parseAiVerdict, type AiVerdict } from "./contact.ts";

export type AiBinding = { run(model: string, input: object): Promise<unknown> };

/** True when Turnstile vouches for the token, issued on `host` for `action`. */
export async function verifyTurnstile(secret: string, token: string, ip: string | null, host: string, action: string) {
  if (!token) return false;
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const out = (await res.json()) as { success?: boolean; hostname?: string; action?: string };
    // The test keys report "example.com"; real keys report the page's host.
    const hostOk = !out.hostname || out.hostname === host.split(":")[0] || out.hostname === "example.com";
    return out.success === true && hostOk && (!out.action || out.action === action);
  } catch {
    return false;
  }
}

/** Asks Workers AI for a verdict. Null when there's no AI or it fails. */
export async function askAi(ai: AiBinding | undefined, messages: object[], label: string): Promise<AiVerdict | null> {
  if (!ai) return null;
  try {
    const out = await ai.run(AI_MODEL, {
      messages,
      response_format: { type: "json_schema", json_schema: AI_SCHEMA },
      max_tokens: 120,
      temperature: 0,
    });
    return parseAiVerdict(out);
  } catch (e) {
    console.warn(`${label}: AI check failed`, e instanceof Error ? e.message : e);
    return null;
  }
}
