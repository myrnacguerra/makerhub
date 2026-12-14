# Pick a Pic

> **New:** a guest version for the App Store and Google Play, **Pick a Pic: Photo Booth**, is in [`mobile/`](mobile/README.md) — free with 3 frames, or Pro for a one-time $12.99.

A digital photo booth for iPad. Guests take 4 photos, see them in a 2×2 grid, choose a **photo** or a **stop-motion GIF**, approve it, then **AirDrop** it to their phone (or, optionally, scan a **QR code**). Every approved photo is also saved in the event's **gallery** on the iPad, which you can download as a zip after the event.

![Logo](public/assets/logo-lockup-light.png)

## How it works

1. **Admin lock.** The app always opens on the admin password screen. The first time, you create the password.
2. **Events.** Create an event with a frame title, a second line (date, hashtag…), 3 or 5 seconds between shots, and **1 or 2 of the 15 frame templates**. With 2 frames, each guest picks their favorite. Give each frame **its own color** (15 colors or any color) to match the party. Optionally let guests **add their own message** to their picture. Live preview as you type.
3. **Booth mode.** Tap *Start booth*. The iPad shows the start screen; guests tap anywhere.

### What every guest sees

| Step | Screen |
| --- | --- |
| **Pick your frame** | Only when the event has 2 frames: two big previews, tap one. |
| **How it works** | Live camera with a yellow framing guide and 4 short steps: fit everyone in the frame, 4 photos with a countdown, look at the camera, pick photo or GIF. Guests tap **I'm ready!** |
| **Pose** | "Photo 2 of 4", a new pose idea for each shot (*Big smile!*, *Silly faces!*, … *Go wild!*), a big countdown, a flash, then "Nice! ✓". |
| **Choose** | The finished frame, then **Photo** or **GIF** (a stop-motion of the 4 photos, full size, one after another). If turned on, **✎ Add your message** writes a short line (up to 32 characters) on their picture. |
| **Approve** | The finished photo or GIF, with **Approve**, *Change format* or *Retake*. Retake asks "Retake all 4 photos?" first. |
| **Take home** | **AirDrop to my phone** with 3 simple steps (or a QR code, if turned on). **Done · next guest** resets the booth. |

Along the way:
- A **"Look here" arrow** points at the iPad camera (it follows the iPad's rotation).
- A **step tracker** at the bottom shows Pose → Choose → Approve → Take home.
- An optional **voice guide** reads each step out loud.
- If a guest walks away, **"Still there?"** appears 10 seconds before the booth returns to the start screen.

**Leave the booth:** press and hold the **top-left corner for 2 seconds**, then enter the admin password.

![Frames](docs/frames-preview.png)

**The 15 frames:** Classic Noir, Gallery White, Yellow Pop, Film Strip, Instant Snaps, Bold Stripes, Halftone, Marquee Lights, Elegant Gold Line, Confetti Party, Contact Sheet, Polka Dot Strip (black & white), Handwritten, Staggered Film and Newspaper Collage (black & white). The camera preview takes the shape of the chosen frame's photo boxes, so what guests see is what gets captured.

## After the event: download the gallery

Admin → event → **Gallery** shows every approved photo and GIF.
**Download all (zip)** prepares the zip (big events are split into parts of about 150 MB), then **AirDrop / Save** opens the iPad share sheet: AirDrop it to your Mac or iPhone, or "Save to Files" (iCloud Drive, Google Drive…). When you have it, **Delete all** frees up space on the iPad.

Photos stay on the iPad until you delete them. Deleting an event also deletes its gallery.

## Hosting (free)

The app is published automatically to **GitHub Pages** (free) every time the code changes: `.github/workflows/pages.yml` publishes the `public/` folder. Open the Pages address in Safari on the iPad and **Add to Home Screen**.

After it has been opened once, the app **works offline**: no Wi-Fi is needed at the venue for the booth, the gallery or AirDrop.

### Optional: QR codes

QR codes need somewhere online to store the photos. Turn them on in **Settings → How guests get their photos → QR code + AirDrop**, and run the included server:

```bash
npm start            # Node.js 18+, no packages to install
```

Deploy it to any Node host with persistent storage (Render, Railway, Fly.io…):

| Setting | What it does |
| --- | --- |
| `PORT` | Port to listen on (hosts usually set this). |
| `UPLOAD_KEY` | Recommended. Only devices with this key can upload. Enter the same key in the app: **Settings → Upload key**. |
| `DATA_DIR` | Where photos are stored (default `./data`). Point it at your persistent disk. |
| `RETENTION_DAYS` | Photos are deleted after this many days (default 30, `0` = keep forever). |
| `PUBLIC_URL` | Optional. The public https address, if the host doesn't pass it through. |

## iPad setup

1. Open the app's https address (your GitHub Pages address) in **Safari**.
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
- Guests' iPhones need AirDrop set to **Everyone for 10 minutes** (Control Center → AirDrop). Android phones can't receive AirDrop; the share sheet can still send by Mail or Messages if the iPad is signed in to them.
- **Use the app from the Home Screen icon**, not a Safari tab: Safari may clear a website's saved data after 7 days without visits, but not for Home Screen apps. Still, download each event's gallery soon after the event.
- QR codes need internet at the venue. Without it, AirDrop still works.
- Photos are 960×1200 per shot; the grid is 1200×1600 JPEG; the GIF is a 960-pixel stop-motion of the 4 photos (same shape as the photos in the chosen frame: tall or wide; 0.4 s each, looping), with the event name and logo small in the corner. Change `GIF_STEP` in `public/app.js` to make it faster or slower.

## Files

- `public/` – the app (`app.js`, `frames.js` = the 10 templates, `logo.js` = the logo)
- `public/assets/` – logo files (SVG + PNG); rebuild with `npm run assets`
- `public/gallery.js` – event gallery storage and zip export
- `public/sw.js` – offline support
- `server.js` – optional QR code server (uploads and download pages)
- `public/vendor/` – [gifenc](https://github.com/mattdesl/gifenc) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)
