// Approving, replying to and rejecting blog comments from links in Nick's
// email. Each comment that passes screening is kept in the COMMENTS KV
// namespace as "pending:<id>", where <id> is a long random string that only
// appears in Nick's email: holding the link is what lets someone moderate.
// A pending comment expires after PENDING_DAYS, and approving or rejecting it
// deletes it, so each link works once. Approved comments go to
// "published:<post>", which the blog reads (GET /api/comment?post=<post>).
// The commenter's email address is never stored. No Cloudflare imports here,
// so the tests run under plain Node.

import { BLOG, COMMENT_LIMITS, type BlogComment } from "./comment.ts";

export const SITE = "https://prignano.ai";
export const MODERATE_PATH = "/api/comment/moderate";
export const PENDING_DAYS = 30;

/** What KV keeps about a comment waiting for Nick. No email address. */
export type PendingComment = { post: string; title: string; name: string; comment: string; date: string };

/** A comment shown on the blog, in the same shape as src/content/comments/<post>.json. */
export type PublishedComment = { name: string; date: string; comment: string; reply?: string };

export type Action = "approve" | "reply" | "reject";

export type KV = {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
};

const ID = /^[A-Za-z0-9_-]{43}$/;

/** 32 random bytes, base64url: the secret part of the moderation links. */
export function newModerationId() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const isModerationId = (id: string) => ID.test(id);

export function pendingFrom(c: BlogComment, date: Date): PendingComment {
  return { post: c.post, title: c.title, name: c.name, comment: c.comment, date: date.toISOString().slice(0, 10) };
}

export function moderationLinks(id: string, base = SITE) {
  const link = (action: Action) => `${base}${MODERATE_PATH}?id=${id}&do=${action}`;
  return { approve: link("approve"), reply: link("reply"), reject: link("reject") };
}

export function parseAction(value: unknown): Action | null {
  return value === "approve" || value === "reply" || value === "reject" ? value : null;
}

/** Nick's reply as typed, trimmed; empty means no reply. */
export function cleanReply(value: unknown) {
  const text = typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "";
  return text.slice(0, COMMENT_LIMITS.comment);
}

export function publishedEntry(p: PendingComment, reply: string): PublishedComment {
  return { name: p.name, date: p.date, comment: p.comment, ...(reply ? { reply } : {}) };
}

/** Reads a post's published list, tolerating a missing or malformed value. */
export function asPublishedList(value: unknown): PublishedComment[] {
  const list = (value as { comments?: unknown } | null)?.comments;
  return Array.isArray(list) ? (list as PublishedComment[]) : [];
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`)
    .join("");

const STYLE = `
:root{color-scheme:light dark;--bg:#fff;--fg:#1a1a1a;--muted:#666;--line:#ddd;--card:#f6f6f4;--accent:#2f6f4f;--danger:#a33}
@media (prefers-color-scheme:dark){:root{--bg:#121212;--fg:#eee;--muted:#aaa;--line:#333;--card:#1d1d1d;--accent:#7cc79f;--danger:#f08a8a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:640px;margin:0 auto;padding:32px 20px 48px}h1{font-size:1.4rem;margin:0 0 4px}
.muted{color:var(--muted);margin:0 0 20px}.muted a{color:inherit}
blockquote{margin:0 0 24px;padding:16px 18px;background:var(--card);border:1px solid var(--line);border-radius:10px}
blockquote p{margin:0 0 10px}blockquote p:last-child{margin:0}.who{font-weight:600}
form{margin:0 0 16px;padding:16px 18px;border:1px solid var(--line);border-radius:10px}
form.selected{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
label{display:block;font-weight:600;margin:0 0 6px}
textarea{width:100%;min-height:140px;padding:10px;font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:8px}
button{font:inherit;font-weight:600;padding:10px 18px;border-radius:8px;border:0;cursor:pointer;background:var(--accent);color:var(--bg)}
button.reject{background:var(--danger)}form p{margin:0 0 12px}`;

function layout(title: string, body: string) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title)}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;
}

/**
 * The page a link opens. Opening it changes nothing (mail scanners open links
 * too); each choice is a button that posts back to the same address.
 */
export function moderationPage(id: string, p: PendingComment, selected: Action) {
  const postUrl = `${BLOG}/posts/${p.post}/`;
  const form = (action: Action, inner: string) =>
    `<form method="post"${action === selected ? ' class="selected"' : ""}><input type="hidden" name="id" value="${escape(id)}"><input type="hidden" name="action" value="${action}">${inner}</form>`;
  const body = `
<h1>Comment from ${escape(p.name)}</h1>
<p class="muted">On <a href="${escape(postUrl)}">${escape(p.title || p.post)}</a>, ${escape(p.date)}. Not published yet.</p>
<blockquote><p class="who">${escape(p.name)}</p>${paragraphs(p.comment)}</blockquote>
${form("approve", `<p>Show it under the post as it is.</p><button type="submit">Approve</button>`)}
${form("reply", `<label for="reply">Your public reply</label><p><textarea id="reply" name="reply" maxlength="${COMMENT_LIMITS.comment}" required${selected === "reply" ? " autofocus" : ""}></textarea></p><button type="submit">Approve with reply</button>`)}
${form("reject", `<p>Don't publish it. This can't be undone, but the email stays in your inbox.</p><button type="submit" class="reject">Reject</button>`)}`;
  return layout(`Comment from ${p.name}`, body);
}

export function resultPage(heading: string, detail: string, post?: string) {
  const link = post ? ` <a href="${escape(`${BLOG}/posts/${post}/#comments-title`)}">See the post</a>.` : "";
  return layout(heading, `<h1>${escape(heading)}</h1><p class="muted">${escape(detail)}${link}</p>`);
}
