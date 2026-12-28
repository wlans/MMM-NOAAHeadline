/*
 * The latest Area Forecast Discussion for a place, from api.weather.gov (free, no key).
 * The office comes from the coordinates. A discussion is only downloaded when there is a new one.
 */
const API = "https://api.weather.gov";
const FRESH = 5 * 60 * 1000; // several screens or a page reload don't ask NOAA again

class Noaa {
	constructor ({ fetch = globalThis.fetch, now = Date.now } = {}) {
		this.fetch = fetch;
		this.now = now;
		this.places = new Map();
		this.offices = new Map();
	}

	async get (url, userAgent) {
		const response = await this.fetch(url, { headers: { "User-Agent": userAgent, Accept: "application/ld+json" }, signal: AbortSignal.timeout(30000) });
		if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status} from ${url}`), { status: response.status });
		return response.json();
	}

	async place (latitude, longitude, userAgent) {
		// NOAA takes at most 4 decimals
		const point = [latitude, longitude].map((value) => Number(Number(value).toFixed(4))).join(",");
		if (!this.places.has(point)) {
			const data = await this.get(`${API}/points/${point}`, userAgent);
			const { cwa: office, timeZone } = data.properties || data;
			if (!office) throw new Error(`No forecast office for ${point}`);
			this.places.set(point, { office, timeZone });
		}
		return this.places.get(point);
	}

	/** @returns {Promise<{office, timeZone, id, issued, text}>} the last good one if NOAA can't be reached */
	async discussion (latitude, longitude, userAgent) {
		const { office, timeZone } = await this.place(latitude, longitude, userAgent);
		const entry = this.offices.get(office) || {};
		this.offices.set(office, entry);
		if (!entry.busy && !(entry.product && this.now() - entry.checked < FRESH)) {
			entry.busy = this.update(office, entry, userAgent).finally(() => { entry.busy = null; });
		}
		let problem = null;
		if (entry.busy) await entry.busy.catch((error) => { problem = error; });
		if (!entry.product) throw problem;
		return { ...entry.product, office, timeZone, problem };
	}

	async update (office, entry, userAgent) {
		const list = await this.get(`${API}/products/types/AFD/locations/${office}`, userAgent);
		const [latest] = list["@graph"] || [];
		if (!latest) throw new Error(`No forecast discussion from ${office}`);
		if (latest.id !== entry.product?.id) {
			const product = await this.get(`${API}/products/${latest.id}`, userAgent);
			entry.product = { id: latest.id, issued: product.issuanceTime, text: product.productText };
		}
		entry.checked = this.now();
	}
}

module.exports = Noaa;
