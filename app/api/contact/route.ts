import { getCloudflareContext } from "@opennextjs/cloudflare";
import { MIN_FILL_MS, aiPrompt, buildEmail, checkRules, decide, parseSubmission } from "@/lib/contact";
import { askAi, verifyTurnstile, type AiBinding } from "@/lib/screening";

// Receives the contact form (app/contact/contact-form.tsx). A message reaches
// Nick only after Turnstile, the rate limits, the junk rules and the Workers
// AI check (lib/contact.ts). Junk gets the same "sent" answer as a real
// message, so bots learn nothing, and is written to the Worker's logs instead.

export const dynamic = "force-dynamic";

// The bindings and secrets this route uses, set up in wrangler.jsonc and the
// Cloudflare dashboard (see README "Contact form").
type ContactEnv = {
  SEND_EMAIL?: { send(message: object): Promise<unknown> };
  AI?: AiBinding;
  CONTACT_RATE_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  TURNSTILE_SECRET_KEY?: string;
  CONTACT_TO?: string;
};

const FROM = { name: "prignano.ai contact form", email: "contact-form@prignano.ai" };

const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const sent = () => json({ ok: true });
const fail = (error: string, status = 400) => json({ ok: false, error }, status);
// For submissions only a bot makes (honeypot, too fast, hard junk rules): the
// form follows the redirect, and a bot reading the raw response still sees
// "ok". Never used for AI verdicts.
const RICKROLL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const rickroll = () => json({ ok: true, note: "Never gonna give you up", redirect: RICKROLL });

export async function POST(request: Request) {
  const env = getCloudflareContext().env as unknown as ContactEnv;
  // The Host header, not request.url: the Next server can see a rewritten URL.
  const host = request.headers.get("Host") ?? new URL(request.url).host;

  // Only this site's own pages may post here.
  const origin = request.headers.get("Origin");
  if (origin && URL.parse(origin)?.host !== host) return fail("Forbidden.", 403);

  if (!env.SEND_EMAIL || !env.TURNSTILE_SECRET_KEY || !env.CONTACT_TO) {
    return fail("The contact form isn't switched on here yet. Please email me instead.", 503);
  }

  const ip = request.headers.get("CF-Connecting-IP");
  if (env.CONTACT_RATE_LIMIT && ip) {
    const { success } = await env.CONTACT_RATE_LIMIT.limit({ key: `ip:${ip}` });
    if (!success) return fail("That's a lot of messages at once. Please wait a minute and try again.", 429);
  }

  let form: Record<string, unknown>;
  try {
    form = Object.fromEntries(await request.formData());
  } catch {
    return fail("Something went wrong reading the form. Please try again.");
  }

  const parsed = parseSubmission(form);
  if (!parsed.ok) return fail(parsed.error);
  const m = parsed.value;

  // Bots that fill every field, or submit faster than anyone can type.
  if (parsed.honeypot || parsed.elapsedMs < MIN_FILL_MS) {
    console.log(JSON.stringify({ contact: "dropped", reasons: [parsed.honeypot ? "honeypot" : "too-fast"], from: m.email }));
    return rickroll();
  }

  if (!(await verifyTurnstile(env.TURNSTILE_SECRET_KEY, parsed.turnstileToken, ip, host, "contact"))) {
    return fail("The spam check didn't go through. Please try again.");
  }

  // A second limit per sender address, for the same message sent from many IPs.
  if (env.CONTACT_RATE_LIMIT) {
    const { success } = await env.CONTACT_RATE_LIMIT.limit({ key: `email:${m.email}` });
    if (!success) return fail("That's a lot of messages at once. Please wait a minute and try again.", 429);
  }

  const rules = checkRules(m);
  // Hard rules already decide it, so the AI isn't asked.
  const ai = rules.hard.length > 0 ? null : await askAi(env.AI, aiPrompt(m), "contact");
  const decision = decide(rules, ai);

  if (!decision.deliver) {
    console.log(
      JSON.stringify({ contact: "dropped", reasons: decision.reasons, from: m.email, name: m.name, topic: m.topic, preview: m.message.slice(0, 300) }),
    );
    return rules.hard.length > 0 ? rickroll() : sent();
  }

  const cf = (request as Request & { cf?: { country?: string } }).cf;
  const { subject, text } = buildEmail(m, decision, { country: cf?.country });
  try {
    await env.SEND_EMAIL.send({ from: FROM, to: env.CONTACT_TO, replyTo: { name: m.name, email: m.email }, subject, text });
  } catch (e) {
    console.error("contact: sending failed", e instanceof Error ? e.message : e);
    return fail("Your message couldn't be sent just now. Please try again later or email me.", 502);
  }
  console.log(JSON.stringify({ contact: "sent", reasons: decision.reasons, topic: m.topic }));
  return sent();
}
