import type { SpoolmanSpool } from "../spoolman";

function chipLabel(spool: SpoolmanSpool): string {
	const parts: string[] = [];
	if (spool.filament.material) parts.push(spool.filament.material);
	if (spool.filament.name) parts.push(spool.filament.name);
	return parts.length ? parts.join(" · ") : `Spool #${spool.id}`;
}

export function renderSpoolChip(el: HTMLElement, spool: SpoolmanSpool) {
	el.empty();
	el.addClass("pm-spool-chip");

	const dot = el.createSpan({ cls: "pm-spool-color-dot" });
	if (spool.filament.color_hex) {
		dot.style.backgroundColor = `#${spool.filament.color_hex}`;
	}

	el.createSpan({ cls: "pm-spool-chip-label", text: chipLabel(spool) });
}

export function renderSpoolChipLoading(el: HTMLElement) {
	el.empty();
	el.addClass("pm-spool-chip", "pm-loading");
	el.createSpan({ cls: "pm-spool-chip-label", text: "loading..." });
}

export function renderSpoolChipOffline(el: HTMLElement, id: number) {
	el.empty();
	el.addClass("pm-spool-chip", "pm-offline");
	el.createSpan({ cls: "pm-spool-chip-label", text: `spool:${id} (offline)` });
}
