import { type Context, contribute, defineFacet, obj, opt, PersonId, str } from "@earendil-works/pi-roam/v1";
import {
	chord,
	defineExtension,
	type Harness,
	LiveDoc,
	type SubmissionId,
	type ToolExecutionApi,
} from "@earendil-works/pi-roam/v1/worker";
import { defineTool, HarnessPlugins, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import * as sessions from "@earendil-works/pi-roam/v1/worker/sessions";
import { Origin } from "./contract.worker.ts";
import { type Device, uuid } from "./directory.ts";
import { Verification } from "./internal.ts";
import { devicesPlugin } from "./plugin.ts";

type Receipt = sessions.AcceptedSubmission & { value: string; expiry: NodeJS.Timeout };
// Timers never close over the Harness: a worker can replace it while queued.
function remember(rows: Map<SubmissionId, Receipt>, event: sessions.AcceptedSubmission, value: string) {
	const id = event.submissionId;
	const oldest = rows.size >= 256 ? rows.keys().next().value : undefined;
	if (oldest !== undefined) {
		clearTimeout(rows.get(oldest)?.expiry);
		rows.delete(oldest);
	}
	const expiry = setTimeout(() => rows.delete(id), 300_000).unref();
	rows.set(id, { ...event, value, expiry });
}
const reply = (value: string | boolean | number) => ({
	output: [{ type: "text" as const, text: String(value) }],
});

export default defineFacet((host, self) => {
	const accepted = new WeakMap<Harness, Map<SubmissionId, Receipt>>();
	let current: (() => Harness | undefined) | undefined;
	const SubmissionAccepted = Reflect.get(sessions, "SubmissionAccepted");
	if (SubmissionAccepted)
		self.contribute(SubmissionAccepted, (event: sessions.AcceptedSubmission) => {
			if (event.kind !== "input" || !uuid(event.value)) return;
			const durable = current?.();
			if (!durable) return;
			let rows = accepted.get(durable);
			if (!rows) {
				rows = new Map();
				accepted.set(durable, rows);
			}
			remember(rows, event, event.value);
		});

	async function query(
		api: ToolExecutionApi,
		context: Context,
		ask: { attachment: string } | { query: string } | { deviceId: string } | { personId?: PersonId },
	) {
		try {
			const durable = current?.();
			if (!durable || context.abortSignal?.aborted) return;
			const inputs = accepted.get(durable);
			if (!inputs) return;
			// A queued or steered input is not the current caller until Durable includes it.
			async function fresh() {
				const live = await api.snapshot(LiveDoc, api.conversationId, context);
				if (context.abortSignal?.aborted || current?.() !== durable || !live?.run || live.run.inputs.length !== 1)
					return;
				const tasks = api.caller === "tools" ? live.nestedTools : live.tools;
				if (!tasks?.some((t) => t.status === "running" && t.taskId === api.taskId && t.callId === api.callId)) return;
				const id = live.run.inputs[0];
				if (id === undefined) return;
				const input = inputs?.get(id);
				if (input?.conversationId === api.conversationId) return input;
			}
			const input = await fresh();
			if (!input) return;
			const { session, personId: person, signInId: signIn, value: token } = input;
			const result = await chord<boolean | number | Device[]>(async (ctx) => {
				const ref = await ctx.get(Verification, { session, person });
				if ("attachment" in ask) return ask.attachment === token && ref.attached({ signIn, token }, ctx);
				if ("query" in ask) return ref.mine({ query: ask.query, signIn, token }, ctx);
				if ("deviceId" in ask) return ref.matches({ deviceId: ask.deviceId, token, signIn }, ctx);
				return ref.count({ personId: ask.personId ?? person }, ctx);
			}, context);
			if ((await fresh()) === input) return result;
		} catch {
			return;
		}
	}
	async function matches(api: ToolExecutionApi, context: Context, target: string | { attachment: string }) {
		if (typeof target === "string") return uuid(target) && (await query(api, context, { deviceId: target })) === true;
		const attachment = target?.attachment;
		return uuid(attachment) && (await query(api, context, { attachment })) === true;
	}
	async function mine(api: ToolExecutionApi, context: Context, text: string) {
		const result = await query(api, context, { query: text });
		return Array.isArray(result) ? result : [];
	}
	async function count(api: ToolExecutionApi, context: Context, personId?: PersonId) {
		const n = await query(api, context, { personId });
		return typeof n === "number" ? n : undefined;
	}
	host.serve(Origin, { compose: () => ({ matches, mine, count }) });
	if (!SubmissionAccepted) return;
	contribute(host, devicesPlugin.id("tools"), (store) => {
		const registry = store.registry(SessionHarness);
		store.open(
			async () => {
				current = () => {
					const open = registry.value;
					return open?.closing ? undefined : open?.durable;
				};
				return current;
			},
			(owner) => {
				if (current === owner) current = undefined;
			},
		);
		store.contribute(HarnessPlugins, [
			defineExtension({
				name: devicesPlugin.id("queries"),
				tools: [
					defineTool({
						name: "devices_match",
						direct: true,
						scope: "main",
						description:
							"Only for a device ID explicitly supplied in this request: does it match this request’s attached profile? False includes unknown. Never authorization. Arguments are shared. For private lookup use the Devices panel.",
						parameters: obj({ deviceId: str() }),
						execute: async ({ deviceId }, api, context) => reply(await matches(api, context, deviceId)),
					}),
					defineTool({
						name: "devices_count",
						direct: true,
						scope: "main",
						description:
							"Attached browser profiles here for this sender, or a specified participant by Pi person ID. Answers a count or unavailable. Names and IDs are private: use the Devices panel to search.",
						parameters: obj({ personId: opt(PersonId) }),
						execute: async ({ personId }, api, context) => {
							return reply((await count(api, context, personId)) ?? "unavailable");
						},
					}),
				],
			}),
		]);
	});
});
