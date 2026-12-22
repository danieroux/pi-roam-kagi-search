// The Kagi kind (`kagi.kagi`): one settings thing that holds the Kagi API key (in Pi's vault, never in its state) and
// gives the agents `kagi__kagi__search` and `kagi__kagi__extract` while a Kagi thing is in effect and the tool is on.
// Edit switches the tools (people at Editor, agents at Admin: it changes what agents may do); Configure (people at
// Editor) saves or removes the API key; Use (the agents', Viewer) gives the tools. Read shows the switches and whether a
// key is saved, never the key. Seeded in Pi as "Kagi". Data only: every facet imports it.

import {
	admin,
	arr,
	bool,
	editor,
	type IdOf,
	int,
	method,
	num,
	obj,
	opt,
	type Static,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { AgentTools, switchSchemas } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { kagiPlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The Kagi tools' switches, in the order Settings shows them (each the last part of its tool's name). */
export const KAGI_SWITCHES = ["search", "extract"] as const;

const { Tool, Disabled } = switchSchemas(KAGI_SWITCHES);

/** A Kagi tools switch, or `manage` (the kind's own make, config and switch tools). */
export type KagiSwitch = Static<typeof Tool>;

/** The switches off. */
export type KagiDisabled = Static<typeof Disabled>;

/** A Kagi search query: the official Search API takes the words to look for. */
export const KagiQuery = str({ min: 1, max: 4000 });

/** How many results `search` returns: 1 to 50; 10 without. */
export const KagiLimit = int({ min: 1, max: 50 });

/** HTTPS URLs `extract` takes: 1 to 10 per call. */
export const KagiUrls = arr(str({ min: 1, max: 4096 }), { min: 1, max: 10 });

/** The Extract API's own timeout in seconds: 0.5 to 10. */
export const KagiTimeout = num({ min: 0.5, max: 10 });

/** A key as typed into Settings: checked by the server after `Bearer ` and spaces are trimmed. */
export const KagiKey = str({ min: 1, max: 1024 });

/** What `search` takes. */
export const KagiSearchInput = obj({ query: KagiQuery, limit: opt(KagiLimit) });

/** What `extract` takes. */
export const KagiExtractInput = obj({ urls: KagiUrls, timeout: opt(KagiTimeout) });

/** What `search` answers: the formatted results, as text and as the model sees them, and their counts. */
export const SearchAnswer = obj({
	text: str(),
	query: str(),
	resultCount: int(),
	relatedCount: int(),
	trace: opt(str()),
	ms: opt(num()),
});

/** What `search` answers (see `SearchAnswer`). */
export type SearchAnswer = Static<typeof SearchAnswer>;

/** What `extract` answers: the formatted pages, as text and as the model sees them, and their counts. */
export const ExtractAnswer = obj({
	text: str(),
	urls: arr(str()),
	pageCount: int(),
	errorCount: int(),
	trace: opt(str()),
	ms: opt(num()),
});

/** What `extract` answers (see `ExtractAnswer`). */
export type ExtractAnswer = Static<typeof ExtractAnswer>;

/** Whether a key is saved. */
export const KeyState = obj({ hasKey: bool() });

/**
 * Kagi: one thing in Pi, holding the API key in Pi's vault and giving the agents Kagi Search and Extract while its
 * switches are on. Read shows the switches and whether a key is saved; Use gives the agent tools; Edit switches them;
 * Configure (people only) saves or removes the key. Seeded as "Kagi", overridable at a place (`override: true`).
 */
export const KagiKind = kagiPlugin.thing("kagi", {
	implements: AgentTools,
	version: 1,
	make: { atLeast: { people: editor, agents: admin } },
	override: true,
	state: { disabled: Disabled, hasKey: bool() },
	methods: {
		/** One switch flipped in its value's transaction, the others kept: two at once both hold. */
		switchTool: method(obj({ tool: Tool, on: bool() }), Disabled),
		/** Saves `apiKey` in Pi's vault (replacing any earlier one); answers `{ hasKey: true }`. People only. */
		setApiKey: method(obj({ apiKey: KagiKey }), KeyState),
		/** Removes the saved API key from Pi's vault; answers `{ hasKey: false }`. People only. */
		clearApiKey: method(obj({}), KeyState),
		/** Searches the web with the official Kagi Search API; needs a saved key. */
		search: method(KagiSearchInput, SearchAnswer),
		/** Extracts HTTPS pages as markdown with the official Kagi Extract API; needs a saved key. */
		extract: method(KagiExtractInput, ExtractAnswer),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["disabled", "hasKey"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["read", "search", "extract"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			gives: ["read", "switchTool"],
			atLeast: { people: editor, agents: admin },
		},
		configure: {
			label: messages.message("tickConfigure"),
			for: "people",
			gives: ["setApiKey", "clearApiKey"],
			atLeast: editor,
		},
	},
	input: obj({ disabled: Disabled }),
	seed: { name: "Kagi", input: { disabled: [] } },
});

/** A Kagi thing's id. */
export type KagiId = IdOf<typeof KagiKind>;

/** A Kagi thing's id as a schema. */
export const KagiId = str<KagiId>();
