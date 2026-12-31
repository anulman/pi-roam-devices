/** Only allow-listed words leave these functions. MacIntel and Intel Mac OS X are compatibility strings. */
function platformName(ua: string, platform: string) {
	if (/iPhone/i.test(ua)) return "iPhone";
	if (/iPad/i.test(ua)) return "iPad";
	if (/Android/i.test(ua)) return "Android";
	if (/CrOS/i.test(ua)) return "ChromeOS";
	if (/Windows/i.test(ua)) return "Windows";
	if (/Macintosh/i.test(ua) || /^Mac/i.test(platform)) {
		return /\b(?:arm64|aarch64|Apple Silicon)\b/i.test(ua) || /^MacARM64$/i.test(platform)
			? "Apple Silicon Mac"
			: "Mac";
	}
	if (/Linux/i.test(ua)) return "Linux";
	return undefined;
}

function browserName(ua: string) {
	if (/Edg(?:e|A|iOS)?\//i.test(ua)) return "Edge";
	if (/OPR\//i.test(ua)) return "Opera";
	if (/SamsungBrowser\//i.test(ua)) return "Samsung Internet";
	if (/Firefox\/|FxiOS\//i.test(ua)) return "Firefox";
	if (/Chrome\/|CriOS\//i.test(ua)) return "Chrome";
	if (/Version\/.*Safari\//i.test(ua)) return "Safari";
	return "Browser";
}

export function defaultName(ua: string, platform: string): string {
	const os = platformName(ua, platform);
	const browser = browserName(ua);
	return os ? `${os} · ${browser}` : browser;
}

export type Profile = {
	revision?: string;
	deviceId: string;
	nickname: string;
	disconnected: boolean;
};
export type Edit = { nickname: string } | { disconnected: boolean };
export function profileKey(session: string, person: string) {
	return `anulman.devices:1:${JSON.stringify([session, person])}`;
}

export function validNickname(value: string) {
	return value.length <= 64 && !/[\p{Cc}\p{Cs}\p{Cf}]/u.test(value);
}

/** Never fall back to a per-tab ID: two simultaneous first visits must agree on one profile. */
export function profile(key: string, edit?: Edit, page = window): Promise<Profile> {
	return page.navigator.locks.request(key, () => {
		const storage = page.localStorage;
		const raw = storage.getItem(key);
		const current: Profile =
			raw === null
				? {
						deviceId: page.crypto.randomUUID(),
						nickname: "",
						disconnected: false,
					}
				: JSON.parse(raw);
		const { deviceId, disconnected, nickname } = { ...current, ...edit };
		const revision = edit ? page.crypto.randomUUID() : current.revision;
		if (
			(revision !== undefined && typeof revision !== "string") ||
			typeof deviceId !== "string" ||
			!/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/.test(deviceId) ||
			typeof disconnected !== "boolean" ||
			typeof nickname !== "string" ||
			!validNickname(nickname)
		) {
			throw new Error("Invalid device settings");
		}
		const result = { deviceId, nickname: nickname.trim(), disconnected, ...(revision !== undefined && { revision }) };
		if (raw === null || edit) storage.setItem(key, JSON.stringify(result));
		return result;
	});
}

/** Capture has no session argument. Never guess between mounted session frames. */
export function capture(bindings: ReadonlyMap<symbol, { token?: string; expires?: number }>, now: number) {
	if (bindings.size !== 1) return;
	const binding = bindings.values().next().value;
	if (binding?.expires && now < binding.expires) return binding.token;
}
