// The Kagi plugin's store (`kagi.store`): each Kagi thing's Secrets token for its API key (never the key itself), and
// whether one is saved. Server code only; it checks no caller (the things layer admits the thing's holders). The key
// bytes stay in Pi's Secrets vault; the token is bound to the Kagi thing.

import {
	bool,
	eq,
	type FacetHost,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	str,
	ThingId,
	union,
} from "@earendil-works/pi-roam/v1";
import { kagiPlugin } from "./plugin.ts";

/** Each Kagi thing's Secrets token, by thing. The key itself is never stored here. */
const KeyTokens = kagiPlugin.table("key-tokens", {
	version: 1,
	columns: { thing: ThingId, token: str() },
	key: ["thing"],
});

/**
 * The Kagi store: the Secrets token of a thing's API key, its writes and whether one is saved. A saved key's status is
 * read live (`keySet`); the value never passes through here.
 */
export const KagiStore = kagiPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** Thing `thing`'s Secrets token; `null` when no key is saved. */
		tokenOf: method(obj({ thing: ThingId }), union([str(), nul()])),
		/** Saves `token` for thing `thing`, replacing any earlier one. */
		setToken: method(obj({ thing: ThingId, token: str() })),
		/** Removes thing `thing`'s token row (none: nothing). */
		clearToken: method(obj({ thing: ThingId })),
		/** Whether thing `thing` has a saved key, live (`ofThing`: its row, none while no key is saved). */
		keySet: queries(obj({ saved: bool() }), { ofThing: obj({ thing: ThingId }) }),
	},
});

/** Serves `KagiStore` on `host`. */
export function serveKagiStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(KagiStore, (_params, self) => {
		const tokens = self.table(KeyTokens);
		return {
			tokenOf: ({ thing }, ctx) => self.tx(async (tx) => (await tx.get(tokens, { thing }))?.token ?? null, ctx),
			setToken: ({ thing, token }, ctx) =>
				self.tx(async (tx) => {
					tx.put(tokens, { thing, token });
					return null;
				}, ctx),
			clearToken: ({ thing }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(tokens, { thing });
					return null;
				}, ctx),
			keySet: self.queries(
				tokens,
				{ map: ({ token }) => ({ saved: token !== "" }), reads: ["token"] },
				{
					ofThing: ({ thing }: { thing: ThingId }) => query(KeyTokens).where((row) => eq(row.thing, thing)),
				},
			),
		};
	});
}
