// The Kagi plugin's texts people read: its kind's title and ticks, its tools switches and its API key field.

import { kagiPlugin } from "./plugin.ts";

/** The Kagi plugin's texts, by key. */
export const messages = kagiPlugin.messages({
	en: {
		kindTitle: "Kagi",
		tickRead: "Read",
		tickUse: "Use",
		tickEdit: "Edit",
		tickConfigure: "Configure key",
		toolsNote:
			"Kagi Search and Extract through the official Kagi APIs. The API key is kept in Pi's vault and is never shown again.",
		toolsHidden: "Disabled here: agents here and below get no Kagi tools.",
		toolSearch: "Search the web with Kagi",
		toolSearchLine: "Returns titles, URLs and snippets; each search may count toward your Kagi API usage.",
		toolExtract: "Extract pages with Kagi",
		toolExtractLine: "Returns page markdown; each extraction may incur additional Kagi API charges.",
		keyHeading: "Kagi API key",
		keySaved: "A Kagi API key is saved in Pi's vault.",
		keyMissing: "No Kagi API key is saved. Get one from kagi.com/api/keys, then save it here.",
		keyLabel: "Kagi API key",
		keyPlaceholder: "Paste a Kagi API key",
		saveKey: "Save key",
		clearKey: "Remove key",
		keyInvalid: "That doesn't look like a Kagi API key.",
		keySavedNow: "Kagi API key saved.",
		keyCleared: "Kagi API key removed.",
	},
});
