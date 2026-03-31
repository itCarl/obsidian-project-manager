interface CacheEntry<T> {
	promise: Promise<T>;
	expiry: number;
}

export class ApiCache {
	private store = new Map<string, CacheEntry<any>>();
	private ttlMs: number;

	constructor(ttlSeconds: number) {
		this.ttlMs = ttlSeconds * 1000;
	}

	setTtl(ttlSeconds: number) {
		this.ttlMs = ttlSeconds * 1000;
	}

	getOrFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
		const cached = this.store.get(key);
		if (cached && cached.expiry > Date.now()) {
			return cached.promise;
		}

		const promise = fetcher();
		this.store.set(key, { promise, expiry: Date.now() + this.ttlMs });
		promise.catch(() => {
			this.store.delete(key);
		});
		return promise;
	}

	clear() {
		this.store.clear();
	}
}
