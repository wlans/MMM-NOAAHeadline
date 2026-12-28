const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { headline, resolveRelative, words } = require("../headline.js");

const dir = path.join(__dirname, "samples");
const samples = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
const sample = (office) => samples.find((s) => s.office === office).productText;

test("New York: the storm, then the quiet week, in NOAA's words", () => {
	assert.equal(headline(sample("OKX")).text, "Strong coastal storm system will bring another round of heavy rain with potential flooding and strong winds to the region from late tonight through Monday night. Quiet period Tuesday through Friday (New Year's Day).");
});

test("rules: shorter, and possible weather stays possible", () => {
	assert.equal(headline(sample("OKX"), { method: "rules" }).text, "A strong coastal storm, heavy rain and strong winds late tonight through Monday night, with flooding possible. Quiet weather Tuesday through Friday.");
	assert.equal(headline(".SYNOPSIS...\nRain is likely tonight. Dry Tuesday.\n&&", { method: "rules" }).text, "Rain likely tonight. Mostly dry Tuesday.");
});

test("rules: a time or a snow level that isn't about the weather named", () => {
	const text = ".SYNOPSIS...\nAfter a quiet period through Tuesday, strong winds will develop Wednesday through Friday. Light rain returns Saturday with rising snow levels.\n&&";
	assert.equal(headline(text, { method: "rules" }).text, "Strong winds Wednesday through Friday. Light rain Saturday.");
});

test("offices without key messages use their synopsis", () => {
	assert.equal(headline(sample("SEW")).section, "SYNOPSIS");
	assert.match(headline(sample("SEW")).text, /cold front/);
});

test("every sample gives a headline within the word limit", () => {
	assert.equal(samples.length, 7);
	for (const { office, productText } of samples) {
		for (const method of ["extractive", "rules"]) {
			for (const maxWords of [25, 45]) {
				const { text } = headline(productText, { method, maxWords });
				assert.ok(text, `${office} ${method} ${maxWords}`);
				assert.ok(words(text) <= maxWords, `${office} ${method}: ${text}`);
			}
		}
	}
});

test("headers with an issue time and doubly marked lists", () => {
	const text = ".KEY MESSAGES, Issued 1248 PM MST Sun Dec 27 2026...\n\n- 1) Strong winds Wednesday.\n- 2) Snow likely Friday.\n\n&&";
	assert.equal(headline(text).text, "Strong winds Wednesday. Snow likely Friday.");
});

test("nothing usable gives an empty headline", () => {
	for (const text of ["", null, undefined, "junk", ".AVIATION...VFR.\n&&"]) assert.equal(headline(text).text, "");
});

test("tonight and tomorrow are named once the day they were written is over", () => {
	const issued = new Date("2026-12-27T23:31:00Z"); // Sunday evening in New York
	const text = "Rain late tonight, dry tomorrow.";
	assert.equal(resolveRelative(text, issued, new Date("2026-12-28T04:00:00Z"), "America/New_York"), text);
	assert.equal(resolveRelative(text, issued, new Date("2026-12-28T06:00:00Z"), "America/New_York"), "Rain late Sunday night, dry Monday.");
});
