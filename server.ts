// The Kagi plugin on the server: its store (`kagi.store`), the seeded Kagi thing's switches, its API key saved in Pi's
// vault (only a Secrets token is kept), and its tool methods. The key is decrypted inside one call's `withSecret` and
// sent only to Kagi, never to a worker, page, prompt or transcript. An agent's tool call comes in through its
// reference with Use; a person's Settings part changes the key through Configure (people only).

import { type Ctx, defineFacet, invalid, type PiRoamPrincipal, PluginError } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Secrets, valueUnavailable, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { type ExtractAnswer, KAGI_SWITCHES, KagiKind, messages, type SearchAnswer } from "./contract.ts";
import { isWellFormedApiKey, KagiApiError, kagiExtract, kagiSearch, normalizeApiKey } from "./kagi-api.ts";
import { kagiPlugin } from "./plugin.ts";
import { KagiStore, serveKagiStore } from "./store.ts";

/** A Kagi thing's switches off, every tool on until written: one value per thing. */
const KagiSwitches = kagiPlugin.thingValue(KagiKind, "switches", switchesValue(KAGI_SWITCHES));

/** The switches the kind knows, in its order: the tool switches and `manage` (make, config and switch). */
const KNOWN = [...KAGI_SWITCHES, "manage"] as const;

/** A switch the kind knows: its tool switches and `manage`. */
type SwitchName = (typeof KNOWN)[number];

/** The switches `names` holds that the kind knows, each once, in its order. */
const inOrder = (names: readonly string[]): SwitchName[] => KNOWN.filter((name) => names.includes(name));

/** A Kagi API failure that reaches the caller as a plugin error with its words, never with a key. */
function apiFailure(error: unknown): never {
	if (error instanceof KagiApiError) throw new PluginError(kagiPlugin.id("api"), `kagi: ${error.message}`);
	throw error;
}

export default defineFacet((host) => {
	serveKagiStore(host);
	thingServer(host, KagiKind, {
		values: [KagiSwitches],
		implement: ({ thing, self }) => {
			const secrets = self.get(Secrets, {});
			const store = self.get(KagiStore, {});
			const switches = KagiSwitches.at(self, thing);
			const keyRows = self.liveQuery(store.keySet.ofThing, { thing }, { first: 1 });

			/** Thing `thing`'s saved API key, handed to `use` only inside `withSecret` (its bytes zeroed after). */
			const withKey = async <T>(ctx: Ctx<PiRoamPrincipal>, use: (apiKey: string) => Promise<T>): Promise<T> => {
				const token = await store.tokenOf({ thing }, ctx);
				if (token === null)
					throw new PluginError(
						kagiPlugin.id("no-key"),
						"kagi: No Kagi API key is saved. A person can save one in Kagi Settings.",
					);
				try {
					return await withSecret(secrets, { thing, token }, (bytes) => use(new TextDecoder().decode(bytes)), ctx);
				} catch (error) {
					if (valueUnavailable(error))
						throw new PluginError(
							kagiPlugin.id("key-unavailable"),
							"kagi: The saved Kagi API key can no longer be unlocked. Save the key again in Kagi Settings.",
						);
					throw error;
				}
			};

			return {
				disabled: () => self.derive([switches.value], ([off]) => inOrder(off)),
				hasKey: () => self.derive([keyRows], ([{ rows: found }]) => found.length > 0),
				switchTool: async ({ tool, on }, ctx) => {
					let written: SwitchName[] = [];
					await switches.update((off) => {
						written = inOrder(on ? off.filter((name) => name !== tool) : [...off, tool]);
						return written;
					}, ctx);
					return written;
				},
				setApiKey: async ({ apiKey }, ctx) => {
					const normalized = normalizeApiKey(apiKey);
					if (!isWellFormedApiKey(normalized))
						throw invalid("args", "kagi: That doesn't look like a Kagi API key.", {
							message: messages.message("keyInvalid"),
						});
					const bytes = new TextEncoder().encode(normalized);
					let token: string;
					try {
						token = await secrets.put({ thing, value: bytes }, ctx);
					} finally {
						bytes.fill(0);
					}
					await store.setToken({ thing, token }, ctx);
					// Any earlier secret kept under this thing is an orphan now: drop it once writes queued before landed.
					await secrets.keepOnly({ thing, tokens: [token] }, ctx).catch(() => undefined);
					return { hasKey: true };
				},
				clearApiKey: async (_args, ctx) => {
					await store.clearToken({ thing }, ctx);
					await secrets.keepOnly({ thing }, ctx).catch(() => undefined);
					return { hasKey: false };
				},
				search: async ({ query, limit }, ctx): Promise<SearchAnswer> => {
					if (query.trim() === "") throw invalid("args", "kagi: Query cannot be empty");
					try {
						return await withKey(ctx, (apiKey) => kagiSearch(apiKey, query, limit, ctx.abortSignal));
					} catch (error) {
						return apiFailure(error);
					}
				},
				extract: async ({ urls, timeout }, ctx): Promise<ExtractAnswer> => {
					try {
						return await withKey(ctx, (apiKey) => kagiExtract(apiKey, urls, timeout, ctx.abortSignal));
					} catch (error) {
						return apiFailure(error);
					}
				},
			};
		},
		making: async ({ thing, input }, ctx) => {
			await KagiSwitches.start(thing, inOrder(input.disabled), ctx);
		},
	});
});
