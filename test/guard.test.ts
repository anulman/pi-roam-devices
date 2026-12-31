import assert from "node:assert/strict";
import test from "node:test";
import type { PersonId, SessionId } from "@earendil-works/pi-roam/v1";
import { attachment } from "../guard.ts";

test("attachment is scoped, ephemeral, bounded and cannot survive disconnect/reconnect", () => {
	const person = "me" as PersonId,
		session = "s" as SessionId;
	let time = 1;
	const tab = Symbol();
	const profile = { deviceId: "a", nickname: "", disconnected: false };
	const active = { session, person, profile, token: "t", expires: 100, message: "Connected" };
	const bindings = new Map([[tab, active]]);
	let raw = JSON.stringify(profile);
	const guard = attachment(
		bindings,
		() => raw,
		() => time,
	);
	const current = () => guard.current(session, person);
	assert.equal(current(), undefined);
	guard.frames(1);
	const first = current();
	assert.ok(first); assert.ok(first.valid());
	assert.equal(JSON.stringify(first), '{"attachment":"t"}');
	assert.equal(guard.current(session, "other" as PersonId), undefined);
	assert.equal(guard.current("else" as SessionId, person), undefined);
	bindings.set(tab, { ...active, expires: 200 });
	assert.ok(first.valid());
	time = 100;
	assert.equal(first.valid(), false);
	const second = current();
	assert.ok(second); assert.ok(second.valid());
	guard.frames(1);
	assert.equal(current(), undefined);
	guard.frames(-1);
	assert.equal(second.valid(), false);
	const third = current();
	guard.invalidate();
	assert.equal(third?.valid(), false);
	const fourth = current();
	raw = JSON.stringify({ ...profile, disconnected: true });
	assert.equal(fourth?.valid(), false);
	raw = JSON.stringify({ ...profile, revision: "new" });
	assert.equal(fourth?.valid(), false);
	assert.equal(current(), undefined);
	raw = "broken";
	assert.equal(current(), undefined);
});
