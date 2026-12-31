import {
	BACKGROUND_CONTEXT,
	defineFacet,
	type PersonId,
	type SessionId,
	Translations,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import {
	type Command,
	command,
	InfoIcon,
	PageConnection,
	type PlainAccess,
	plugin,
	useCommand,
	useHeld,
	useMe,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import * as sessions from "@earendil-works/pi-roam/v1/web/sessions";
import {
	SessionParts,
	type SideCommandsProps,
	type SidePartProps,
	sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useState, useSyncExternalStore } from "react";
import { connection, type Status } from "./connection.ts";
import { Attachment } from "./contract.web.ts";
import { attachment } from "./guard.ts";
import { Directory, devicesPlugin } from "./plugin.ts";
import { capture, defaultName, type Edit, profile, profileKey, validNickname } from "./profile.ts";

const messages = devicesPlugin.messages({
	en: { title: "Devices", open: "Open Devices" },
});
const pane = plugin("anulman.devices").sidePart<undefined>("devices");
const show: Command = {
	id: devicesPlugin.id("open"),
	title: messages.message("open"),
	icon: InfoIcon,
};
const context = () => withAbortSignal(AbortSignal.timeout(12_000), BACKGROUND_CONTEXT);
type Remote = PlainAccess<typeof Directory>;
type Binding = Status & {
	session: SessionId;
	person: PersonId;
	remote: Remote;
	fallback: string;
	update(edit: Edit): void;
};

export default defineFacet((host, self) => {
	const bindings = new Map<symbol, Binding>();

	const guard = attachment(bindings, (key) => window.localStorage.getItem(key));
	host.serve(Attachment, { compose: () => ({ current: guard.current }) });
	const listeners = new Set<() => void>();
	function subscribe(listener: () => void) {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}
	function notify() {
		for (const listener of listeners) listener();
	}
	const send = Reflect.get(sessions, "SendProvenance");
	if (send) self.contribute(send, () => (guard.single() ? capture(bindings, Date.now()) : undefined));
	self.contribute(Translations, messages.translations);
	command(self, show);
	self.contribute(SessionParts, [
		sidePart({
			token: pane,
			title: messages.message("title"),
			icon: InfoIcon,
			component: Panel,
			commands: Commands,
		}),
	]);

	// SessionCommands mounts with the frame, independently of the pane. One hold per mounted tab.
	function Commands({ session, open }: SideCommandsProps<undefined>) {
		useCommand(show, () => open());
		useEffect(() => {
			guard.frames(1);
			return () => {
				guard.frames(-1);
			};
		}, []);
		const me = useMe();
		const person = me?.kind === "person" ? me.person : undefined;
		return person ? <Tab key={profileKey(session, person)} session={session} person={person} /> : null;
	}
	function Tab({ session, person }: { session: SessionId; person: PersonId }) {
		const [tabId] = useState(() => globalThis.crypto?.randomUUID?.());
		const online = useRegistry(PageConnection) === "connected";
		const hold = useHeld(Directory, person && tabId ? { session, tabId } : undefined, []);
		const remote = hold.kind === "ready" ? hold.held.plain : undefined;
		useEffect(() => {
			if (!person || !remote || !online) return;
			const id = Symbol();
			const key = profileKey(session, person);
			const fallback = defaultName(navigator.userAgent, navigator.platform);
			const client = connection(
				{
					read: (edit) => profile(key, edit),
					attach: (deviceId, name) => remote.attach({ deviceId, name }, context()),
					detach: (token) => remote.detach({ token }, context()),
					publish(status) {
						if (!status.token || status.token !== bindings.get(id)?.token) guard.invalidate();
						bindings.set(id, {
							session,
							person,
							remote,
							fallback,
							update: (edit) => void client.refresh(edit),
							...status,
						});
						notify();
					},
				},
				fallback,
			);
			void client.refresh();
			const timer = window.setInterval(() => void client.beat(), 20_000);
			const storage = (event: StorageEvent) => {
				if (event.key === null || event.key === key) void client.refresh();
			};
			const hide = () => void client.pause();
			const resume = () => void client.resume();
			window.addEventListener("storage", storage);
			window.addEventListener("pagehide", hide);
			window.addEventListener("pageshow", resume);
			return () => {
				window.clearInterval(timer);
				window.removeEventListener("storage", storage);
				window.removeEventListener("pagehide", hide);
				window.removeEventListener("pageshow", resume);
				hide();
				bindings.delete(id);
				notify();
			};
		}, [session, person, remote, online]);
		return null;
	}
	function Panel({ session }: SidePartProps<undefined>) {
		const me = useMe();
		const binding = useSyncExternalStore(subscribe, () =>
			Array.from(bindings.values()).find(
				(b) => b.session === session && me?.kind === "person" && b.person === me.person,
			),
		);
		if (!binding) return <p>Devices unavailable. Check session access, connection and secure browser context.</p>;
		return <PrivatePanel key={profileKey(session, binding.person)} binding={binding} />;
	}
});

function PrivatePanel({ binding: b }: { binding: Binding }) {
	const [query, setQuery] = useState("");
	const [person, setPerson] = useState("");
	const [devices, setDevices] = useState<{ deviceId: string; name: string }[]>();
	const [count, setCount] = useState<number>();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(false);
	async function ask(mine: boolean) {
		setBusy(true);
		setError(false);
		setCount(undefined);
		setDevices(undefined);
		try {
			if (mine) setDevices(await b.remote.mine({ query }, context()));
			else setCount(await b.remote.count({ personId: (person.trim() || b.person) as PersonId }, context()));
		} catch {
			setError(true);
		} finally {
			setBusy(false);
		}
	}
	const local = b.profile;
	return (
		<section
			style={{
				padding: 16,
				overflow: "auto",
				height: "100%",
				overflowWrap: "anywhere",
			}}
		>
			<h3>This browser profile</h3>
			<p>Registration is per session. Participants can see your count, not your device names or IDs.</p>
			<output>{b.message}</output>
			{local && (
				<>
					<form
						key={local.nickname}
						onSubmit={(event) => {
							event.preventDefault();
							const field = event.currentTarget.elements.namedItem("nickname") as HTMLInputElement;
							if (!validNickname(field.value)) {
								field.setCustomValidity("Use a plain name without control characters.");
								field.reportValidity();
								return;
							}
							b.update({ nickname: field.value });
						}}
					>
						<label>
							Nickname (blank resets to {b.fallback}){" "}
							<input
								name="nickname"
								autoComplete="off"
								spellCheck={false}
								maxLength={64}
								defaultValue={local.nickname}
								onInput={(e) => e.currentTarget.setCustomValidity("")}
							/>
						</label>
						<button type="submit">Save</button>
					</form>
					<button type="button" onClick={() => b.update({ disconnected: !local.disconnected })}>
						{local.disconnected ? "Reconnect" : "Disconnect"} this profile in all tabs
					</button>
				</>
			)}
			<h3>My connected devices</h3>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					void ask(true);
				}}
			>
				<label>
					Name or ID{" "}
					<input
						autoComplete="off"
						spellCheck={false}
						maxLength={128}
						placeholder="Blank lists all"
						value={query}
						onChange={(e) => {
							setQuery(e.target.value);
							setDevices(undefined);
						}}
						disabled={busy}
					/>
				</label>
				<button type="submit" disabled={busy}>
					Search
				</button>
			</form>
			{devices && (
				<>
					<p>
						{!devices.length
							? "No matches"
							: query && devices.length > 1
								? "Multiple matches. Use the full ID."
								: `${devices.length} at last check`}
					</p>
					{devices.map((d) => (
						<p key={d.deviceId}>
							<bdi>{d.name}</bdi>
							<br />
							<code>{d.deviceId}</code>
						</p>
					))}
				</>
			)}
			<h3>Connected count</h3>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					void ask(false);
				}}
			>
				<label>
					Session participant’s Pi person ID{" "}
					<input
						autoComplete="off"
						spellCheck={false}
						placeholder="Blank for me"
						value={person}
						onChange={(e) => {
							setPerson(e.target.value);
							setCount(undefined);
						}}
						disabled={busy}
					/>
				</label>
				<button type="submit" disabled={busy}>
					Count
				</button>
			</form>
			{count !== undefined && <p>{count} at last check</p>}
			{error && <p role="alert">Couldn’t fetch devices. Try again.</p>}
		</section>
	);
}
