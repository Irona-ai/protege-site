# protege.sh

Static marketing site for Protégé. Two pages, no build step, no dependencies.

```
index.html              landing page
benchmarks/index.html   full benchmark results
research/index.html     research index, one row per post
research/<slug>/         a research post
team/index.html         about, founder bio, roster
assets/css/site.css     all styles, Firecrawl design tokens
assets/js/site.js       nav hairline state and scroll reveals
assets/fonts/           self-hosted Inter and Geist Mono (latin + latin-ext woff2)
assets/logos/           customer logos, each brand's own published mark
assets/og.html          source for og.png, rendered with headless Chrome
CNAME                   protege.sh
.nojekyll               tells Pages to serve assets/ untouched
```

## Local preview

```bash
python3 -m http.server 8123
```

Then open http://localhost:8123.

## Design system

Ported from [firecrawl/open-scouts DESIGN_SYSTEM.md](https://github.com/firecrawl/open-scouts/blob/main/DESIGN_SYSTEM.md)
into plain CSS custom properties in `assets/css/site.css`.

- `--heat-100` `#fa5d19` is the only accent. It carries fills, strokes, borders and
  display numerals. At text size it reads 3.14:1 on white, so anything at text size
  uses `--heat-text` `#cc4a0e` (4.59:1) instead. Do not put `--heat-100` on small text.
- Suisse Intl is licensed, so Inter (the system's documented fallback) carries the
  sans role. Geist Mono carries measurement, data and labels.
- Type scale is the system's semantic scale verbatim: `.t-h1` through `.t-h5`,
  `.b-xl` through `.b-sm`, `.m-md` through `.m-xs`.
- Radii are pixel values only: 4 for badges, 6 for buttons and inputs, 8 for cards.
- Text colors come from `--text-2` and `--text-3`, both contrast-checked against
  `#ffffff` and `#fbfaf9`. The raw alpha ramp (`--black-a40` and friends) is for
  borders and fills, not for type.

The page is light-locked. The proof section is the one deliberate dark band.

## Regenerating the social card

Edit `assets/og.html`, then:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars --window-size=1200,630 --screenshot=assets/og.png "file://$PWD/assets/og.html"
```

## Deploying to GitHub Pages

1. Create the repo and push:

```bash
gh repo create <org>/protege-site --private --source=. --remote=origin --push
```

2. In the repo settings, under Pages, set Source to "Deploy from a branch",
   branch `main`, folder `/ (root)`.

3. Point DNS at Pages. For the apex `protege.sh`, four A records:

```
185.199.108.153
185.199.109.153
185.199.110.153
185.199.111.153
```

   Add `www` as a CNAME to `<org>.github.io` if you want it to resolve.
   The `CNAME` file in this repo already declares the custom domain, so Pages
   picks it up on the first deploy. Enable "Enforce HTTPS" once the certificate
   is issued.

## The customer logo wall

Each mark in `assets/logos/` is the brand's own published logo, pulled from their
site. They are rendered as single-ink silhouettes (`filter: brightness(0) saturate(0)`
at 68% opacity) so six unrelated palettes do not compete with the page's one accent.
The 68% is a floor, not a taste call: Lorikeet is live text rather than an image, so
it is held to text contrast and needs 4.5:1.
Per-logo optical height is set inline with `--h` because the marks have different
cap heights; match by eye, not by number.

Lorikeet publishes no wordmark SVG and their bird mark silhouettes into an
unreadable blob, so their name is set in type. Swap in the real file when they
send one.

The wall is a seamless marquee: two identical `.logo-track` lists inside
`.logo-marquee-inner`, translated by exactly `-50%`. The offset is
`-(100 / trackCount)%` — it was briefly `-33.3333%` against two tracks, which
made the strip snap back 318px every cycle. If you change the number of tracks,
change the keyframe with it. If you add or remove a
logo, change it in **both** tracks or the loop will jump. The second track is
`aria-hidden` and its images carry empty `alt`, so screen readers read each
brand once. It pauses on hover. Under `prefers-reduced-motion: reduce` the
animation stops, the duplicate track is hidden, and the logos wrap as a static row.
It is the only moving strip on the page; keep it that way.

## Sections that carry an argument

Three sections do work that a rewrite can quietly destroy.

**The cost meter** (`.meter`) walks one unit price up a scale: $0.018 a call to
$18,000 a million, against $200 for the same million on a specialist. The unit
prices are real and the volumes are not a customer's bill, which is why the note
under it says so. Do not swap the scale for invented customer numbers.

**Proof** (`.chart`) is three bar comparisons, and every one states its own scale
(`bars run 0 to 0.70`, `bars to scale`). A bar chart without its scale printed is
a lie by omission; if you change a number, change the width and the scale note.

**The loop** (`.loop`) is an orbit: four icon+heading nodes ride a ring, the ring
pauses on hover or focus and raises that node's heading, and clicking swaps the
detail card below. Step 3 is named Train, but the copy says
most bounded workflows never reach a training run, because that is what the
benchmarks support. Keep the label and the caveat together.

The orbit is a *control*, not decoration: each icon is a button that opens its
step, and the step headers open the same steps, with one `select()` keeping both
in sync. The path is never drawn. Below 900px the orbit is dropped, because a 2x2
ring in one column is not a ring, and a sentence carries the cycle instead.

Nodes are placed by angle, not `offset-path`: `path()` takes no percentages, so
it cannot follow a fluid container. The angle `--a` is registered with `@property`
so it can interpolate; without that registration the animation is skipped and each
node keeps its static angle, which is already the evenly-spaced layout. Spacing
comes from a negative `animation-delay`, never from `var(--i)` inside a keyframe.

The nodes are tabs over one panel (`role="tablist"`), so arrow keys, Home and End
work and the roving tabindex follows the selection. The panels carry `[hidden]`
only once JS runs, so with the script absent every step is readable.

Watch the mobile block: the desktop reveal rules set a `transform` on
`.onode-label`, and every state has to undo it below 900px or the selected node's
label lands on top of its own icon.

## Research posts

`research/` is the index; each post is `research/<slug>/index.html`. Posts reuse the
benchmarks page's furniture — `.bmk`, `.bars`/`.barset`/`.bar`, `.grid`, `.kv`,
`.callout`, `.footnote` — plus `.prose` for body copy and `.postlist` for the index.

Adding a post means four edits: the post file, a `<li>` in `research/index.html`,
two `<url>` entries in `sitemap.xml`, and the `hasPart` array in the index page's
JSON-LD.

Three traps, all of which bit while building the first post:

- **`table.grid` is `table-layout: fixed`**, which makes `min-width` on a cell a
  no-op — a long row label overflows into the next column instead of widening its
  own. Many-column tables need `.grid-wide`, which switches to `table-layout: auto`
  and leans on `.table-scroll` for the overflow.
- **`.pl-title` and `.pl-dek` are spans inside the row `<a>`**, so they need an
  explicit `display: block` or the title and the summary run together on one line.
- **The nav fits three items plus the CTA, and no more.** Adding Research made four
  and pushed `Book a call` off-screen at 390px. Contact carries `.nav-opt` and is
  hidden under 700px; it is a mailto that is also in every footer. If you add a nav
  item, re-measure at 390 before assuming it fits.

Every derived figure in a post must reproduce from a table printed in that same
post. Where a run has no standard deviations, or the arms were not run at matched
budgets, the post says so in the body — not in a footnote.

## Navigation

Four items plus the CTA: **Product** (jumps to the four-step loop), **Research**,
**About** (the team page), **Contact** (mailto, hidden below 700px). Benchmarks is
deliberately not in the nav;
it is reached from the hero's secondary button, from each proof block, and from
both footers. If that page stops getting traffic, the nav is the first place to
look.

## Calls to action

One label, one destination: **Book a call**, to `https://cal.com/tushar-ironlabs`,
in the nav, the hero, the closing card and the footer on both pages. There is no
email capture form. If you add a second CTA, give it a different job (the only
other one is "Read the benchmarks") or it will read as two buttons competing.

## The hero

Composition follows the pre-seed deck: a two-line claim with `Own yours.` in
heat, one short subline, the cycling job list, status pills, then the CTAs. The
figure is the quality-over-time chart, because the product promise is an
endpoint that improves between vendor releases.

**The distortion field** (`.hero .field`, drawn by `site.js`) is a dot lattice
displaced by three slow lenses. Each dot is pushed radially away from a lens
centre with a smoothstep falloff and tinted warm in proportion to how far it
moved. It is canvas, not SVG or CSS: it is ~1,800 nodes re-positioned per frame.
It stops drawing when the hero scrolls out of view or the tab is hidden, and
under `prefers-reduced-motion` it paints one static frame and never animates.
A radial mask keeps it out from under the headline.

**Pointer interaction.** Dots inside `PROXIMITY` tint toward heat; a fast
pointer shoves the ones it passes; a click sends a shockwave. This is the React
Bits DotGrid behaviour ported without GSAP: instead of the inertia plugin each
dot is a damped spring (`STIFF`/`DAMP`) integrated per frame, which gives the
same throw-and-settle in a few lines. Two things keep it cheap: untinted dots
are one path with a single fill, and the loop parks itself when every dot is at
rest and the pointer has left. The canvas is `pointer-events: none` and listens
on `window`, so it never eats a click.

**The tilted figure.** `.hero-fig` rotates toward the pointer, the TiltedCard
behaviour without `motion`: pointer offset from centre becomes rotateX/rotateY,
eased with a lerp each frame. Both effects are off under
`prefers-reduced-motion` and on coarse pointers.

**Verifying either of these in a headless pane is a trap.** requestAnimationFrame
is throttled when nothing is painting, so reading `.style.transform` or sampling
canvas pixels between screenshots shows nothing happening. Force a frame (take a
screenshot) after the pointer event, then read.

**The job list** (`.roles-slot`) cycles with pure CSS on an `inline-grid`, so
every option occupies the same cell and the line never reflows as it changes.
The full list is in a `sr-only` span for screen readers; with reduced motion the
cycle is hidden and that plain list becomes visible instead.

## Bar charts

Every bar on the site is `<span class="track"><span class="fill" style="width:N%">`,
styled by **class**, never by element name. A previous pass renamed the fill
element from `<i>` to `<span>` and left `.gapbar i` / `.ch-track i` behind, which
silently emptied every bar on the hero and all three proof charts: the markup was
still there, the widths were still right, and nothing rendered. If you touch the
bar markup, grep the stylesheet for the class, and look at the page afterwards.

## Editing content

Every number on both pages traces to the pre-seed deck and keeps its qualifier
(n count, standard deviation, cost basis). If you change a figure, change the
qualifier with it. The benchmarks page prints the runs that lost on purpose;
removing them removes the reason the rest is believable.
