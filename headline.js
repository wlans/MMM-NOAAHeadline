/*
 * Turns NOAA's Area Forecast Discussion (AFD) into a short headline.
 * No dependencies, no network.
 */
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY = `(?:${DAYS.join("|")})`;
const words = (text) => (text.match(/\S+/g) || []).length;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/* ---------- reading the product ---------- */

/** The sections of an AFD: { "KEY MESSAGES": "...", "SHORT TERM": "...", "KEY MESSAGE 1": "..." } */
function parseSections (productText) {
	const sections = {};
	const text = String(productText || "").replace(/\r/g, "");
	// ".SHORT TERM /TONIGHT THROUGH TUESDAY NIGHT/...", ".LONG TERM (THU-SUN)...", "KEY MESSAGE 2..."
	const header = /^(?:\.(?=[A-Z])|(?=KEY MESSAGE \d))([A-Z][A-Z '&]*?(?: \d+)?)\s*(?:\/[^/\n]*\/|\([^)\n]*\)|, ?(?:Issued|Updated?)[^\n]*?)?\s*\.\.\.[ \t]*/gm;
	const found = [...text.matchAll(header)];
	found.forEach((match, i) => {
		const from = match.index + match[0].length;
		let body = text.slice(from, i + 1 < found.length ? found[i + 1].index : undefined);
		body = body.split(/^(?:&&|\$\$)/m)[0].trim();
		const name = match[1].trim();
		if (body && !sections[name]) sections[name] = body;
	});
	return sections;
}

/** Joins NOAA's hard-wrapped lines and drops what only makes sense to forecasters. */
function clean (text) {
	return text
		.replace(/^\s*(?:Updated? at .*|Issued at .*|\d+\/\d{3,4} [AP]M\.?)\s*$/gim, "")
		.replace(/([a-z])-[ \t]*\n[ \t]*([a-z])/g, "$1$2")
		.replace(/\((?=[^)]*\d)[^)]*\)/g, "") // "(1 1/2 to 2 1/2 ft inundation above ground)"
		.replace(/\bT-(\d+)"/g, "up to $1 inches")
		.replace(/(\d)"/g, "$1 inches").replace(/\bft\b/g, "feet")
		.replace(/\bMon\b/g, "Monday").replace(/\bTues?\b/g, "Tuesday").replace(/\bWed\b/g, "Wednesday")
		.replace(/\bThu(?:rs)?\b/g, "Thursday").replace(/\bFri\b/g, "Friday").replace(/\bSat\b/g, "Saturday")
		.replace(/\bNew Years\b/g, "New Year's").replace(/\bnight-?time\b/gi, "nighttime")
		.replace(/\s+/g, " ").replace(/ ([.,;])/g, "$1").trim();
}

/** "tonight" means the night it was written: once that day is over, name the day. */
function resolveRelative (text, issued, now, timeZone) {
	const day = (date) => new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone }).format(date);
	const date = (value) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(value);
	if (!issued || date(issued) === date(now)) return text;
	const next = day(new Date(issued.getTime() + 864e5));
	return text
		.replace(/\b(?:this|today) (morning|afternoon|evening)\b/gi, `${day(issued)} $1`)
		.replace(/\btonight\b/gi, `${day(issued)} night`)
		.replace(/\btoday\b/gi, day(issued))
		.replace(/\btomorrow\b/gi, next);
}

const sentences = (text) => clean(text).split(/(?<=[a-z)\d][.!?]) +(?=[A-Z])/).map((s) => s.trim()).filter(Boolean);

/** A list ("1) ...", "- ...") as its items; other text as its sentences. */
function items (body) {
	const bullet = /^[ \t]*(?:(?:[-*•][ \t]+)?\d+[).]|[-*•])[ \t]+/m;
	if (!bullet.test(body)) return sentences(body);
	return body.split(new RegExp(bullet.source, "gm")).slice(bullet.exec(body).index === 0 ? 0 : 1).map(clean).filter(Boolean);
}

/** The best text an AFD has for an outlook, most useful section first. */
function source (sections) {
	const pick = (name) => Object.keys(sections).find((key) => key === name || key === `${name}S`);
	for (const name of ["KEY MESSAGE", "SYNOPSIS"]) {
		const key = pick(name);
		if (key && items(sections[key]).length) return { section: key, items: items(sections[key]) };
	}
	const parts = ["SHORT TERM", "LONG TERM", "DISCUSSION"].filter((name) => sections[name]);
	if (!parts.length) return { section: null, items: [] };
	return { section: parts.join(" + "), items: parts.flatMap((name) => sentences(sections[name]).slice(0, 4)) };
}

/* ---------- what matters ---------- */

