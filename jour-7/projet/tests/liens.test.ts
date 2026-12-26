import assert from "node:assert/strict";
import { it } from "node:test";
import { createLink } from "../src/liens.ts";

it("crée un lien", () => {
  assert.deepEqual(createLink("cours", "https://example.com/"), { code: "cours", url: "https://example.com/" });
});

it("refuse un code trop court ou une adresse dangereuse", () => {
  assert.throws(() => createLink("a", "https://example.com/"));
  assert.throws(() => createLink("cours", "javascript:alert(1)"));
});
