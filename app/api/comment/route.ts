import { getCloudflareContext } from "@opennextjs/cloudflare";
import { MIN_FILL_MS, decide } from "@/lib/contact";
import { BLOG, buildCommentEmail, checkCommentRules, commentAiPrompt, parseComment } from "@/lib/comment";
import { askAi, verifyTurnstile, type AiBinding } from "@/lib/screening";

// Receives the comment form on blog.prignano.ai posts. The blog is a static
// site, so it posts here and uses the contact form's bindings and checks
// (Turnstile, rate limit, junk rules, Workers AI). A comment that passes is
// emailed to Nick and is not published anywhere: he publishes the ones he
// wants by adding them to the blog repo. Junk gets the same "sent" answer and
// is only logged.

export const dynamic = "force-dynamic";

type CommentEnv = {
  SEND_EMAIL?: { send(message: object): Promise<unknown> };
  AI?: AiBinding;
  CONTACT_RATE_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  TURNSTILE_SECRET_KEY?: string;
  CONTACT_TO?: string;
};

const FROM = { name: "blog.prignano.ai comments", email: "contact-form@prignano.ai" };

// Only the blog's pages may post here, and only they may read the answer.
const headers = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": BLOG, Vary: "Origin" };
const json = (body: object, status = 200) => Response.json(body, { status, headers });
const sent = () => json({ ok: true });
const fail = (error: string, status = 400) => json({ ok: false, error }, status);

export async function POST(request: Request) {
  const env = getCloudflareContext().env as unknown as CommentEnv;
  if (request.headers.get("Origin") !== BLOG) return fail("Forbidden.", 403);

  if (!env.SEND_EMAIL || !env.TURNSTILE_SECRET_KEY || !env.CONTACT_TO) {
    return fail("Comments aren't switched on yet. Please try again later.", 503);
  }

  const ip = request.headers.get("CF-Connecting-IP");
  if (env.CONTACT_RATE_LIMIT && ip) {
    const { success } = await env.CONTACT_RATE_LIMIT.limit({ key: `comment-ip:${ip}` });
    if (!success) return fail("That's a lot of comments at once. Please wait a minute and try again.", 429);
  }

  let form: Record<string, unknown>;
  try {
    form = Object.fromEntries(await request.formData());
  } catch {
    return fail("Something went wrong reading the form. Please try again.");
  }

  const parsed = parseComment(form);
  if (!parsed.ok) return fail(parsed.error);
  const c = parsed.value;

  if (parsed.honeypot || parsed.elapsedMs < MIN_FILL_MS) {
    console.log(JSON.stringify({ comment: "dropped", reasons: [parsed.honeypot ? "honeypot" : "too-fast"], post: c.post }));
    return sent();
  }

  if (!(await verifyTurnstile(env.TURNSTILE_SECRET_KEY, parsed.turnstileToken, ip, new URL(BLOG).host, "comment"))) {
    return fail("The spam check didn't go through. Please try again.");
  }

  const rules = checkCommentRules(c);
  const ai = rules.hard.length > 0 ? null : await askAi(env.AI, commentAiPrompt(c), "comment");
  const decision = decide(rules, ai);

  if (!decision.deliver) {
    console.log(JSON.stringify({ comment: "dropped", reasons: decision.reasons, post: c.post, name: c.name, preview: c.comment.slice(0, 300) }));
    return sent();
  }

  const cf = (request as Request & { cf?: { country?: string } }).cf;
  const { subject, text } = buildCommentEmail(c, decision, { country: cf?.country, date: new Date() });
  try {
    await env.SEND_EMAIL.send({
      from: FROM,
      to: env.CONTACT_TO,
      ...(c.email ? { replyTo: { name: c.name, email: c.email } } : {}),
      subject,
      text,
    });
  } catch (e) {
    console.error("comment: sending failed", e instanceof Error ? e.message : e);
    return fail("Your comment couldn't be sent just now. Please try again later.", 502);
  }
  console.log(JSON.stringify({ comment: "sent", reasons: decision.reasons, post: c.post }));
  return sent();
}
