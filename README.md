# NetPulse

Speed test, bufferbloat test and live network monitor. Static front end plus four Vercel Edge Functions. No build step and no dependencies.

## What it measures

- Download and upload speed over parallel streams, ignoring the TCP warm-up
- Latency, jitter and packet loss
- Bufferbloat: latency while idle, while downloading and while uploading, graded A+ to F
- Live monitor: probes Cloudflare, Google, Microsoft, Apple, GitHub and the Vercel edge every 1 to 15 seconds, with loss, jitter, sparklines and an outage log. You can add your own targets.
- Usage verdicts for streaming, video calls and gaming
- History in the browser with CSV and JSON export

## Deploy

```bash
git init && git add . && git commit -m "NetPulse"
gh repo create netpulse --public --source=. --push
```

Then open vercel.com/new, import the repository and press Deploy. Leave the framework preset as "Other" and the build command empty.

Or deploy straight from the folder:

```bash
npm i -g vercel
vercel --prod
```

## Layout

```
api/ping.js       empty 204 reply for latency probes
api/download.js   streams random bytes (up to 100 MB per request)
api/upload.js     reads and discards the request body
api/info.js       IP, approximate location and edge region
public/           index.html, style.css, app.js
```

## Notes

- Tests run against the nearest Vercel edge, not a server inside your ISP.
- Edge functions accept request bodies up to about 4 MB, so uploads use 2 MB chunks.
- Free Vercel plans have bandwidth limits. A Standard test moves roughly 100 to 300 MB at gigabit speeds.
