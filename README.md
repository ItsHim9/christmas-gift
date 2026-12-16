# christmas-gift

An interactive, personalized Christmas greeting — a small digital gift that
Deliver can send to friends, family, and loved ones through a private link.

![Screenshot](docs/screenshot.png)

Recipients open the link on any device, see a gift under a winter night sky,
tap it, and the gift opens into a snow-covered Christmas tree with a
synthesized Jingle Bells melody while a personal greeting card appears.

- **Live demo:** https://itshim9.github.io/christmas-gift/
- **Try a name:** https://itshim9.github.io/christmas-gift/?name=Ama
- **Link maker:** https://itshim9.github.io/christmas-gift/#make

## How it works

Everything lives in a single `index.html` — HTML, CSS, and vanilla
JavaScript. There are no frameworks, no external fonts, images, audio files,
or CDN dependencies, so the page works fully offline once loaded.

### The scene (HTML Canvas)

A single `<canvas>` renders the whole experience with `requestAnimationFrame`:

- A dark midnight-blue gradient sky, glowing moon, and ~90 twinkling stars.
- A hand-drawn-style Christmas tree with three curved tiers, trunk, glowing
  star topper, multicolored bulbs, and tier lights that fade in on opening.
- A string of decorative lights across the top, split into three color
  groups that illuminate in sequence.
- A red gift with gold ribbon that gently bobs until tapped; tapping lifts
  the lid, releases a sparkle burst, then reveals the tree.
- ~140 snowflakes, each with independently randomized size, fall speed,
  horizontal sway, and animation phase — no synchronized movement.
- Device pixel ratio is capped at 2, the canvas resizes correctly, and
  rendering pauses while the tab is hidden.

`prefers-reduced-motion` is respected: twinkling, swaying, and chase effects
are calmed or removed while the core experience still works.

### The music (Web Audio API)

Jingle Bells is synthesized at runtime — no audio files. Each note is a
music-box-style voice (sine fundamental plus quiet upper harmonics with a
fast attack and long exponential decay), scheduled with a lookahead
scheduler so the melody loops seamlessly. Audio only starts after the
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

1. Push this repository to GitHub (see commands below).
2. Open the repository on GitHub → **Settings** → **Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Select branch **main** and folder **/ (root)**, then **Save**.
5. After a minute or two, the site is live at
   `https://itshim9.github.io/christmas-gift/` — verify by opening the URL.

GitHub Pages cannot provide personalized Open Graph previews per recipient:
the message lives in the URL hash, which is never sent to a server, and
crawlers only see this static metadata.

## Privacy and limitations

- Personalized data exists only inside the URL — it is never sent to any
  server (the page makes no network requests at all after loading).
- Base64url is encoding, not encryption (see above).
- Web Share support varies by browser; the WhatsApp fallback covers the
  rest.
- Some browsers may briefly suspend audio; the page handles this
  gracefully and resumes on the next interaction.
- Audio quality and share-sheet behavior should be checked on real phones —
  automated tests run in headless Chromium only.

## License

[MIT](LICENSE)
