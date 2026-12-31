import { arr, bool, int, method, obj, PersonId, Server, SessionId, SignInId, str } from "@earendil-works/pi-roam/v1";
import { devicesPlugin } from "./plugin.ts";
export const Verification = devicesPlugin.remote("verification", {
	version: 2,
	params: { session: SessionId, person: PersonId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		mine: method(
			obj({ signIn: SignInId, token: str(), query: str({ max: 128 }) }),
			arr(obj({ deviceId: str(), name: str() })),
		),
		attached: method(obj({ signIn: SignInId, token: str() }), bool()),
		matches: method(obj({ signIn: SignInId, token: str(), deviceId: str() }), bool()),
		count: method(obj({ personId: PersonId }), int({ min: 0 })),
	},
});
