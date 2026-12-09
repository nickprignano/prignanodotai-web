import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  asPublishedList,
  cleanReply,
  isModerationId,
  moderationPage,
  parseAction,
  publishedEntry,
  resultPage,
  type KV,
  type PendingComment,
} from "@/lib/moderation";

// The page behind the Approve, Reply and Reject links in a comment email
// (lib/moderation.ts). GET only shows the comment and the choices; the
// buttons POST back here, and only a POST publishes or rejects.

export const dynamic = "force-dynamic";

const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
};
const html = (body: string, status = 200) => new Response(body, { status, headers });
const gone = () =>
  html(resultPage("Link no longer works", "This comment was already approved or rejected, or the link expired after 30 days."), 404);

const kv = () => (getCloudflareContext().env as unknown as { COMMENTS?: KV }).COMMENTS;

async function load(store: KV, id: string) {
  if (!isModerationId(id)) return null;
  return (await store.get(`pending:${id}`, "json")) as PendingComment | null;
}

export async function GET(request: Request) {
  const store = kv();
  if (!store) return html(resultPage("Not switched on", "The COMMENTS store isn't set up on this Worker."), 503);
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  const pending = await load(store, id);
  if (!pending) return gone();
  return html(moderationPage(id, pending, parseAction(url.searchParams.get("do")) ?? "approve"));
}

export async function POST(request: Request) {
  const store = kv();
  if (!store) return html(resultPage("Not switched on", "The COMMENTS store isn't set up on this Worker."), 503);
  // Only the page above posts here.
  if (request.headers.get("Origin") !== new URL(request.url).origin) return html(resultPage("Forbidden", ""), 403);

  const form = await request.formData();
  const id = String(form.get("id") ?? "");
  const action = parseAction(form.get("action"));
  const reply = cleanReply(form.get("reply"));
  const pending = await load(store, id);
  if (!pending) return gone();
  if (!action || (action === "reply" && !reply)) return html(moderationPage(id, pending, "reply"), 400);

  if (action !== "reject") {
    const key = `published:${pending.post}`;
    const comments = asPublishedList(await store.get(key, "json"));
    comments.push(publishedEntry(pending, action === "reply" ? reply : ""));
    await store.put(key, JSON.stringify({ comments }));
  }
  await store.delete(`pending:${id}`);
  console.log(JSON.stringify({ comment: action === "reject" ? "rejected" : "published", post: pending.post }));

  if (action === "reject") return html(resultPage("Rejected", `The comment from ${pending.name} won't be published.`));
  return html(
    resultPage(
      action === "reply" ? "Published with your reply" : "Published",
      `The comment from ${pending.name} shows on the post within a minute or two.`,
      pending.post,
    ),
  );
}
