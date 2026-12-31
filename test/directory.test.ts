import assert from "node:assert/strict";
import { test } from "node:test";
import type { PersonId, SessionId, SignInId } from "@earendil-works/pi-roam/v1";
import { Leases, search } from "../directory.ts";

const make = (name: string) => ({ name, deviceId: crypto.randomUUID() });
test("lookup ranks exact ID, exact name, then fuzzy and preserves ties", () => {
	const home = make("iMac"),
		office = make("Office iMac"),
		phone = make("iPhone · Safari");
	const rows = [office, phone, home];
	assert.deepEqual(search(rows, "my imac"), [home]);
	assert.deepEqual(search(rows, "iPhone"), [phone]);
	assert.deepEqual(search(rows, "ofIM"), [office]);
	assert.deepEqual(search([phone], phone.deviceId.slice(0, 14)), [phone]);
	assert.deepEqual(search([...rows, make(phone.deviceId)], phone.deviceId), [phone]);
	assert.equal(search([home, make("IMAC")], "iMac").length, 2);
	assert.deepEqual(search(rows, "!?"), []);
});

test("tab, sign-in, person, session, renewal, expiry and re-hold boundaries", () => {
	let time = 0;
	const session = "session" as SessionId,
		person = "sender" as PersonId,
		signIn = "one" as SignInId;
	const a = {
		params: { session, tabId: crypto.randomUUID() },
		incarnation: "a",
		principal: { kind: "person" as const, person, signIn, name: "Sender" },
	};
	const b = {
		...a,
		incarnation: "b",
		principal: { ...a.principal, signIn: "two" as SignInId },
	};
	const refs = [a, b];
	const leases = new Leases(
		() => refs,
		() => time,
	);
	const mac = make("Mac");
	const { token } = leases.attach(a, mac);
	assert.equal(leases.attach(a, mac).token, token);
	const second = leases.attach(b, mac);
	assert.notEqual(second.token, token);
	const lookup = (id = token) => leases.origin(session, person, { token: id, signIn });
	assert.equal(lookup(), mac.deviceId);
	assert.equal(lookup(second.token), undefined);
	assert.equal(leases.origin(session, "else" as PersonId, { token, signIn }), undefined);
	assert.equal(leases.origin("else" as SessionId, person, { token, signIn }), undefined);
	assert.deepEqual(leases.mine(session, person), [mac]);
	refs[0] = { ...a };
	assert.equal(lookup(), undefined);
	assert.notEqual(leases.attach(refs[0], mac).token, token);
	leases.detach(b, second.token);
	time = 75000;
	assert.deepEqual(leases.mine(session, person), []);
	assert.notEqual(leases.attach(refs[0], mac).token, token);
});
