# Pick a Pic

A digital photo booth for iPad. Guests take 4 photos, see them in a 2×2 grid, choose a **photo** or a **boomerang GIF**, approve it, then scan a **QR code** (or use **AirDrop**) to take it home.

![Logo](public/assets/logo-lockup-light.png)

## How it works

1. **Admin lock.** The app always opens on the admin password screen. The first time, you create the password.
2. **Events.** Create an event with a frame title, a second line (date, hashtag…), 3 or 5 seconds between shots, and one of **10 frame templates**. Live preview as you type.
3. **Booth mode.** Tap *Start booth*. The iPad shows the start screen; guests tap anywhere.

### What every guest sees

| Step | Screen |
| --- | --- |
| **How it works** | Live camera with a yellow framing guide and 4 short steps: fit everyone in the frame, 4 photos with a countdown, look at the camera, pick photo or GIF. Guests tap **I'm ready!** |
| **Pose** | "Photo 2 of 4", a new pose idea for each shot (*Big smile!*, *Silly faces!*, … *Go wild!*), a big countdown, a flash, then "Nice! ✓". |
| **Choose** | The 2×2 grid, then **Photo** or **Boomerang GIF**. |
| **Approve** | The finished photo or GIF, with **Approve**, *Change format* or *Retake*. Retake asks "Retake all 4 photos?" first. |
| **Take home** | QR code with 3-step phone instructions, plus **AirDrop / Share**. **Done · next guest** resets the booth. |

Along the way:
- A **"Look here" arrow** points at the iPad camera (it follows the iPad's rotation).
- A **step tracker** at the bottom shows Pose → Choose → Approve → Take home.
- An optional **voice guide** reads each step out loud.
- If a guest walks away, **"Still there?"** appears 10 seconds before the booth returns to the start screen.

**Leave the booth:** press and hold the **top-left corner for 2 seconds**, then enter the admin password.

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

## iPad (6th generation) tips

- **Use it upright (portrait).** The front camera is on the short edge, above the screen. In portrait, guests look at the screen and the camera at the same time. In landscape the camera sits off to the side, so eye contact is worse; the arrow still points the right way.
- The front camera is 1.2 MP. **Light from the front** (a ring light behind the iPad) makes the biggest difference in photo quality.
- Update to the latest iPadOS it supports (iPadOS 17) for camera, sharing and screen-awake support.
- Keep it plugged in. Booth mode keeps the screen awake.
- Turn the volume up for the countdown beeps and voice guide (Settings in the app can turn either off).
- A GIF takes a few seconds to build on this iPad; guests see a progress bar.

## Notes

- The admin password and events are stored **on the iPad only** (password is hashed with PBKDF2). If you forget the password: Settings → Apps → Safari → Advanced → Website Data → remove the site. This also erases your events.
- QR codes need internet at the venue. Without it, AirDrop still works.
- Photos are 960×1200 per shot; the grid is 1200×1600 JPEG; the GIF is 480×640.

## Files

- `public/` – the app (`app.js`, `frames.js` = the 10 templates, `logo.js` = the logo)
- `public/assets/` – logo files (SVG + PNG); rebuild with `npm run assets`
- `server.js` – web server, uploads and download pages
- `public/vendor/` – [gifenc](https://github.com/mattdesl/gifenc) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)
