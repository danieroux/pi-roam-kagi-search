// The API key Settings part on page stand-ins: it shows whether a key is saved, saves the typed key through Configure
// and removes it again, live; with the screen read-only it shows the state and offers no field.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { useThing } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { KagiKind } from "../contract.ts";
import { KagiKeySettings } from "../kagi-key-settings.tsx";

const pi = ids.workspace("pi");
const kagi = ids.thing("k1", KagiKind);
/** A part's route: none. */
const NO_ROUTE = { value: undefined, inner: [], go: () => {}, replace: () => {} };
/** The part follows no state member of its own: it watches what the Read tick gives. */
const READ = [] as const;

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

type Opened = {
	readonly on: PageStandIns;
	/** The keys the page sent to setApiKey, as typed. */
	readonly saved: string[];
	/** The state the stand-in answers for hasKey: the test sets it from elsewhere. */
	readonly hasKey: ReturnType<typeof standInValue<boolean>>;
};

/** Opens the part for a person with Read and Configure; readOnly: as a screen that writes elsewhere draws it. */
async function opened(readOnly = false): Promise<Opened> {
	const hasKey = standInValue<boolean>(false);
	const off = standInValue<("search" | "extract" | "manage")[]>([]);
	const saved: string[] = [];
	page = await pageStandIns(
		{
			builtIns: ["things", "transcript", "mentions", "preferences"],
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Pi",
				things: [{ thing: kagi, kind: KagiKind.name, name: "Kagi", ticks: ["read", "configure"] }],
			},
			serve: [
				standIn(KagiKind, ({ self, answer }) => ({
					disabled: () => off.watch(self),
					hasKey: () => hasKey.watch(self),
					setApiKey: async ({ apiKey }) => {
						saved.push(apiKey);
						hasKey.set(true);
						return { hasKey: true };
					},
					clearApiKey: async () => {
						hasKey.set(false);
						return { hasKey: false };
					},
					switchTool: async ({ tool, on }) => {
						const next = new Set(off.value);
						if (on) next.delete(tool);
						else next.add(tool);
						off.set([...next]);
						return [...next];
					},
					search: (args, ctx) => answer("search", args, ctx),
					extract: (args, ctx) => answer("extract", args, ctx),
				})),
			],
		},
		context,
	);
	page.render(<Settings readOnly={readOnly} />);
	return { on: page, saved, hasKey };
}

/** The Settings part, held as its host holds it. */
function Settings({ readOnly }: { readonly readOnly: boolean }) {
	const hold = useThing(KagiKind, pi, kagi, READ);
	return hold.kind === "ready" ? (
		<KagiKeySettings held={hold.held} readOnly={readOnly} kept={null} route={NO_ROUTE} thing={kagi} workspace={pi} />
	) : null;
}

const keyField = () => document.querySelector<HTMLInputElement>("[data-kagi-key]");
const saveButton = () => document.querySelector<HTMLButtonElement>("[data-kagi-key-save]");
const clearButton = () => document.querySelector<HTMLButtonElement>("[data-kagi-key-clear]");

describe("the API key Settings part", () => {
	it("says no key is saved, saves a typed key through Configure and removes it again", async () => {
		const { on, saved } = await opened();
		await on.screen.findByText(/No Kagi API key is saved/);
		assert.equal(clearButton(), null, "no Remove key without a saved key");
		await on.user.type(keyField()!, "sk-test-1234567890");
		await on.user.click(saveButton()!);
		await waitFor(() => assert.deepEqual(saved, ["sk-test-1234567890"]));
		await on.screen.findByText(/A Kagi API key is saved in Pi's vault/);
		await waitFor(() => assert.equal(keyField()?.value, "", "the typed key is cleared after the save"));
		await on.user.click(clearButton()!);
		await on.screen.findByText(/No Kagi API key is saved/);
		await waitFor(() => assert.equal(clearButton(), null, "Remove key is gone"));
		assert.deepEqual(on.errors, []);
	});

	it("follows a key saved or cleared elsewhere, live", async () => {
		const { on, hasKey } = await opened();
		await on.screen.findByText(/No Kagi API key is saved/);
		hasKey.set(true);
		await on.screen.findByText(/A Kagi API key is saved in Pi's vault/);
		await waitFor(() => assert.notEqual(clearButton(), null, "Remove key shown"));
		hasKey.set(false);
		await on.screen.findByText(/No Kagi API key is saved/);
		await waitFor(() => assert.equal(clearButton(), null, "Remove key gone again"));
		assert.deepEqual(on.errors, []);
	});

	it("draws no field where the screen is read-only", async () => {
		const { on } = await opened(true);
		await on.screen.findByText(/No Kagi API key is saved/);
		assert.equal(keyField(), null, "no key field");
		assert.equal(saveButton(), null, "no Save key");
		assert.equal(clearButton(), null, "no Remove key");
		assert.deepEqual(on.errors, []);
	});
});
