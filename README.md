# MMM-NOAAHeadline

A [MagicMirror²](https://magicmirror.builders/) module that shows the next days' weather in a sentence or two, for the top of your mirror.

![Example](example.png)

The text comes from the *Area Forecast Discussion* that the forecasters of your National Weather Service office write several times a day. The module takes the key messages from it and leaves out the technical parts.

- Free: no account, no API key, no AI service
- No dependencies to install
- Finds your NWS office from your coordinates
- US only

It does not replace official warnings, and it can leave things out. For watches and warnings, use a module such as [MMM-NOAAAlerts](https://github.com/wlans/MMM-NOAAAlerts).

## Install

```bash
cd ~/MagicMirror/modules
git clone https://github.com/wlans/MMM-NOAAHeadline.git
```

It needs MagicMirror² 2.22 or newer and Node.js 18 or newer.

## Use

Add this to `config/config.js` and restart MagicMirror:

```js
{
	module: "MMM-NOAAHeadline",
	position: "top_bar",
	config: {
		latitude: 40.7128,
		longitude: -74.0060
	}
},
```

## Options

| Option | Default | |
|---|---|---|
| `latitude`, `longitude` | | **Required.** Your location in the US. |
| `method` | `"extractive"` | `"extractive"`: NOAA's own sentences, the ones that say the most within `maxWords`. `"rules"`: shorter, reworded by simple rules; it leaves out more and can misread a sentence. |
| `maxWords` | `45` | The longest the headline can be. |
| `showSource` | `false` | Show the NWS office, such as "NWS OKX". |
| `showTime` | `false` | Show when the forecast was issued. |
| `updateInterval` | `1800000` | How often to look for a new forecast, in milliseconds (30 minutes). It is downloaded only when there is a new one. |
| `animationSpeed` | `1000` | Fade when the text changes, in milliseconds. |
| `userAgent` | `"MagicMirror-module"` | What the module calls itself to NOAA, which [asks for](https://www.weather.gov/documentation/services-web-api) a name and suggests a contact address. |

The same forecast with both methods:

- **extractive:** Strong coastal storm system will bring another round of heavy rain with potential flooding and strong winds to the region from late tonight through Monday night. Quiet period Tuesday through Friday (New Year's Day).
- **rules:** A strong coastal storm, heavy rain and strong winds late tonight through Monday night, with flooding possible. Quiet weather Tuesday through Friday.

## Look

Change the size, width or alignment in MagicMirror's `css/custom.css`:

```css
.MMM-NOAAHeadline {
	--noaa-headline-size: 24px;
	--noaa-headline-width: 800px;
	--noaa-headline-align: left;
}
```

## When something is wrong

- If NOAA can't be reached, the last forecast stays and the module tries again after 5 minutes.
- A forecast older than 24 hours is not shown.
- "Tonight" and "tomorrow" become the name of the day once the day they were written is over.

## Tests

```bash
npm test
```

## License

MIT. The forecast text is from the National Weather Service and is in the public domain.
