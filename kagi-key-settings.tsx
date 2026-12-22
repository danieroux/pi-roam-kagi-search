// The Kagi API key field at the bottom of the Kagi thing's Settings (`switchesPage`'s `more`): whether a key is saved
// and, for a person with Configure (people at Editor), a masked field to save or remove it. The key typed is cleared
// after a successful save and is never read back from the server. Read only where the face is shown read only.

import { Button, Input, Stack } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	RowHeading,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useMessages,
	useWatch,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { KagiKind } from "./contract.ts";
import { messages } from "./messages.ts";

/** The Kagi thing's API key field. */
export function KagiKeySettings({ held, readOnly }: ThingSettingsProps<typeof KagiKind>) {
	// `switchesPage` registers the Settings part with no read set: follow the state through its tick's watchable.
	const hasKey = useWatch(held.can.read?.hasKey) ?? false;
	const configure = readOnly ? undefined : held.can.configure;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const [draft, setDraft] = useState("");
	const [problem, setProblem] = useState<string | undefined>();

	const save = async () => {
		if (configure === undefined || action.pending) return;
		const sent = draft;
		if (sent.trim() === "") {
			setProblem(t("keyInvalid"));
			return;
		}
		setProblem(undefined);
		const result = await action.run((ctx) => configure.setApiKey({ apiKey: sent }, ctx));
		if (result.kind === "done") setDraft((now) => (now === sent ? "" : now));
	};

	const clear = async () => {
		if (configure === undefined || action.pending) return;
		setProblem(undefined);
		await action.run((ctx) => configure.clearApiKey({}, ctx));
	};

	return (
		<Stack gap="small" data-kagi-key-settings="">
			<RowHeading>{t("keyHeading")}</RowHeading>
			<RowNote>{hasKey ? t("keySaved") : t("keyMissing")}</RowNote>
			{configure === undefined ? null : (
				<Stack direction="row" gap="xSmall" align="center">
					<Input
						aria-label={t("keyLabel")}
						autoComplete="off"
						data-kagi-key=""
						placeholder={t("keyPlaceholder")}
						spellCheck={false}
						type="password"
						value={draft}
						onChange={(event) => {
							setDraft(event.currentTarget.value);
							setProblem(undefined);
						}}
						onKeyDown={(event) => {
							if (event.key === "Enter") void save();
						}}
					/>
					<Button
						data-kagi-key-save=""
						disabled={draft.trim() === "" || action.pending}
						pending={action.pending}
						onClick={() => void save()}
					>
						{t("saveKey")}
					</Button>
					{hasKey ? (
						<Button
							data-kagi-key-clear=""
							hierarchy="secondary"
							disabled={action.pending}
							onClick={() => void clear()}
						>
							{t("clearKey")}
						</Button>
					) : null}
				</Stack>
			)}
			<ErrorLine text={problem ?? action.error} />
		</Stack>
	);
}
