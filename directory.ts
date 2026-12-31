import type { PersonId, PiRoamPrincipal, Presence, SessionId } from "@earendil-works/pi-roam/v1";
import type { Directory } from "./plugin.ts";

export type Device = { deviceId: string; name: string };
type Link = Presence<typeof Directory, PiRoamPrincipal>;
type Lease = Device & { token: string; until: number };
export const uuid = (s: unknown): s is string =>
	typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
const fold = (s: string) =>
	s
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]/gu, "");
function fuzzy(text: string, key: string) {
	let i = 0;
	for (const ch of text) if (ch === key[i] && ++i === key.length) return true;
	return false;
}
export function search(rows: Device[], query: string) {
	const q = query.trim();
	if (!q) return rows;
	const exact = rows.filter((r) => r.deviceId === q.toLowerCase());
	if (exact.length) return exact;
	const literal = rows.filter((r) => r.name.toLowerCase() === q.toLowerCase());
	if (literal.length) return literal;
	const key = fold(q.replace(/^my\s+/i, ""));
	if (!key) return [];
	const named = rows.filter((r) => fold(r.name) === key);
	if (named.length) return named;
	const partial = rows.filter((r) => fold(r.name).includes(key) || fold(r.deviceId).includes(key));
	if (partial.length) return partial;
	return rows.filter((r) => fuzzy(fold(r.name), key) || fuzzy(fold(r.deviceId), key));
}

// A lease belongs to one actual Chord reference. Reholding identical params
// does not resurrect it. Never retain a disconnected reference here.
export class Leases {
	readonly links: () => readonly Link[];
	readonly clock: () => number;
	readonly entries = new WeakMap<Link, Lease>();
	constructor(links: () => readonly Link[], clock = () => performance.now()) {
		this.links = links;
		this.clock = clock;
	}
	live(link: Link) {
		const lease = this.entries.get(link);
		return lease && lease.until > this.clock() ? lease : undefined;
	}
	attach(link: Link, device: Device) {
		const old = this.live(link);
		const token = old?.deviceId === device.deviceId ? old.token : crypto.randomUUID();
		this.entries.set(link, { ...device, token, until: this.clock() + 75000 });
		return { token };
	}
	detach(link: Link, token: string) {
		if (this.live(link)?.token === token) this.entries.delete(link);
	}
	*active(session: SessionId, person: PersonId) {
		for (const link of this.links()) {
			const p = link.principal;
			if (link.params.session !== session || p?.kind !== "person" || p.person !== person || !p.signIn) continue;
			const row = this.live(link);
			if (row) yield { row, signIn: p.signIn };
		}
	}
	count(session: SessionId, person: PersonId) {
		const ids = new Set<string>();
		for (const { row } of this.active(session, person)) ids.add(row.deviceId);
		return ids.size;
	}
	mine(session: SessionId, person: PersonId) {
		const rows = new Map<string, Lease>();
		for (const { row } of this.active(session, person))
			if ((rows.get(row.deviceId)?.until ?? 0) < row.until) rows.set(row.deviceId, row);
		return [...rows.values()]
			.map(({ deviceId, name }) => ({ deviceId, name }))
			.sort((a, b) => a.deviceId.localeCompare(b.deviceId));
	}
	origin(session: SessionId, person: PersonId, input: { token: string; signIn: string }) {
		let result: string | undefined;
		for (const { row, signIn } of this.active(session, person)) {
			if (row.token !== input.token) continue;
			if (result || signIn !== input.signIn) return;
			result = row.deviceId;
		}
		return result;
	}
}
