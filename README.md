# christmas-gift

An interactive, personalized Christmas greeting — a small digital gift that
Deliver can send to friends, family, and loved ones through a private link.

![Screenshot](docs/screenshot.png)

Recipients open the link on any device, see a dimensional gift floating
under a winter night sky, tap it, and a cinematic unwrapping sequence
reveals a decorated Christmas tree in the snow — complete with synthesized
music, falling snow, fireworks, and a personal greeting card.

- **Live demo:** https://itshim9.github.io/christmas-gift/
- **Try a name:** https://itshim9.github.io/christmas-gift/?name=Ama
- **Link maker:** https://itshim9.github.io/christmas-gift/#make

## How it works

Everything lives in a single `index.html` — HTML, CSS, and vanilla
JavaScript. There are no frameworks, no external fonts, images, audio files,
or CDN dependencies, so the page works fully offline once loaded.

### The scene (HTML Canvas)

Two stacked canvases keep the frame cheap: a bottom canvas holds the
static world (sky, moon, haze, pine silhouettes, snow ground, and — after
the reveal — the finished tree), while the top canvas draws only what
moves each frame.

- Midnight-blue gradient sky, glowing moon with halo, ~130 twinkling
  stars (eight with cross flares), distant pine silhouettes, atmospheric
  haze, and layered snow ground with moonlit sheen.
- A dimensional gift: crimson wrapping with side faces, gold ribbon,
  layered bow, specular highlights, floating motion, ambient glow, and
  occasional golden embers.
- A ~4-second cinematic opening: anticipation (dimmed lights, ribbon
  glow, gentle zoom), unwrapping (bow release, rising lid, golden light
  and rays), a light-burst transition, then the tree reveal — branch
  growth, star ignition, sequenced fairy lights, fireworks, and snowfall.
- The tree is pre-rendered once per resize into layered curved branches
  with needle texture, snow dusting, garland swags, baubles, ~150 fairy
  lights in three chasing color groups, and a glowing star topper.
- ~140 snowflakes in three depth layers (small/far to large/near), each
  with independent size, speed, sway, and phase.
- Device pixel ratio is capped at 2, rendering pauses while the tab is
  hidden, and `prefers-reduced-motion` compresses the sequence and calms
  all nonessential animation.

### The music (Web Audio API)

Jingle Bells is synthesized at runtime — no audio files — as a delicate
music box: inharmonic sine partials per note, fast attack with long bell
decay, gentle delayed vibrato on the melody, soft major-third harmony
under sustained notes, and a quiet bass line. A generated-impulse
convolver reverb and a filtered feedback delay add room ambience, and a
dynamics compressor guards the output. The score is precomputed into
melody/harmony/bass events and scheduled with a lookahead scheduler, so
the loop is seamless.

Sound effects (tap shimmer, lid whoosh, magic burst, light-swell chime)
are synthesized too and stay subtle. Audio starts only after the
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

### Reply button

The greeting card includes a Reply button that uses `navigator.share()`
when available (the native share sheet on phones) and falls back to a
WhatsApp share link that opens the recipient's contact picker — no phone
number is hardcoded. If sharing is cancelled, nothing else happens.

### Greeting card

A frosted-glass card with champagne-gold details. On wide screens it docks
beside the tree; on phones it becomes a compact bottom sheet sized so the
tree's crown stays fully visible, scrolling internally when the message is
long.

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

The project was verified with Playwright (headless Chromium) at 380×720
and 360×640: gift opening, greeting reveal, personalized links (including
Unicode/emoji and malformed payloads), the link maker, copy/preview,
message-length limits, mute control, reduced-motion mode, layout overflow,
and console errors — 55 checks total. An `OfflineAudioContext` render of
the score was analyzed for peak level, clipping, silence, and dynamics.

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
