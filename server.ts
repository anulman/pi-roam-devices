import {
	allow,
	callerKeyOf,
	constant,
	defineFacet,
	deny,
	forbidden,
	invalid,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { Leases, search, uuid } from "./directory.ts";
import { Verification } from "./internal.ts";
import { Directory } from "./plugin.ts";

function signed(p?: PiRoamPrincipal) {
	if (p?.kind !== "person" || !p.signIn) throw forbidden("Devices: signed-in person required");
	return p;
}
const denied = deny("Devices: no session access");
export default defineFacet((host) => {
	const references = host.references(Directory);
	const leases = new Leases(() => references.value);
	host.serve(
		Directory,
		({ session, tabId }, principal) => {
			const { person } = signed(principal);
			function link(ctx: { principal?: PiRoamPrincipal; incarnation: string }) {
				const { signIn } = signed(ctx.principal);
				const found = references.value.find(
					(r) =>
						r.params.session === session &&
						r.params.tabId === tabId &&
						r.incarnation === ctx.incarnation &&
						r.principal?.kind === "person" &&
						r.principal.person === person &&
						r.principal.signIn === signIn,
				);
				if (!found) throw forbidden("Devices: hold required");
				return found;
			}
			return {
				attach: async ({ deviceId, name }, ctx) => {
					name = name.trim();
					if (!uuid(deviceId) || !name || name.length > 64 || /[\p{Cc}\p{Cs}\p{Cf}]/u.test(name))
						throw invalid("args", "Invalid device");
					return leases.attach(link(ctx), { deviceId, name });
				},
				detach: async ({ token }, ctx) => {
					leases.detach(link(ctx), token);
					return null;
				},
				mine: async ({ query }, ctx) => {
					link(ctx);
					return search(leases.mine(session, person), query);
				},
				count: async ({ personId }, ctx) => {
					link(ctx);
					return leases.count(session, personId);
				},
			};
		},
		{
			admit: ({ session, tabId }, p, self) => {
				if (p.kind !== "person" || !p.signIn || !uuid(tabId)) return constant(denied);
				const { answer } = self.get(SessionAccess, {
					session,
					callerKey: callerKeyOf(p),
				});
				return self.derive([answer], ([a]) => (a?.ticks.includes("read") ? allow({}) : denied));
			},
		},
	);
	host.serve(
		Verification,
		({ session, person }) => ({
			mine: async (input) =>
				leases.origin(session, person, input) ? search(leases.mine(session, person), input.query) : [],
			attached: async (input) => leases.origin(session, person, input) !== undefined,
			matches: async (input) => leases.origin(session, person, input) === input.deviceId,
			count: async ({ personId }) => leases.count(session, personId),
		}),
		{
			admit: ({ session, person }, p, self) => {
				if (p.kind !== "worker" || p.session !== session) return constant(denied);
				const { answer } = self.get(SessionAccess, {
					session,
					callerKey: callerKeyOf({ kind: "person", person }),
				});
				return self.derive([answer], ([a]) => (a?.ticks.includes("send") ? allow({}) : denied));
			},
		},
	);
});
