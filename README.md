# christmas-gift

An interactive, personalized Christmas greeting — a small digital gift that
Deliver can send to friends, family, and loved ones through a private link.

![Screenshot](docs/screenshot.png)

Recipients open the link on any device, see an illustrated gift floating
under a winter night sky, tap it, and a cinematic unwrapping sequence
reveals a hand-built SVG Christmas tree in the snow — complete with
synthesized-and-embedded music, falling snow, fireworks, and a personal greeting card.

- **Live demo:** https://itshim9.github.io/christmas-gift/
- **Try a name:** https://itshim9.github.io/christmas-gift/?name=Ama
- **Link maker:** https://itshim9.github.io/christmas-gift/#make

## How it works

Everything lives in a single `index.html` — HTML, CSS, and vanilla
JavaScript. There are no frameworks, no external fonts, images, audio files,
or CDN dependencies, so the page works fully offline once loaded.

### The scene (Canvas backdrop + inline SVG artwork)

The experience runs through four explicit visual states — **intro →
opening → tree → message** — each with its own composition.

Two stacked canvases form the backdrop: a bottom canvas holds the static
world (sky, moon, haze, pine silhouettes, snow ground), while the top
canvas draws only what moves each frame. The gift and the Christmas tree
are hand-built inline SVG illustrations layered above the canvas.

- Midnight-blue gradient sky, glowing moon with halo, ~130 twinkling
  stars (eight with cross flares), distant pine silhouettes, atmospheric
  haze, and layered snow ground with moonlit sheen.
- The gift is an inline SVG present: crimson wrapping with visible side
  faces, champagne-gold ribbon, a layered bow, soft ground shadow, and
  floating motion — all animation-free decoration, pure illustration.
- A ~3.5-second opening: anticipation (dimmed lights, ribbon glow,
  gentle zoom), unwrapping (bow release, rising lid, golden light and
  rays), a light-burst transition, then a dedicated **tree reveal** where
  the tree holds the stage alone for ~2 seconds before the card enters.
- The tree is a generated inline SVG: four overlapping foliage tiers with
  layered branch strokes and highlights, a gold star topper, garland
  swags, ~24 shaded ornaments, and ~88 fairy lights in three CSS-chased
  color groups.
- ~140 snowflakes in three depth layers (small/far to large/near), each
  with independent size, speed, sway, and phase.
- Device pixel ratio is capped at 2, rendering pauses while the tab is
  hidden, and `prefers-reduced-motion` compresses the sequence and calms
  all nonessential animation.

### The music (Web Audio API)

Jingle Bells is embedded in the page as a small MP3 (about 250 KB,
Base64 data URI) — there are no external audio files. On load it is
decoded once into an `AudioBuffer` via `OfflineAudioContext`, then played
on loop through a single `AudioBufferSourceNode`, so no note scheduling
or streaming happens during playback. The recording starts and ends in
silence, so the loop restarts cleanly.

The `AudioContext` and its effect graph (generated-impulse convolver
reverb, filtered feedback delay, and a dynamics compressor) are created
at page load in the suspended state and resumed inside the recipient's
first tap, keeping audio setup off the opening animation's critical
path. If the OS interrupts audio (audio-focus loss, screen off), the
context resumes on the next visibility or user interaction.

Sound effects (tap shimmer, lid whoosh, magic burst, light-swell chime)
are synthesized at runtime and stay subtle. Audio starts only after the
recipient's first tap (browser autoplay rules), a mute/unmute button is
always available, and the context is suspended while the tab is hidden.

### Personalized links

Two URL formats are supported:

- `?name=Ama` — a simple greeting for a named recipient.
- `#g=BASE64URL_DATA` — a full payload containing recipient name, sender
  name, and personal message (max 400 characters), encoded as UTF-8 JSON
  in Base64url via `TextEncoder`/`TextDecoder` (safe for emoji and
  non-English text; raw `btoa()` is never called on Unicode strings).

All URL-derived content is rendered with `textContent` — never `innerHTML`.
Payloads are validated and malformed links fall back to the default
greeting instead of crashing.

> **Encoding is not encryption.** Base64url only makes the data URL-safe;
> anyone with the link can decode the name and message. Only share links
> you're comfortable with the recipient (and anyone they forward it to)
> reading. The personal message is never committed to this repository.

### Link maker

Visit `#make` to generate a personalized link. Fill in the recipient name,
your name (defaults to "Deliver"), and an optional message (400-character
limit with a live counter). **Generate link** builds the `#g=` URL, **Copy
link** copies it (with a clipboard fallback), and **Preview** opens the
actual gift experience — your form entries are preserved when you return.

### Write back

The greeting card includes a **Write back** button that opens a small
composer inside the card (it never covers the tree): an empty text box
(300-character limit, placeholder "Write your reply...") and a Send
button that stays disabled until something is typed. Send passes exactly
what was typed to `navigator.share()` when available (the native share
sheet on phones) and otherwise opens a `wa.me` link containing only the
reply text — no pre-written message, no hardcoded phone number. If
sharing is cancelled, the composer stays open.

### Greeting card

A frosted-glass card with champagne-gold details that never overlaps the
tree. On phones the message state is a vertical composition: the tree
occupies the upper region and the card is a bounded bottom panel whose
message area scrolls internally (the Write back button and signature always
stay visible). On wide screens the card docks in a right-hand column
beside the tree.

## Run locally

No build step is required.

```bash
# any static file server works, for example:
npx serve .
# or
python -m http.server 8000
```

Then open http://localhost:3000 (or :8000).

## Deploy to GitHub Pages

1. Push this repository to GitHub.
2. Open the repository on GitHub → **Settings** → **Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Select branch **main** and folder **/ (root)**, then **Save**.
5. After a minute or two, the site is live at
   `https://itshim9.github.io/christmas-gift/` — verify by opening the URL.

GitHub Pages cannot provide personalized Open Graph previews per recipient:
the message lives in the URL hash, which is never sent to a server, and
crawlers only see this static metadata.

## Testing

The repo includes a Playwright regression suite (dev dependency only —
the page itself stays a single self-contained `index.html`):

```bash
npm install
npx playwright install chromium   # first time only
npm test                          # 73 checks across 4 viewports
npm run test:audio                # MP3 decode/loop-seam analysis
```

The suite covers the four experience states and their transitions,
repeated-tap protection, greeting reveal, personalized links (including
Unicode/emoji, malformed payloads, and `#g=` round-trips through the link
maker), copy/preview, message-length limits and scrolling, mute control,
visibility hide/show audio suspend/resume, frame-time and long-task
measurement during the opening, and console errors — at 360×640,
380×720, 720×1280, and 1440×900.

Automated signal analysis cannot judge whether music *sounds* pleasant —
subjective listening quality still needs a human ear. Audio behavior on
physical phones (autoplay policies, share sheets, WhatsApp handoff) should
also be checked on real devices.

## Privacy and limitations

- Personalized data exists only inside the URL — it is never sent to any
  server (the page makes no network requests at all after loading).
- Base64url is encoding, not encryption (see above).
- Web Share support varies by browser; the WhatsApp fallback covers the
  rest.
- Some browsers may briefly suspend audio; the page handles this
  gracefully and resumes on the next interaction.
- The cinematic sequence is compressed automatically for
  `prefers-reduced-motion` users.

## License

[MIT](LICENSE)
