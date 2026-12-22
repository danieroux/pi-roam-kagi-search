// The Kagi plugin on a session's worker: the Kagi tools (`tools.ts`) through the Kagi thing in effect, each while its
// switch is on (`switchedTools`), named under the kind with its own make, config, switch and configure (`switchesTools`).

import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { HeldThings, switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { KAGI_SWITCHES, KagiKind } from "./contract.ts";
import { kagiPlugin } from "./plugin.ts";
import { KAGI_DESCRIPTION, KAGI_INSTRUCTIONS, kagiTools } from "./tools.ts";

export default defineFacet((host) => {
	contribute(host, kagiPlugin.id("agent"), (self) => {
		const held = self.registry(HeldThings);
		switchedTools(self, KagiKind, kagiTools(held));
		switchesTools(self, KagiKind, {
			description: KAGI_DESCRIPTION,
			instructions: KAGI_INSTRUCTIONS,
			names: KAGI_SWITCHES,
			seed: "Kagi",
		});
	});
});
