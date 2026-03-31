import { requestUrl } from "obsidian";
import type { ApiCache } from "./cache";

export interface SpoolmanVendor {
	id: number;
	name: string;
}

export interface SpoolmanFilament {
	id: number;
	name?: string;
	material?: string;
	color_hex?: string;
	vendor?: SpoolmanVendor;
	weight?: number;
	price?: number;
	settings_extruder_temp?: number;
	settings_bed_temp?: number;
}

/** Returns the spool price, falling back to the filament price. */
export function getSpoolPrice(spool: SpoolmanSpool): number | undefined {
	return spool.price ?? spool.filament.price ?? undefined;
}

export interface SpoolmanSpool {
	id: number;
	filament: SpoolmanFilament;
	remaining_weight?: number;
	remaining_length?: number;
	initial_weight?: number;
	used_weight: number;
	price?: number;
	location?: string;
	last_used?: string;
}

export class SpoolmanClient {
	constructor(
		private baseUrl: string,
		private cache: ApiCache
	) {}

	async getSpool(id: number): Promise<SpoolmanSpool> {
		return this.cache.getOrFetch(`spoolman:spool:${id}`, async () => {
			const res = await requestUrl({
				url: `${this.baseUrl}/api/v1/spool/${id}`,
				method: "GET",
			});
			return res.json;
		});
	}

	async listSpools(): Promise<SpoolmanSpool[]> {
		return this.cache.getOrFetch("spoolman:spool:list", async () => {
			const res = await requestUrl({
				url: `${this.baseUrl}/api/v1/spool`,
				method: "GET",
			});
			return res.json;
		});
	}
}
