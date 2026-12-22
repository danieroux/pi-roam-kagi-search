// The Kagi tools on a session's worker, behind code mode in the kind's namespace (`kagi__kagi`): `search` and
// `extract`, each calling the thing in effect's method (the server holds the key in Pi's vault and makes the
// request). `switchedTools` checks at the call that the thing is still the nearest, with Use and the switch on. Each
// tool opens the nearest Kagi thing with Use (`getThingWith`), so the server decides every call.

import { agentTool, type Ctx, forbidden, idOf, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith, type Holding } from "@earendil-works/pi-roam/v1/worker/harness";
import { ExtractAnswer, KagiExtractInput, type KagiId, KagiKind, KagiSearchInput, SearchAnswer } from "./contract.ts";

/** The namespace's one line in every request's `codemode` section. */
export const KAGI_DESCRIPTION = "Kagi: search the web and extract pages as markdown through the official Kagi APIs.";

/**
 * What every Kagi tool needs, on demand (`api("kagi__kagi")`): when to use each and where the API key comes from.
 * Under code mode's 400 characters.
 */
export const KAGI_INSTRUCTIONS =
	"Use kagi__kagi__search when current web search results would help answer a request; it returns titles, URLs and " +
	"snippets. Use kagi__kagi__extract only when full page markdown is actually needed: it takes 1-10 HTTPS URLs and " +
	"may incur additional Kagi API charges. Both need a Kagi API key that a person saves in Kagi Settings.";

/** The holding as the tools read it: its value now. */
export type Held = { readonly value: Holding | undefined | null };

/** The id of the Kagi thing in effect: the holding's nearest; refused while none is held. */
function inEffect(held: Held): KagiId {
	const nearest = held.value?.things.get(KagiKind.name)?.at(-1);
	const thing = nearest === undefined ? undefined : idOf(KagiKind, nearest);
	if (thing === undefined) throw forbidden("kagi: no Kagi thing is in effect here");
	return thing;
}

/** The Kagi thing in effect for this call, with Use (the tool methods). */
const using = (held: Held, ctx: Ctx<PiRoamPrincipal>) => getThingWith(KagiKind, inEffect(held), "use", ctx);

/** The Kagi tools over the holding `held`. */
export function kagiTools(held: Held) {
	return [
		defineTool({
			name: agentTool(KagiKind.name, "search"),
			description:
				"Search the web using the official Kagi Search API. Returns result titles, URLs, snippets and related " +
				"searches; `limit` is 1 to 50 (10 without). Needs a Kagi API key saved in Kagi Settings; each search " +
				"may count toward your Kagi API usage.",
			parameters: KagiSearchInput,
			structuredOutputSchema: SearchAnswer,
			replay: "safe",
			execute: async ({ query, limit }, _api, context) => {
				const args = { query, ...(limit === undefined ? {} : { limit }) };
				const answer = await chord(async (ctx) => (await using(held, ctx)).search(args, ctx), context);
				return { ...answered(answer), output: [{ type: "text" as const, text: answer.text }] };
			},
		}),
		defineTool({
			name: agentTool(KagiKind.name, "extract"),
			description:
				"Extract page contents as markdown using the official Kagi Extract API. `urls` are 1 to 10 HTTPS URLs " +
				"and `timeout` is Kagi's own extraction wait in seconds (0.5 to 10). Use only when page content is " +
				"actually needed: each extraction may incur additional Kagi API charges. Needs a Kagi API key saved " +
				"in Kagi Settings.",
			parameters: KagiExtractInput,
			structuredOutputSchema: ExtractAnswer,
			replay: "safe",
			execute: async ({ urls, timeout }, _api, context) => {
				const args = { urls, ...(timeout === undefined ? {} : { timeout }) };
				const answer = await chord(async (ctx) => (await using(held, ctx)).extract(args, ctx), context);
				return { ...answered(answer), output: [{ type: "text" as const, text: answer.text }] };
			},
		}),
	];
}
