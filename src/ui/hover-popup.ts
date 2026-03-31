import { type SpoolmanSpool, getSpoolPrice } from "../spoolman";
import { formatWeight, formatLength, formatDate, percentage } from "./format";

let activePopup: HTMLDivElement | null = null;

function closePopup() {
	if (activePopup) {
		activePopup.remove();
		activePopup = null;
	}
}

function addRow(container: HTMLElement, label: string, value?: string): HTMLElement {
	const row = container.createDiv({ cls: "pm-hover-row" });
	row.createSpan({ cls: "pm-hover-label", text: label });
	if (value) row.createSpan({ cls: "pm-hover-value", text: value });
	return row;
}

export function showSpoolPopup(spool: SpoolmanSpool, event: MouseEvent, anchor: HTMLElement, spoolmanUrl?: string) {
	closePopup();

	const popup = document.body.createDiv({ cls: "pm-hover-popup" });
	activePopup = popup;

	// Header
	const header = popup.createDiv({ cls: "pm-hover-header" });
	if (spool.filament.color_hex) {
		header.style.borderLeftColor = `#${spool.filament.color_hex}`;
	}
	if (spoolmanUrl) {
		header.addClass("pm-hover-header-clickable");
		header.addEventListener("click", () => {
			window.open(`${spoolmanUrl}/spool/show/${spool.id}`, "_blank");
		});
	}
	const name = spool.filament.name || spool.filament.material || `Spool #${spool.id}`;
	header.createEl("strong", { text: name });
	if (spool.filament.vendor) {
		header.createDiv({ cls: "pm-hover-vendor", text: spool.filament.vendor.name });
	}

	// Material & Color
	const details = popup.createDiv({ cls: "pm-hover-details" });
	if (spool.filament.material) addRow(details, "Material", spool.filament.material);
	if (spool.filament.color_hex) {
		const row = addRow(details, "Color", "");
		const swatch = row.createSpan({ cls: "pm-color-swatch" });
		swatch.style.backgroundColor = `#${spool.filament.color_hex}`;
		row.createSpan({ text: ` #${spool.filament.color_hex}` });
	}

	popup.createDiv({ cls: "pm-hover-separator" });

	// Weight & Length
	const stats = popup.createDiv({ cls: "pm-hover-details" });
	if (spool.remaining_weight != null) {
		const total = spool.initial_weight ?? spool.filament.weight ?? 1000;
		const pct = percentage(spool.remaining_weight, total);
		addRow(stats, "Remaining", `${formatWeight(spool.remaining_weight)} / ${formatWeight(total)} (${Math.round(pct)}%)`);

		const bar = stats.createDiv({ cls: "pm-progress" }).createDiv({ cls: "pm-progress-fill" });
		bar.style.width = `${pct}%`;
		if (pct > 50) bar.addClass("pm-progress-green");
		else if (pct > 20) bar.addClass("pm-progress-yellow");
		else bar.addClass("pm-progress-red");
	}
	if (spool.remaining_length != null) {
		addRow(stats, "Length remaining", formatLength(spool.remaining_length / 1000));
	}
	addRow(stats, "Used", formatWeight(spool.used_weight));
	const price = getSpoolPrice(spool);
	if (price) {
		const total = spool.initial_weight ?? spool.filament.weight ?? 1000;
		const ppg = total > 0 ? price / total : 0;
		addRow(stats, "Price/g", `${ppg.toFixed(3)} €`);
	}

	// Temperatures
	if (spool.filament.settings_extruder_temp || spool.filament.settings_bed_temp) {
		popup.createDiv({ cls: "pm-hover-separator" });
		const temps = popup.createDiv({ cls: "pm-hover-details" });
		if (spool.filament.settings_extruder_temp) {
			addRow(temps, "Nozzle", `${spool.filament.settings_extruder_temp}°C`);
		}
		if (spool.filament.settings_bed_temp) {
			addRow(temps, "Bed", `${spool.filament.settings_bed_temp}°C`);
		}
	}

	// Location & Last used
	if (spool.location) {
		addRow(popup.createDiv({ cls: "pm-hover-details" }), "Location", spool.location);
	}
	if (spool.last_used) {
		addRow(popup.createDiv({ cls: "pm-hover-details" }), "Last used", formatDate(spool.last_used));
	}

	// Position — no gap so mouse can travel from chip to popup
	const rect = anchor.getBoundingClientRect();
	popup.style.top = `${rect.bottom + window.scrollY}px`;
	popup.style.left = `${rect.left + window.scrollX}px`;

	const maybeClose = () => {
		setTimeout(() => {
			if (!anchor.matches(":hover") && !popup.matches(":hover")) {
				closePopup();
			}
		}, 300);
	};
	anchor.addEventListener("mouseleave", maybeClose);
	popup.addEventListener("mouseleave", maybeClose);
}
