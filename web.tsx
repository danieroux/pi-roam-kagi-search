// The Kagi plugin on the page: its kind's Settings face (`switchesPage`: its tool switches, then the API key field),
// and its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, SearchIcon, type ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import type { ComponentType } from "react";
import { KAGI_SWITCHES, KagiKind } from "./contract.ts";
import { KagiKeySettings } from "./kagi-key-settings.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	switchesPage(self, KagiKind, {
		makeRow: CheckRow,
		title: messages.message("kindTitle"),
		icon: SearchIcon,
		switches: KAGI_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: {
			search: { label: messages.message("toolSearch"), line: messages.message("toolSearchLine") },
			extract: { label: messages.message("toolExtract"), line: messages.message("toolExtractLine") },
		},
		// The Settings part is generic over the kind `switchesPage` was given; the field reads the Kagi kind's own.
		more: KagiKeySettings as unknown as ComponentType<ThingSettingsProps>,
	});
});