const WEATHER = [
	["storm", 3, /\b(?:winter storm|coastal storm|storm system|much stronger storm|nor'?easter|hurricane|tropical storm|blizzard|storm)\b/i],
	["snow", 3, /\bsnow(?:fall)?\b/i], ["ice", 3, /\b(?:freezing rain|ice accumulation|sleet|icy)\b/i],
	["thunderstorms", 3, /\bthunderstorms?\b/i], ["flooding", 2, /\b(?:flooding|inundation)\b/i],
	["rain", 2, /\b(?:rain(?:fall)?|showers|precipitation)\b/i], ["wind", 2, /\b(?:winds?|gusts?|gusty|windy)\b/i],
	["fog", 1, /\bfog\b/i], ["system", 1, /\b(?:systems|fronts)\b/i], ["dry", 1, /\b(?:quiet|dry|drier|sunny)\b/i],
	["temperature", 2, /\b(?:temperatures?|warm(?:er|ing)|cool(?:er|ing)|cold(?:er)?|mild|lows|highs|heat)\b/i]
];
const EXPERT = /\b(?:MVFR|VFR|IFR|kt|mb|QPF|CWA|LLJ|PoPs?|CAMs?|GFS|ECMWF|NBM|ensembles?|guidance|shortwave|advection|isentropic|marine|gales?|SCA|surf|seas)\b/i;

function daysIn (text) {
	const found = new Set((text.match(new RegExp(`\\b${DAY}\\b`, "g")) || []));
	for (const m of text.matchAll(new RegExp(`\\b(${DAY})\\b[^.]*?\\b(?:through|to|into)\\b[^.]*?\\b(${DAY})\\b`, "g"))) {
		for (let i = DAYS.indexOf(m[1]), n = 0; n < 7; n++, i = (i + 1) % 7) { found.add(DAYS[i]); if (DAYS[i] === m[2]) break; }
	}
	if (/\b(?:today|tonight)\b/i.test(text)) found.add("now");
	if (/\b(?:week|weekend|New Year's|January \d)/i.test(text)) found.add("later");
	return found;
}

/** The set of items that fits and says the most: weather kinds and days, each counted once. */
function choose (list, maxWords) {
	const facts = list.slice(0, 14).map((text) => ({
		text, words: words(text), days: daysIn(text),
		kinds: WEATHER.filter(([, , re]) => re.test(text)), expert: EXPERT.test(text)
	}));
	let best = { score: 0, set: [] };
	for (let mask = 1; mask < 1 << facts.length; mask++) {
		const set = facts.filter((_, i) => mask & (1 << i));
		if (set.reduce((sum, f) => sum + f.words, 0) > maxWords) continue;
		const kinds = new Map(set.flatMap((f) => f.kinds).map(([name, weight]) => [name, weight]));
		const days = new Set(set.flatMap((f) => [...f.days]));
		const score = [...kinds.values()].reduce((a, b) => a + b, 0) + days.size * 1.2 + (mask & 1 ? 2 : 0) - set.filter((f) => f.expert).length * 3 - set.length * 0.5;
		if (score > best.score) best = { score, set };
	}
	return best.set.map((f) => f.text);
}

/* ---------- method 1: extractive ---------- */

/** Cut a sentence at a comma so it fits; never in the middle of a clause. */
function shorten (text, maxWords) {
	if (words(text) <= maxWords) return text;
	const first = text.split(/(?<=[a-z)][.!?]) +(?=[A-Z])/)[0];
	if (words(first) <= maxWords) return first;
	const parts = first.split(/(?<=[,;]) /);
	while (parts.length > 1 && words(parts.join(" ")) > maxWords) parts.pop();
	const cut = parts.join(" ").replace(/[,;]?(?: and| with| but)?[,;]?$/, "");
	return words(cut) <= maxWords ? `${cut}.` : "";
}

/** NOAA's own sentences, cleaned up; whole ones only, or cut at a comma. */
function extractive (list, { maxWords = 45 } = {}) {
	const fitted = list.flatMap(sentences).map((text) => shorten(text, maxWords)).filter(Boolean);
	return choose(fitted, maxWords).map((text) => capital(/[.!?]$/.test(text) ? text : `${text}.`)).join(" ");
}

/* ---------- method 2: rules ---------- */

const NOT = /\b(?:no|not|without|eliminat\w+|unlikely|diminish\w*|subsid\w*|ending|low chance)\b/i;
const PART = "(?: (?:morning|afternoon|evening|night))?";
const WHEN1 = `(?:(?:late|early) )?(?:${DAY}${PART}|tonight|today|tomorrow${PART}|this (?:morning|afternoon|evening|weekend|week)|next (?:weekend|week)|(?:late|later|the end of|the rest of|the latter half of) (?:this|the|next) week|New Year's Day|January \\d+(?:-\\d+)?)`;
const WHEN = new RegExp(`\\b(?:(?:from |by )?${WHEN1}(?: (?:through|into|to|and(?: again)?) ${WHEN1})?|through (?:this week|${WHEN1}))`, "i");

// [kind, pattern (1: strength, 2: noun), name when there is no noun to keep]
const PHRASES = [
	["storm", /\b((?:(?:strong|significant|major|much stronger|next|another|slow-moving) )?(?:winter |coastal |tropical )?)(storm)(?: system)?\b/i],
	["snow", /\b(heavy |accumulating |light )?(?:mountain )?(snow)(?:fall)?\b(?! levels?)/i],
	["ice", /\b()(freezing rain|sleet)\b/i],
	["rain", /\b(heavy |moderate |light |lingering )?(rain|showers|precipitation)(?:fall)?\b/i],
	["thunderstorms", /\b(severe |strong )?(thunderstorms)\b/i],
	["wind", /\b(strong |damaging |gusty |high |breezy )?(?:(?:north|south|east|west)\w*(?:-\w+)? )?(winds?|windy|gusty)\b/i, "wind"],
	["flooding", /\b(coastal |flash |river |significant )?(flooding|inundation)\b/i, "flooding"],
	["fog", /\b(patchy |dense )?(fog)\b/i],
	["system", /\b(?:(additional |more )(?:weather )?(systems|fronts))\b/i]
];

/*
 * Is this weather only a possibility? "potential flooding" covers the one word;
 * "possibly with", "potential for" and "chance of" cover the rest of the sentence;
 * "... continues to be possible" covers all of it. When in doubt: only possible.
 */
function isMaybe (text, from, to) {
	if (/\b(?:be|are|is|remains?) possible\b/i.test(text)) return true;
	if (/\b(?:potential|possible) $/i.test(text.slice(0, from))) return true;
	if (/^[^,.;]{0,25}\b(?:possible|chances?)\b/i.test(text.slice(to))) return true;
	return /\b(?:possibly|(?:potential|possibility|chances?|threat|risk) (?:for|of)|may|might|could)\b/i.test(text.slice(0, from));
}

const and = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

function temperature (text) {
	const normal = /\b(slight(?:ly)? |well |much )?(above|below|near)[- ](?:normal|average)\b/i.exec(text);
	if (normal) return `temperatures ${(normal[1] || "").toLowerCase().replace("slight ", "slightly ")}${normal[2].toLowerCase()} normal`;
	const trend = /\b(warming trend|cooling trend|warmer|cooler|colder|mild|seasonable)\b/i.exec(text);
	if (!trend) return "";
	const word = trend[1].toLowerCase();
	return word.endsWith("trend") ? `a ${word}` : `${word} ${/r$/.test(word) ? "weather" : "temperatures"}`;
}

/** Finds the weather, time and certainty in each sentence and writes a new one from them. */
function rules (list, { maxWords = 45 } = {}) {
	const out = [];
	for (const item of list) {
		let last = "";
		for (const sentence of sentences(item)) {
			// "After a quiet period through Tuesday, strong winds ...": that time is not the wind's
			const text = sentence.replace(/^(?:After|Following|Behind|Ahead of|Before) [^,]*, /, "");
			if (EXPERT.test(text) && !/rain|snow|storm|front/i.test(text)) continue;
			const when = (WHEN.exec(text) || [""])[0].replace(/^from /i, "").replace(/ into /, " through ")
				.replace(/^(?:By|Through|Late|Early|This|Next|The|Today|Tonight|Tomorrow)\b/, (w) => w.toLowerCase());
			const time = when && when !== last ? ` ${when}` : "";
			last = when || last;
			const sure = [];
			const maybe = [];
			for (const [, pattern, name] of PHRASES) {
				const m = pattern.exec(text);
				if (!m || NOT.test(text.slice(Math.max(0, m.index - 45), m.index + m[0].length + 25))) continue;
				let strength = (m[1] || "").toLowerCase();
				let noun = name || m[2].toLowerCase();
				if (name === "wind") {
					if (/gust/i.test(text) && !strength) strength = "gusty ";
					noun = "winds";
				}
				if (noun === "storm" && !/^(?:next|another) /.test(strength)) strength = `a ${strength}`;
				if (strength.startsWith("next ")) strength = `the ${strength}`;
				(isMaybe(text, m.index, m.index + m[0].length) ? maybe : sure).push(strength + noun);
			}
			let line = "";
			if (sure.length) line = `${and(sure)}${/\blikely\b/i.test(text) ? " likely" : ""}${time}${maybe.length ? `, with ${and(maybe)} possible` : ""}`;
			else if (maybe.length) line = `${and(maybe)} possible${time}`;
			else if (/\b(?:quiet|dry|drier)\b/i.test(text) && !NOT.test(text)) line = `${/quiet/i.test(text) ? "quiet weather" : "mostly dry"}${time}`;
			const temp = temperature(text);
			if (temp) line = line ? `${line}, with ${temp}` : `${temp}${time}`;
			if (line) out.push(`${capital(line)}.`);
		}
	}
	return choose([...new Set(out)], maxWords).join(" ");
}

/**
 * The headline for one forecast discussion.
 * @returns {{text: string, section: string|null}} an empty text when there is nothing usable
 */
function headline (productText, { method = "extractive", maxWords = 45, issued = null, now = new Date(), timeZone } = {}) {
	const from = source(parseSections(productText));
	const list = from.items.map((text) => resolveRelative(text, issued, now, timeZone));
	const write = method === "rules" ? rules : extractive;
	return { text: write(list, { maxWords }), section: from.section };
}

module.exports = { headline, parseSections, source, resolveRelative, words };
