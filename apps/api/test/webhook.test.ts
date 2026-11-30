import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { parsePullRequestEvent, verifySignature } from "../src/github/webhook.js";

const SECRET = "s3cr3t";
function sign(body: string): string {
  return "sha256=" + createHmac("sha256", SECRET).update(body).digest("hex");
}

describe("verifySignature", () => {
  const body = JSON.stringify({ hello: "world" });

  it("accepts a correct signature", () => {
    expect(verifySignature(SECRET, body, sign(body))).toBe(true);
  });

  it("rejects tampered bodies, wrong secrets, and missing/short signatures", () => {
    expect(verifySignature(SECRET, body + "x", sign(body))).toBe(false);
    expect(verifySignature("other", body, sign(body))).toBe(false);
    expect(verifySignature(SECRET, body, undefined)).toBe(false);
    expect(verifySignature(SECRET, body, "sha256=abc")).toBe(false);
    expect(verifySignature("", body, sign(body))).toBe(false);
  });
});

describe("parsePullRequestEvent", () => {
  const base = {
    action: "opened",
    number: 5,
    pull_request: { number: 5, title: "Add x", user: { login: "octocat" } },
    repository: { name: "widget", owner: { login: "acme" } },
  };

  it("extracts repo, number, title, and author", () => {
    expect(parsePullRequestEvent(base)).toEqual({
      shouldReview: true,
      repo: { owner: "acme", name: "widget" },
      number: 5,
      title: "Add x",
      author: "octocat",
    });
  });

  it("marks reviewable vs non-reviewable actions", () => {
    expect(parsePullRequestEvent({ ...base, action: "synchronize" }).shouldReview).toBe(true);
    expect(parsePullRequestEvent({ ...base, action: "closed" }).shouldReview).toBe(false);
  });

  it("throws on malformed payloads", () => {
    expect(() => parsePullRequestEvent({ action: "opened" })).toThrow();
  });
});
