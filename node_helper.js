const NodeHelper = require("node_helper");
const Log = require("logger");
const Noaa = require("./noaa.js");
const { headline } = require("./headline.js");

const RETRY = 5 * 60 * 1000;
const TOO_OLD = 24 * 60 * 60 * 1000; // offices write several a day

module.exports = NodeHelper.create({
	start () {
		this.noaa = new Noaa();
		this.retries = new Map();
	},

	stop () {
		this.retries.forEach((timer) => clearTimeout(timer));
	},

	async socketNotificationReceived (notification, request) {
		if (notification !== "GET_NOAA_HEADLINE") return;
		const { id, latitude, longitude, method, maxWords, userAgent } = request;
		clearTimeout(this.retries.get(id));
		const answer = { id, headline: null, error: null };
		let retry = false;
		try {
			const found = await this.noaa.discussion(latitude, longitude, userAgent);
			if (found.problem) {
				Log.warn(`${this.name}: using the last forecast: ${found.problem.message}`);
				retry = true;
			}
			const issued = new Date(found.issued);
			if (Date.now() - issued > TOO_OLD) {
				answer.error = "No recent forecast from NOAA.";
			} else {
				// Written again each time: "tonight" becomes "Sunday night" once Sunday is over
				const { text } = headline(found.text, { method, maxWords, issued, timeZone: found.timeZone });
				if (!text) Log.warn(`${this.name}: nothing usable in the ${found.office} forecast ${found.id}`);
				answer.headline = { text, office: found.office, issued: found.issued };
			}
		} catch (error) {
			Log.error(`${this.name}: ${error.message}`);
			const outside = error.status === 404;
			answer.error = outside ? "NOAA has no forecast for this location (US only)." : "NOAA forecast not available.";
			retry = !outside;
		}
		this.sendSocketNotification("NOAA_HEADLINE", answer);
		if (retry) this.retries.set(id, setTimeout(() => this.socketNotificationReceived(notification, request), RETRY));
	}
});
