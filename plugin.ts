import { arr, int, method, obj, PersonId, plugin, Server, SessionId, str } from "@earendil-works/pi-roam/v1";
export const devicesPlugin = plugin("anulman.devices");
const id = str({ min: 36, max: 36 });
const fields = { deviceId: id, name: str({ min: 1, max: 64 }) };
const token = obj({ token: id });
export const Directory = devicesPlugin.remote(
	"directory",
	{
		version: 1,
		params: { session: SessionId, tabId: id },
		hostAddress: () => Server(),
		admission: obj({}),
		state: {},
		methods: {
			attach: method(obj(fields), token),
			detach: method(token),
			mine: method(obj({ query: str({ max: 128 }) }), arr(obj(fields))),
			count: method(obj({ personId: PersonId }), int({ min: 0 })),
		},
	},
	{ linger: false },
);
