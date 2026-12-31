import assert from "node:assert/strict";
import test from "node:test";
import { connection, type Status } from "../connection.ts";
import { capture, defaultName, profile, profileKey, validNickname } from "../profile.ts";

test("names are coarse and never identify a Mac as Intel based on compatibility strings", () => {
	const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15";
	assert.equal(defaultName(mac, "MacIntel"), "Mac · Safari");
	assert.equal(defaultName("Macintosh; arm64 Firefox/88", ""), "Apple Silicon Mac · Firefox");
	assert.equal(defaultName("iPhone; CPU iPhone OS 18 like Mac OS X CriOS/101.0 Safari/604.1", ""), "iPhone · Chrome");
	assert.equal(defaultName("iPad FxiOS/56", "MacIntel"), "iPad · Firefox");
	assert.equal(defaultName("Windows Chrome/123 Safari/605 Edg/123", ""), "Windows · Edge");
	assert.equal(defaultName("unknown", "unrecognised"), "Browser");
	for (const name of ["\n", "\u202e", "\ud800", "x".repeat(65)]) assert.equal(validNickname(name), false);
});

function fixture() {
	const values = new Map<string, string>();
	const keys: string[] = [];
	let turn = Promise.resolve();
	const page = {
		crypto,
		navigator: {
			locks: {
				request(key: string, fn: () => void) {
					keys.push(key);
					turn = turn.then(fn);
					return turn;
				},
			},
		},
		localStorage: {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => values.set(key, value),
		},
	};
	return { page: page as unknown as typeof window, keys, values };
}

test("concurrent tabs share one scoped UUID; edits, disconnect and reset persist; cleared storage rotates", async () => {
	const { page, keys, values } = fixture();
	const key = profileKey("session", "owner");
	const [one, two] = await Promise.all([profile(key, undefined, page), profile(key, undefined, page)]);
	assert.deepEqual(keys, [key, key]);
	assert.deepEqual(one, two);
	assert.notEqual(one.deviceId, (await profile(profileKey("else", "owner"), undefined, page)).deviceId);
	assert.notEqual(one.deviceId, (await profile(profileKey("session", "other"), undefined, page)).deviceId);
	await profile(key, { nickname: "  Studio iMac  " }, page);
	const { revision } = await profile(key, { disconnected: true }, page);
	assert.deepEqual(await profile(key, undefined, page), {
		...one,
		nickname: "Studio iMac",
		disconnected: true,
		revision,
	});
	await profile(key, { nickname: "" }, page);
	const again = await profile(key, { disconnected: false }, page);
	assert.notEqual(again.revision, revision);
	assert.deepEqual(again, { ...one, revision: again.revision });
	values.clear();
	assert.notEqual(one.deviceId, (await profile(key, undefined, page)).deviceId);
});

test("unsupported locks, blocked storage and corrupt records never become per-tab registrations", async () => {
	for (const failure of ["locks", "blocked", "invalid"]) {
		const { page, values } = fixture();
		if (failure === "locks") Object.defineProperty(page.navigator, "locks", { value: undefined });
		if (failure === "blocked")
			Object.defineProperty(page, "localStorage", {
				get() {
					throw new Error("blocked");
				},
			});
		if (failure === "invalid") values.set("key", "{}");
		let calls = 0;
		const messages: string[] = [];
		await connection(
			{
				read: () => profile("key", undefined, page),
				attach: async () => {
					calls++;
					return { token: "x" };
				},
				detach: async () => {},
				publish: (s) => messages.push(s.message),
			},
			"Fallback",
		).refresh();
		assert.equal(calls, 0);
		assert.match(messages.at(-1) ?? "", /Not registered/);
	}
});

test("first handoff, pending, multi-frame, expired and disconnected sends carry nothing; renewals carry only the live reference", async () => {
	const { page } = fixture();
	const frames = new Map<symbol, Status>();
	const tab = Symbol();
	const sent: string[] = [];
	const detached: string[] = [];
	const client = connection(
		{
			read: (edit) => profile("key", edit, page),
			attach: async (_id, name) => {
				sent.push(name);
				return { token: `live-${sent.length}` };
			},
			detach: async (token) => {
				detached.push(token);
			},
			publish: (s) => frames.set(tab, s),
		},
		"Mac · Safari",
	);
	assert.equal(capture(frames, Date.now()), undefined);
	const mounting = client.refresh();
	assert.equal(capture(frames, Date.now()), undefined);
	await mounting;
	assert.equal(capture(frames, Date.now()), "live-1");
	const live = frames.get(tab);
	assert.ok(live?.expires);
	assert.equal(capture(frames, live.expires), undefined);
	const other = Symbol();
	frames.set(other, live);
	assert.equal(capture(frames, Date.now()), undefined);
	frames.delete(other);
	await client.refresh({ nickname: "Kitchen iMac" });
	await client.beat();
	assert.deepEqual(sent, ["Mac · Safari", "Kitchen iMac", "Kitchen iMac"]);
	await client.refresh({ disconnected: true });
	await client.beat();
	assert.deepEqual(detached, ["live-3"]);
	assert.equal(capture(frames, Date.now()), undefined);
	await client.refresh({ disconnected: false });
	await client.pause();
	assert.equal(capture(frames, Date.now()), undefined);
	await client.resume();
	assert.equal(capture(frames, Date.now()), "live-5");
});

test("late registration after pagehide is detached, not published", async () => {
	const attach = Promise.withResolvers<{ token: string }>();
	const started = Promise.withResolvers<void>();
	const sent: string[] = [];
	const client = connection(
		{
			read: async () => ({ deviceId: "local", nickname: "", disconnected: false }),
			attach: () => {
				started.resolve();
				return attach.promise;
			},
			detach: async (token) => {
				sent.push(token);
			},
			publish: (s) => assert.equal(s.token, undefined),
		},
		"Browser",
	);
	const registration = client.refresh();
	await started.promise;
	await client.pause();
	attach.resolve({ token: "late" });
	await registration;
	assert.deepEqual(sent, ["late"]);
});
