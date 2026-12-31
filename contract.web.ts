import type { PersonId, SessionId } from "@earendil-works/pi-roam/v1";
import { devicesPlugin } from "./plugin.ts";

export const Attachment = devicesPlugin.registry<
	never,
	{
		current(session: SessionId, person: PersonId): { readonly attachment: string; valid(): boolean } | undefined;
	}
>("attachment", { version: 1 });
