import type { Context, PersonId } from "@earendil-works/pi-roam/v1";
import type { ToolExecutionApi } from "@earendil-works/pi-roam/v1/worker";
import { devicesPlugin } from "./plugin.ts";
export const Origin = devicesPlugin.registry<
	never,
	{
		count(api: ToolExecutionApi, ctx: Context, personId?: PersonId): Promise<number | undefined>;
		/** Private to trusted code. Never include the result in model output, storage or diagnostics. */
		mine(api: ToolExecutionApi, ctx: Context, query: string): Promise<readonly { deviceId: string; name: string }[]>;
		matches(api: ToolExecutionApi, ctx: Context, target: string | { attachment: string }): Promise<boolean>;
	}
>("origin", { version: 1 });
