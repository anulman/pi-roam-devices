import type { Edit, Profile } from "./profile.ts";

export type Status = {
	message: string;
	profile?: Profile;
	token?: string;
	expires?: number;
};

type Hooks = {
	read(edit?: Edit): Promise<Profile>;
	attach(deviceId: string, name: string): Promise<{ token: string }>;
	detach(token: string): Promise<unknown>;
	publish(status: Status): void;
};

/** One registration at a time. A pause, storage change or edit invalidates in-flight replies immediately. */
export function connection(hooks: Hooks, fallback: string) {
	let active = true;
	let generation = 0;
	let token: string | undefined;
	let tail = Promise.resolve();
	let pending = false;

	async function detach() {
		const last = token;
		token = undefined;
		if (last) await hooks.detach(last).catch(() => {}); // bounded by lease even when offline
	}
	async function sync(version: number, edit?: Edit) {
		let current: Profile;
		try {
			current = await hooks.read(edit);
		} catch {
			if (version === generation) {
				hooks.publish({
					message: "Not registered. Check secure storage, Web Locks and device settings.",
				});
				await detach();
			}
			return;
		}
		if (!active || version !== generation) return;
		if (current.disconnected) {
			hooks.publish({
				message: "Disconnected in this session.",
				profile: current,
			});
			await detach();
			return;
		}
		const expires = Date.now() + 75_000;
		try {
			({ token } = await hooks.attach(current.deviceId, current.nickname || fallback));
			if (!active || version !== generation) return await detach();
			hooks.publish({ message: "Connected", profile: current, token, expires });
		} catch {
			if (version === generation)
				hooks.publish({
					message: "Couldn’t connect. Retrying…",
					profile: current,
				});
		}
	}
	function refresh(edit?: Edit) {
		const version = ++generation;
		pending = true;
		hooks.publish({ message: "Updating…" });
		tail = tail
			.then(() => sync(version, edit))
			.finally(() => {
				if (version === generation) pending = false;
			});
		return tail;
	}
	return {
		refresh,
		beat() {
			if (pending || !active) return;
			pending = true;
			const version = generation;
			tail = tail
				.then(() => sync(version))
				.finally(() => {
					if (version === generation) pending = false;
				});
			return tail;
		},
		pause() {
			active = false;
			generation++;
			hooks.publish({ message: "Offline" });
			return detach();
		},
		resume() {
			active = true;
			return refresh();
		},
	};
}
