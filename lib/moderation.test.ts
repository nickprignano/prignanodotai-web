import assert from "node:assert/strict";
import { test } from "node:test";
import type { BlogComment } from "./comment.ts";
import {
  asPublishedList,
  cleanReply,
  isModerationId,
  moderationLinks,
  moderationPage,
  newModerationId,
  parseAction,
  pendingFrom,
  publishedEntry,
} from "./moderation.ts";

const c: BlogComment = { post: "stay-human", title: "Stay Human", name: "Ada", email: "ada@example.org", comment: "Hi <b>there</b>" };
const date = new Date("2026-12-09T12:00:00Z");

test("ids are long, random and URL-safe", () => {
  const a = newModerationId();
  assert.ok(isModerationId(a));
  assert.notEqual(a, newModerationId());
  assert.equal(isModerationId("../published:stay-human"), false);
  assert.equal(isModerationId(""), false);
});

test("the stored comment never holds the commenter's email", () => {
  const p = pendingFrom(c, date);
  assert.deepEqual(p, { post: "stay-human", title: "Stay Human", name: "Ada", comment: "Hi <b>there</b>", date: "2026-12-09" });
  assert.ok(!JSON.stringify(p).includes("@"));
});

test("links name the action", () => {
  const l = moderationLinks("abc");
  assert.equal(l.approve, "https://prignano.ai/api/comment/moderate?id=abc&do=approve");
  assert.match(l.reply, /do=reply$/);
  assert.match(l.reject, /do=reject$/);
});

test("actions and replies are checked", () => {
  assert.equal(parseAction("approve"), "approve");
  assert.equal(parseAction("delete"), null);
  assert.equal(cleanReply("  Thanks!\r\n "), "Thanks!");
  assert.equal(cleanReply(undefined), "");
});

test("published entries match the blog's JSON shape", () => {
  const p = pendingFrom(c, date);
  assert.deepEqual(publishedEntry(p, ""), { name: "Ada", date: "2026-12-09", comment: "Hi <b>there</b>" });
  assert.equal(publishedEntry(p, "Thanks").reply, "Thanks");
  assert.deepEqual(asPublishedList(null), []);
  assert.deepEqual(asPublishedList({ comments: "nope" }), []);
  assert.equal(asPublishedList({ comments: [publishedEntry(p, "")] }).length, 1);
});

test("the page escapes the comment and only changes things by POST", () => {
  const page = moderationPage(newModerationId(), pendingFrom({ ...c, name: '<script>x</script>' }, date), "reply");
  assert.ok(!page.includes("<b>there</b>") && page.includes("&lt;b&gt;there&lt;/b&gt;"));
  assert.ok(!page.includes("<script>"));
  assert.equal(page.match(/<form method="post"/g)?.length, 3);
  assert.match(page, /class="selected"><input type="hidden" name="id" value="[^"]+"><input type="hidden" name="action" value="reply">/);
});
