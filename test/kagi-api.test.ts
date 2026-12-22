// The Kagi API helpers: the key as a person types it, the keys sent, and a network failure mapped to KagiApiError.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { isWellFormedApiKey, KagiApiError, kagiSearch, normalizeApiKey } from "../kagi-api.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

it("normalizeApiKey strips spaces and one Bearer prefix, case-insensitively", () => {
	assert.equal(normalizeApiKey("  Bearer sk-123  "), "sk-123");
	assert.equal(normalizeApiKey("bearer sk-123"), "sk-123");
	assert.equal(normalizeApiKey("sk-123 "), "sk-123");
});

it("isWellFormedApiKey takes 10 to 1024 visible characters and refuses whitespace and control characters", () => {
	assert.equal(isWellFormedApiKey("sk-test-1234567890"), true);
	assert.equal(isWellFormedApiKey("short"), false);
	assert.equal(isWellFormedApiKey("sk-test 1234567890"), false);
	assert.equal(isWellFormedApiKey("sk-test\t1234567890"), false);
	assert.equal(isWellFormedApiKey("sk-test-1234" + String.fromCharCode(0x1f) + "567890"), false);
	assert.equal(isWellFormedApiKey("sk-test-1234" + String.fromCharCode(0x7f) + "567890"), false);
	assert.equal(isWellFormedApiKey("a".repeat(1024)), true);
	assert.equal(isWellFormedApiKey("a".repeat(1025)), false);
});

it("kagiSearch turns a network failure into a KagiApiError that never carries the key", async () => {
	globalThis.fetch = (async () => {
		throw new TypeError("fetch failed");
	}) as typeof fetch;
	await assert.rejects(kagiSearch("sk-test-1234567890", "hello", 5), (error: unknown) => {
		assert.ok(error instanceof KagiApiError);
		assert.match(error.message, /Could not reach the Kagi API: fetch failed/);
		assert.ok(!error.message.includes("sk-test-1234567890"), "never the key");
		return true;
	});
});
