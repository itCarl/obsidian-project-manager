export function formatWeight(grams: number): string {
	if (grams >= 1000) return `${(grams / 1000).toFixed(2)}kg`;
	return `${Math.round(grams)}g`;
}

export function formatLength(meters: number): string {
	if (meters < 1) return `${Math.round(meters * 1000)}mm`;
	return `${meters.toFixed(1)}m`;
}

export function formatDate(isoString: string): string {
	return isoString.slice(0, 10);
}

export function formatDuration(minutes: number): string {
	if (minutes < 60) return `${Math.round(minutes)}m`;
	const totalH = Math.floor(minutes / 60);
	const m = Math.round(minutes % 60);
	if (totalH < 24) {
		return m > 0 ? `${totalH}h ${m}m` : `${totalH}h`;
	}
	const weeks = Math.floor(totalH / (24 * 7));
	const days = Math.floor((totalH % (24 * 7)) / 24);
	const h = totalH % 24;
	const parts: string[] = [];
	if (weeks > 0) parts.push(`${weeks}w`);
	if (days > 0) parts.push(`${days}d`);
	if (h > 0) parts.push(`${h}h`);
	if (m > 0 && weeks === 0) parts.push(`${m}m`);
	return parts.join(" ") || "0m";
}

export function percentage(value: number, total: number): number {
	if (total <= 0) return 0;
	return Math.min(100, Math.max(0, (value / total) * 100));
}
