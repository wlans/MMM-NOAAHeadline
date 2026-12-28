/* MagicMirror² module: MMM-NOAAHeadline
 * The next days' weather in a sentence or two, from NOAA's own forecast discussion.
 * MIT licensed.
 */
Module.register("MMM-NOAAHeadline", {
	defaults: {
		latitude: null,
		longitude: null,
		method: "extractive", // NOAA's own sentences, or "rules": shorter, reworded
		maxWords: 45,
		showSource: false, // the NWS office, such as "NWS OKX"
		showTime: false, // when NOAA issued the forecast
		updateInterval: 30 * 60 * 1000,
		animationSpeed: 1000,
		userAgent: "MagicMirror-module"
	},

	requiresVersion: "2.22.0", // Node 18, for fetch

	start () {
		this.headline = null;
		this.error = null;
		if (!this.hasLocation()) {
			this.error = "Set latitude and longitude in the config of MMM-NOAAHeadline.";
			return;
		}
		this.request();
	},

	hasLocation () {
		return [this.config.latitude, this.config.longitude].every((value) => value !== null && value !== "" && Number.isFinite(Number(value)));
	},

	request () {
		const { latitude, longitude, method, maxWords, userAgent } = this.config;
		this.sendSocketNotification("GET_NOAA_HEADLINE", { id: this.identifier, latitude, longitude, method, maxWords, userAgent });
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.request(), Math.max(this.config.updateInterval, 60 * 1000));
	},

	socketNotificationReceived (notification, payload) {
		if (notification !== "NOAA_HEADLINE" || payload.id !== this.identifier) return;
		const before = JSON.stringify([this.headline, this.error]);
		this.headline = payload.headline;
		this.error = payload.error;
		// No fade when nothing changed
		if (JSON.stringify([this.headline, this.error]) !== before) this.updateDom(this.config.animationSpeed);
	},

	getStyles () {
		return ["MMM-NOAAHeadline.css"];
	},

	getDom () {
		const wrapper = document.createElement("div");
		wrapper.className = "noaa-headline";
		const add = (className, text) => {
			const element = document.createElement("div");
			element.className = className;
			element.textContent = text;
			wrapper.appendChild(element);
		};

		if (!this.headline) {
			add("small dimmed light", this.error || "Loading …");
			return wrapper;
		}
		if (!this.headline.text) return wrapper;

		add("noaa-headline-text bright light", this.headline.text);
		const details = [];
		if (this.config.showSource) details.push(`NWS ${this.headline.office}`);
		if (this.config.showTime) {
			details.push(new Date(this.headline.issued).toLocaleString(config.language, { weekday: "short", hour: "numeric", minute: "2-digit", hour12: config.timeFormat !== 24 }));
		}
		if (details.length) add("noaa-headline-details xsmall dimmed", details.join(" · "));
		return wrapper;
	}
});
