// The Kagi kind on the server: one seeded thing at Pi with every tool switch on; an Editor saves and removes the API
// key through Configure (in Pi's vault, only a token kept), a Viewer reads hasKey only; an Editor flips a switch; the
// session's agent with Use searches and extracts through the saved key (Kagi's HTTP API answered by a stand-in fetch).
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	defineFacet,
	type PiRoamPrincipal,
	PluginError,
	type PluginFacet,
	until,
} from "@earendil-works/pi-roam/v1";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import { ids, type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { KagiKind } from "../contract.ts";
import { kagiPlugin } from "../plugin.ts";
import kagiServer from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** The fake vault's secrets: the token the stub's put answered, its thing, and its plaintext bytes. */
const vault = new Map<string, { thing: string; value: Uint8Array }>();
let minted = 0;

/**
 * A vault that keeps each secret's bytes in memory, token-bound to its thing, and implements what the Kagi server
 * uses: put, get, keepOnly and remove.
 */
const FakeVault: PluginFacet<PiRoamPrincipal> = {
	name: "kagi.test-vault",
	facet: defineFacet((host) => {
		host.serve(Secrets, () => ({
			put: async ({ thing, value }) => {
				const token = `token-${++minted}`;
				vault.set(token, { thing, value: Uint8Array.from(value) });
				return token;
			},
			get: async ({ thing, token }) => {
				const entry = vault.get(token);
				if (entry === undefined || entry.thing !== thing)
					throw new PluginError("pi.secrets.item-missing", "no such secret");
				return Uint8Array.from(entry.value);
			},
			replace: async () => null,
			remove: async ({ token }) => {
				vault.delete(token);
				return null;
			},
			keepOnly: async ({ thing, tokens }) => {
				const keep = new Set(tokens ?? []);
				for (const [token, entry] of vault) if (entry.thing === thing && !keep.has(token)) vault.delete(token);
				return null;
			},
			seal: async () => {
				throw new Error("seal is not used by the Kagi server");
			},
			unseal: async () => {
				throw new Error("unseal is not used by the Kagi server");
			},
			stageRecoveryKey: async () => {
				throw new Error("stageRecoveryKey is not used by the Kagi server");
			},
			unstageRecoveryKey: async () => null,
		}));
	}),
};

/** The bytes a token in the fake vault holds, as text. */
function vaultValue(token: string): string | undefined {
	const entry = vault.get(token);
	return entry === undefined ? undefined : new TextDecoder().decode(entry.value);
}

/** Answers `fetch` with `status` and JSON `body`, recording every request. */
function stubFetch(
	status: number,
	body: unknown,
): { requests: { url: string; init: RequestInit | undefined }[]; restore: () => void } {
	const realFetch = globalThis.fetch;
	const requests: { url: string; init: RequestInit | undefined }[] = [];
	globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
		requests.push({ url: String(input), init });
		return new Response(JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json" },
		});
	}) as typeof fetch;
	return {
		requests,
		restore: () => {
			globalThis.fetch = realFetch;
		},
	};
}

let k: KindServer<typeof KagiKind>;

/** The seeded Kagi thing's id (made by the kind's seed when it registers). */
function seeded(): Promise<string> {
	return k.host.root(async (ctx) => {
		const one = await ctx.get(OneThing, { kind: KagiKind.name });
		await until(one.thing, (id) => id !== "", within("the seeded Kagi thing", ctx));
		return one.thing.value;
	}, context);
}

beforeEach(async () => {
	vault.clear();
	minted = 0;
	k = await kindServer({ name: kagiPlugin.name, root: ROOT, server: kagiServer }, KagiKind, context, [FakeVault]);
});
afterEach(() => k.close());

describe("the seeded Kagi thing", () => {
	it("is one thing in Pi with every switch on and no key saved", async () => {
		const thing = await seeded();
		const ann = await k.person("Ann");
		await k.holding(ann, k.pi, thing as never, async (ref, ctx) => {
			await until(ref.hasKey!, (has) => has === false, within("no key saved", ctx));
			await until(ref.disabled!, (off) => off.length === 0, within("every switch on", ctx));
		});
	});
});

