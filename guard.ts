import type { PersonId, SessionId } from "@earendil-works/pi-roam/v1";
import type { Status } from "./connection.ts";
import { profileKey } from "./profile.ts";

type Scoped = Status & { session: SessionId; person: PersonId };

// A renewal may preserve the same registration, but never lengthens an outstanding check.
export function attachment(
	bindings: ReadonlyMap<symbol, Scoped>,
	read: (key: string) => string | null,
	now = Date.now,
) {
	let epoch = 0;
	let mounted = 0;
	function frames(change: 1 | -1) {
		mounted += change;
		epoch++;
	}
	function current(session: SessionId, person: PersonId) {
		const start = epoch;
		const first = bindings.values().next().value;
		if (!first?.token || !first.expires || !first.profile) return;
		const { token, expires } = first;
		const { deviceId, revision } = first.profile;
		function valid() {
			const here = bindings.values().next().value;
			if (
				start !== epoch ||
				mounted !== 1 ||
				bindings.size !== 1 ||
				here?.session !== session ||
				here.person !== person ||
				here.token !== token ||
				here.profile?.deviceId !== deviceId ||
				here.profile.revision !== revision ||
				here.profile.disconnected ||
				!here.expires ||
				now() >= Math.min(expires, here.expires)
			)
				return false;
			try {
				// Do not wait for a storage event: another tab may already have disconnected and reconnected.
				const stored = JSON.parse(read(profileKey(session, person)) ?? "null");
				return stored?.deviceId === deviceId && stored.disconnected === false && stored.revision === revision;
			} catch {
				return false;
			}
		}
		return valid() ? Object.freeze({ attachment: token, valid }) : undefined;
	}
	return {
		single: () => mounted === 1,
		frames,
		invalidate() {
			epoch++;
		},
		current,
	};
}
