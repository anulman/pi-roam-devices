import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { BACKGROUND_CONTEXT as context, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	owner,
	person,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { Verification } from "../internal.ts";
import { Directory } from "../plugin.ts";

test("isolated server: ACL, reference lifetime and cross-session isolation", async () => {
	const server = await testServer({ plugins: [TEST_MODEL_PROVIDER, resolve(import.meta.dirname, "..")] }, context);
	try {
		const creator = await owner(server, context);
		const store = await thingsStore(server.host, context);
		const provider = await testModelProvider(server, { workspace: store.pi, by: creator }, context);
		const create = (name: string) =>
			server.host.root(async (ctx) => {
				const made = await makeWorkspace(
					await ctx.get(Things, {}),
					SessionWorkspace,
					{
						workspace: store.pi,
						name,
						input: {
							model: { provider, model: ids.model("faux-1"), thinking: "off" },
						},
						by: { kind: "person", person: creator.person },
					},
					ctx,
				);
				return sessionOf(made.workspace);
			}, context);
		const session = await create("First"),
			other = await create("Other");
		const guest = await person(server, { name: "Guest", role: "participant", in: [session] }, context);
		const tab = await server.client(guest, context),
			admin = await server.client(creator, context);
		const params = { session, tabId: crypto.randomUUID() };
		const device = { deviceId: crypto.randomUUID(), name: "My Mac" };
		await admin.root(async (c) => {
			const here = await c.get(Directory, params),
				there = await c.get(Directory, { ...params, session: other });
			const count = () => here.count({ personId: guest.person }, c);
			await tab.root(async (ctx) => {
				const ref = await ctx.get(Directory, params);
				const { token } = await ref.attach(device, ctx);
				assert.notEqual(token, device.deviceId);
				assert.equal(await count(), 1);
				assert.equal(await there.count({ personId: guest.person }, c), 0);
				assert.deepEqual(await here.mine({ query: "" }, c), []);
				assert.deepEqual(await ref.mine({ query: "" }, ctx), [device]);
				await assert.rejects(ctx.get(Verification, { session, person: guest.person }));
				await assert.rejects(ctx.get(Directory, { ...params, session: other }));
				await ref.detach({ token }, ctx);
				assert.equal(await count(), 0);
				await ref.attach(device, ctx);
				await store.setRole(
					{
						workspace: session,
						party: { kind: "person", person: guest.person },
						role: "none",
						source: { kind: "manual" },
						by: { kind: "plugin", plugin: ids.plugin("pi.testing") },
					},
					ctx,
				);
				assert.equal(await count(), 0);
				await assert.rejects(ref.mine({ query: "" }, ctx));
			}, context);
		}, context);
	} finally {
		await server.close(context);
	}
});