describe("the API key", () => {
	it("is saved by an Editor through Configure, kept in the vault as a token, and removed again", async () => {
		const thing = await seeded();
		const ann = await k.person("Ann");
		await k.holding(ann, k.pi, thing as never, async (ref, ctx) => {
			const saved = await ref.setApiKey!({ apiKey: "  Bearer sk-test-1234567890  " }, ctx);
			assert.deepEqual(saved, { hasKey: true });
			await until(ref.hasKey!, (has) => has === true, within("a key saved", ctx));
			assert.equal(vault.size, 1, "one token in the vault");
			const [[token, entry]] = [...vault];
			assert.equal(entry!.thing, thing, "bound to the Kagi thing");
			assert.equal(vaultValue(token!), "sk-test-1234567890", "the normalized key, never the raw text");
			const removed = await ref.clearApiKey!({}, ctx);
			assert.deepEqual(removed, { hasKey: false });
			await until(ref.hasKey!, (has) => has === false, within("the key removed", ctx));
			assert.equal(vault.size, 0, "the vault's token is gone");
		});
	});

	it("refuses a key that doesn't look like one and leaves the vault as it was", async () => {
		const thing = await seeded();
		const ann = await k.person("Ann");
		await k.holding(ann, k.pi, thing as never, async (ref, ctx) => {
			await assert.rejects(
				ref.setApiKey!({ apiKey: "short" }, ctx),
				/kagi: That doesn't look like a Kagi API key\./,
			);
			assert.equal(vault.size, 0);
			await until(ref.hasKey!, (has) => has === false, within("no key saved", ctx));
		});
	});

	it("is out of a Viewer's reach: a Viewer reads hasKey and has no Configure or Edit", async () => {
		const thing = await seeded();
		const vic = await k.person("Vic");
		await k.role(k.pi, thing as never, { kind: "person", person: vic.person }, "viewer");
		await k.holding(vic, k.pi, thing as never, async (ref, ctx) => {
			assert.equal(ref.setApiKey, undefined);
			assert.equal(ref.clearApiKey, undefined);
			assert.equal(ref.switchTool, undefined);
			await until(ref.hasKey!, (has) => has === false, within("no key saved", ctx));
		});
	});
});

describe("the tool switches", () => {
	it("are flipped by an Editor through Edit and listed in the kind's order", async () => {
		const thing = await seeded();
		const ann = await k.person("Ann");
		await k.holding(ann, k.pi, thing as never, async (ref, ctx) => {
			assert.deepEqual(await ref.switchTool!({ tool: "extract", on: false }, ctx), ["extract"]);
			assert.deepEqual(await ref.switchTool!({ tool: "search", on: false }, ctx), ["search", "extract"]);
			await until(ref.disabled!, (off) => off.join(",") === "search,extract", within("both off", ctx));
			assert.deepEqual(await ref.switchTool!({ tool: "search", on: true }, ctx), ["extract"]);
			assert.deepEqual(await ref.switchTool!({ tool: "extract", on: true }, ctx), []);
			await until(ref.disabled!, (off) => off.length === 0, within("both on", ctx));
		});
	});
});

