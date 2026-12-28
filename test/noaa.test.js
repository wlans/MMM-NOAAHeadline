const test = require("node:test");
const assert = require("node:assert/strict");
const Noaa = require("../noaa.js");

/** A stand-in for api.weather.gov that counts what is asked. */
function fake () {
	const state = { id: "one", down: false, urls: [], clock: 0 };
	state.noaa = new Noaa({
		now: () => state.clock,
		fetch: async (url) => {
			state.urls.push(url.replace("https://api.weather.gov", ""));
			if (state.down) throw new Error("offline");
			const body = url.includes("/points/") ? { cwa: "SEW", timeZone: "America/Los_Angeles" }
				: url.includes("/types/AFD/") ? { "@graph": [{ id: state.id }] }
					: { issuanceTime: "2026-12-27T20:00:00Z", productText: `text ${state.id}` };
			return { ok: true, json: async () => body };
		}
	});
	state.ask = () => state.noaa.discussion("47.606213", -122.33207, "test");
	return state;
}
const HOUR = 3600e3;

test("finds the office from the coordinates", async () => {
	const s = fake();
	const found = await s.ask();
	assert.equal(found.office, "SEW");
	assert.equal(found.text, "text one");
	assert.deepEqual(s.urls, ["/points/47.6062,-122.3321", "/products/types/AFD/locations/SEW", "/products/one"]);
});

test("downloads a discussion only when it is new", async () => {
	const s = fake();
	await s.ask();
	s.urls.length = 0;
	await s.ask(); // just asked
	assert.deepEqual(s.urls, []);
	s.clock += HOUR;
	await s.ask(); // same id
	assert.deepEqual(s.urls, ["/products/types/AFD/locations/SEW"]);
	s.clock += HOUR;
	s.id = "two";
	assert.equal((await s.ask()).text, "text two");
});

test("two screens at once ask NOAA once", async () => {
	const s = fake();
	await s.ask();
	s.urls.length = 0;
	s.clock += HOUR;
	await Promise.all([s.ask(), s.ask()]);
	assert.equal(s.urls.length, 1);
});

test("keeps the last forecast when NOAA is down, and fails without one", async () => {
	const s = fake();
	await s.ask();
	s.clock += HOUR;
	s.down = true;
	const found = await s.ask();
	assert.equal(found.text, "text one");
	assert.equal(found.problem.message, "offline");
	const never = fake();
	never.down = true;
	await assert.rejects(never.ask(), /offline/);
});
