# Pick a Pic

A digital photo booth for iPad. Guests take 4 photos, see them in a 2×2 grid, choose a **photo** or a **boomerang GIF**, approve it, then scan a **QR code** (or use **AirDrop**) to take it home.

![Logo](public/assets/logo-lockup-light.png)

## How it works

1. **Admin lock.** The app always opens on the admin password screen. The first time, you create the password.
2. **Events.** Create an event with a frame title, a second line (date, hashtag…), 3 or 5 seconds between shots, and one of **10 frame templates**. Live preview as you type.
3. **Booth mode.** Tap *Start booth*. Guests tap **Tap to start** → countdown → 4 shots (each shot also records a short burst for the boomerang).
4. **Review.** The 4-photo grid appears. Guests pick **Photo** or **Boomerang GIF**, then **Approve** (or retake).
5. **Take it home.** A QR code opens a download page on their phone. **AirDrop / Share** opens the iPad share sheet.
6. **Leave the booth.** Press and hold the **top-left corner for 2 seconds**, then enter the admin password.

The booth returns to the start screen by itself after 60 s without a touch (changeable in Settings).

![Frames](docs/frames-preview.png)

## Run it

Needs Node.js 18+. No packages to install.

```bash
npm start            # http://localhost:3000
```

The iPad camera only works over **HTTPS**, so for real events deploy the server (below) and open its https address on the iPad.

### Deploy

Any Node host works (Render, Railway, Fly.io, a VPS…). Use **persistent storage** for the `data/` folder, or uploaded photos disappear when the server restarts.

| Setting | What it does |
| --- | --- |
| `PORT` | Port to listen on (hosts usually set this). |
| `UPLOAD_KEY` | Recommended. Only devices with this key can upload. Enter the same key in the app: **Settings → Upload key**. |
| `DATA_DIR` | Where photos are stored (default `./data`). Point it at your persistent disk. |
| `RETENTION_DAYS` | Photos are deleted after this many days (default 30, `0` = keep forever). |
| `PUBLIC_URL` | Optional. The public https address, if the host doesn't pass it through. |

## iPad setup

1. Open your server's https address in **Safari**.
2. Share → **Add to Home Screen**. Open Pick a Pic from the home screen (full screen, no browser bars).
3. Allow camera access when asked.
4. For events, turn on **Guided Access** (Settings → Accessibility → Guided Access, then triple-click the top button in the app) so guests can't leave the app.
5. Put the iPad on a stand at eye level with good light in front of the guests.

## Notes

- The admin password and events are stored **on the iPad only** (password is hashed with PBKDF2). If you forget the password: Settings → Apps → Safari → Advanced → Website Data → remove the site. This also erases your events.
- QR codes need internet at the venue. Without it, AirDrop still works.
- Photos are 960×1200 per shot; the grid is 1200×1600 JPEG; the GIF is 480×640.

## Files

- `public/` – the app (`app.js`, `frames.js` = the 10 templates, `logo.js` = the logo)
- `public/assets/` – logo files (SVG + PNG); rebuild with `npm run assets`
- `server.js` – web server, uploads and download pages
- `public/vendor/` – [gifenc](https://github.com/mattdesl/gifenc) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)