describe("the agent's methods", () => {
	it("give search and extract through Use to the session's agent in its workspace", async () => {
		const thing = await seeded();
		const session = ids.session("s1");
		const workspace = await k.workspace(session);
		await k.holding({ kind: "worker", session }, workspace, thing as never, async (ref) => {
			assert.notEqual(ref.search, undefined, "search given by Use");
			assert.notEqual(ref.extract, undefined, "extract given by Use");
			assert.equal(ref.switchTool, undefined, "Edits are not the agent's");
			assert.equal(ref.setApiKey, undefined, "Configure is not the agent's");
		});
	});

	it("search without a saved key is refused with the plugin's message", async () => {
		const thing = await seeded();
		const session = ids.session("s1");
		const workspace = await k.workspace(session);
		await k.holding({ kind: "worker", session }, workspace, thing as never, async (ref, ctx) => {
			await assert.rejects(ref.search!({ query: "hello" }, ctx), /kagi: No Kagi API key is saved/);
			await assert.rejects(ref.extract!({ urls: ["https://a.example/"] }, ctx), /kagi: No Kagi API key is saved/);
		});
	});

	it("search sends the saved key and the query to Kagi's Search API and returns the formatted results", async () => {
		const fake = stubFetch(200, {
			meta: { trace: "t-1", ms: 42 },
			data: {
				search: [{ url: "https://a.example/", title: "A", snippet: "first hit" }],
				related_search: [{ props: { question: "more about it" } }],
			},
		});
		try {
			const thing = await seeded();
			const ann = await k.person("Ann");
			await k.holding(ann, k.pi, thing as never, async (ref, ctx) => {
				await ref.setApiKey!({ apiKey: "sk-test-1234567890" }, ctx);
			});
			const session = ids.session("s1");
			const workspace = await k.workspace(session);
			await k.holding({ kind: "worker", session }, workspace, thing as never, async (ref, ctx) => {
				const answer = await ref.search!({ query: "hello" }, ctx);
				assert.match(answer.text, /## Search Results/);
				assert.match(answer.text, /### 1\. A/);
				assert.match(answer.text, /\*\*URL:\*\* https:\/\/a\.example\//);
				assert.match(answer.text, /first hit/);
				assert.match(answer.text, /## Related Searches/);
				assert.equal(answer.query, "hello");
				assert.equal(answer.resultCount, 1);
				assert.equal(answer.relatedCount, 1);
				assert.equal(answer.trace, "t-1");
				assert.equal(answer.ms, 42);
			});
			assert.equal(fake.requests.length, 1, "one request to Kagi");
			const [{ url, init }] = fake.requests;
			assert.equal(url, "https://kagi.com/api/v1/search");
			const headers = init?.headers as Record<string, string>;
			assert.equal(headers.Authorization, "Bearer sk-test-1234567890");
			assert.deepEqual(JSON.parse(String(init?.body)), { query: "hello", workflow: "search", limit: 10 });
		} finally {
			fake.restore();
		}
	});

	it("Kagi's refusal comes back as a plugin error with its words and never the key", async () => {
		const fake = stubFetch(401, { meta: { trace: "t-2" }, error: "bad key" });
		try {
			const thing = await seeded();
			const ann = await k.person("Ann");
			await k.holding(ann, k.pi, thing as never, async (ref, ctx) => {
				await ref.setApiKey!({ apiKey: "sk-test-1234567890" }, ctx);
			});
			const session = ids.session("s1");
			const workspace = await k.workspace(session);
			await k.holding({ kind: "worker", session }, workspace, thing as never, async (ref, ctx) => {
				await assert.rejects(ref.search!({ query: "hello" }, ctx), (error: unknown) => {
					assert.ok(error instanceof PluginError);
					assert.match(error.message, /Invalid Kagi API key \(trace: t-2\)/);
					assert.ok(!error.message.includes("sk-test-1234567890"), "never the key");
					return true;
				});
			});
		} finally {
			fake.restore();
		}
	});

	it("extract dedupes HTTPS URLs, sends the pages and formats what Kagi returns", async () => {
		const fake = stubFetch(200, {
			meta: { trace: "t-3", ms: 7 },
			data: [{ url: "https://a.example/", markdown: "# Page A\n\nHello." }],
			errors: [{ code: "page_error", url: "https://b.example/", message: "blocked", location: "b" }],
		});
		try {
			const thing = await seeded();
			const ann = await k.person("Ann");
			await k.holding(ann, k.pi, thing as never, async (ref, ctx) => {
				await ref.setApiKey!({ apiKey: "sk-test-1234567890" }, ctx);
			});
			const session = ids.session("s1");
			const workspace = await k.workspace(session);
			await k.holding({ kind: "worker", session }, workspace, thing as never, async (ref, ctx) => {
				const answer = await ref.extract!(
					{ urls: ["https://a.example/", "https://a.example/"], timeout: 2.5 },
					ctx,
				);
				assert.match(answer.text, /## Extracted Pages/);
				assert.match(answer.text, /# Page A/);
				assert.match(answer.text, /## Extraction Errors/);
				assert.match(answer.text, /- page_error \(b\): blocked/);
				assert.deepEqual(answer.urls, ["https://a.example/"]);
				assert.equal(answer.pageCount, 1);
				assert.equal(answer.errorCount, 1);
			});
			const [{ url, init }] = fake.requests;
			assert.equal(url, "https://kagi.com/api/v1/extract");
			assert.deepEqual(JSON.parse(String(init?.body)), {
				pages: [{ url: "https://a.example/" }],
				timeout: 2.5,
			});
		} finally {
			fake.restore();
		}
	});

	it("extract refuses a URL that is not HTTPS before calling Kagi", async () => {
		const fake = stubFetch(200, {});
		try {
			const thing = await seeded();
			const ann = await k.person("Ann");
			await k.holding(ann, k.pi, thing as never, async (ref, ctx) => {
				await ref.setApiKey!({ apiKey: "sk-test-1234567890" }, ctx);
			});
			const session = ids.session("s1");
			const workspace = await k.workspace(session);
			await k.holding({ kind: "worker", session }, workspace, thing as never, async (ref, ctx) => {
				await assert.rejects(
					ref.extract!({ urls: ["http://a.example/"] }, ctx),
					/Kagi Extract API requires HTTPS URLs/,
				);
			});
			assert.equal(fake.requests.length, 0, "nothing sent");
		} finally {
			fake.restore();
		}
	});
});
