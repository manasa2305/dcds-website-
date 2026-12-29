# Design system

Taken from the source of the DSCS website (`src/app/globals.css`, `src/components/ui.tsx`,
`Header.tsx`, `Footer.tsx`, `ContactForm.tsx`, `Mark.tsx`, `src/lib/mark.ts`), not from screenshots.
In this repository the tokens live in `src/app/(ops)/ops.css`.

Each section says what the website does and, where EventOps differs, why.

## Colour

The website is strictly black, white and grey. EventOps adds no hue.

| Token | Hex | On the website | In EventOps |
| --- | --- | --- | --- |
| `obsidian` | `#050505` | Text, buttons, dark bands | Sidebar, text, primary buttons, charts |
| `carbon` | `#111111` | Code panels | Demo data banner |
| white | `#FFFFFF` | Page, buttons on black | Cards, top bar, active sidebar item |
| `muted` | `#595959` | Secondary text on light | Same |
| `edge` | `#8A8A8A` | Field borders | Field and button borders, second chart series |
| `silver` | `#BDBDBD` | Secondary text on dark | Same |
| `line` | `#DCDCDC` | Dark end of the `studio` gradient | Dividers |
| `wash` | `#E9E9E9` | A grey in the components | Hover, empty track, soft badge |
| `studio` | `#F1F1F1` | Middle of the `studio` gradient | Workspace background, flat |

`#595959` on `#F1F1F1` has a contrast of about 6.2:1 and `#BDBDBD` on `#050505` about 10.8:1.

**States use fill, border, icon and wording, never colour.**

| State | Look |
| --- | --- |
| Present, checked in, in progress | Solid black, tick or dot |
| Absent, draft | Thin outline |
| Already checked in, upcoming, low stock | Heavy outline, icon |
| Not valid, not recorded | Diagonal stripes, heavy outline, icon |

## Type

| Role | Family | Settings |
| --- | --- | --- |
| Display (`.display`) | Hubot Sans | weight 680, width 125%, tracking -0.035em, sentence case |
| Text | Mona Sans | 400 body, 500 labels, 560 buttons, 600 card titles |
| Large figures (`.figure`) | Mona Sans | weight 700, width 125%, tracking -0.035em |

Both are variable fonts loaded with `next/font/google`, as on the website, with the `wdth` axis.

Figures don't use Hubot because its only zero is slashed, and at display size `320` reads as `32θ`.
Mona is drawn as its companion and matches it at the same width.

| Use | Website | EventOps |
| --- | --- | --- |
| Page title | `clamp(2.3rem, 5.5vw, 6.4rem)` | `clamp(1.9rem, 3.2vw, 2.9rem)` |
| Section title | `clamp(2rem, 4.3vw, 4.75rem)` | 1.125rem, Mona 600 |
| Leading figure | none | `clamp(3rem, 5.2vw, 4.75rem)` |
| Stat | none | 2rem |
| Body | 17px, line height 1.55 | 16px, line height 1.5 |
| Table | none | 0.95rem |
| Small | 0.875rem | 0.875rem |

Sizes are smaller because these pages are worked in, not read once.

## Space and shape

- Tailwind's 4px scale. Cards have 24px padding and 16px between them.
- Page gutter: 16px on phones, 24px on tablets, 32px from 1024px.
- Content is at most 1480px wide (1680px on the website).

| Radius | Value | Used for |
| --- | --- | --- |
| pill | 999px | Buttons, badges, navigation, event selector |
| `card` | 14px (the website's `.code`) | Cards, windows, notices |
| `field` | 10px (the website's `.field`) | Inputs, option rows |

No drop shadows and no gradients. Depth comes from white on grey.

## Components

**Buttons** (`ui/Button.tsx`), all pills, at least 40px high, 44px by default, 56px for desk actions:

| Variant | Look | Hover |
| --- | --- | --- |
| `primary` | Black fill, 1.5px black inset edge | Clear, black text (the website's hover) |
| `secondary` | White, grey edge | Black edge |
| `inverse` | White, for use on black | Clear, white text |
| `quiet` | No edge | Grey fill |

One primary button in a page header. A button being saved is disabled and says what is happening.

**Links** are underlined, and the line drops slightly on hover, as on the website.
**Fields** have a 1.5px `edge` border that turns black on focus. Errors sit under the field with an icon.
**Empty states** have a 2px line on the left (the website's `Empty`), and say what to do next.
**Navigation** on desktop is a black sidebar with the current page as a white pill. On phones it is the
website's menu: black, over the whole screen, wide type, thin rules.
**Tables** become stacked blocks below 768px. Columns marked `spare` are hidden from there to 1424px; the details panel still shows them.
**Charts** use `#050505` and then `#8A8A8A`, always with a legend or a single series, and a "Show as a table" link.

## The fingerprint

The logo is drawn from `src/lib/mark.ts`, copied from the website, so its shape is identical.
On the overview it is also the attendance gauge: it fills from the core outwards as people arrive.
Keep that effect to this one place, and the sign-in page's still version.

## Motion

- Website easing `cubic-bezier(0.2, 0.8, 0.2, 1)`, 200 to 450ms. The mobile menu uses the website's `cubic-bezier(0.7, 0, 0.2, 1)`.
- Only in answer to something: hover, a window opening, the gauge filling.
- `prefers-reduced-motion` turns all of it off.

Left out on purpose: the 3D canvas, the robot (except on the participants' side), the intro, smooth scrolling, films and the custom cursor.

## The participants' side

The public pages and the participant portal use the tokens above, with the website's live 3D behind the
words. The styles are in `src/components/portal/portal.css`, all under `.portal`, so EventOps isn't affected.

One canvas (`portal/stage/Stage.tsx`, in the portal's layout) lies behind every page. A page puts an empty
`<Slot config={...} />` where 3D belongs, and the canvas follows it. Its robot and lines come from the DSCS
website's `src/three`, without the opening film, the team page and the showcase.

| Motion | Where |
| --- | --- |
| Byte puts itself together, once per visit | Public page |
| The logo leaves the hoodie and opens into rings, with the scroll | Public page |
| Byte follows the pointer and can be dragged round | Wherever it is |
| Byte turns its back while a password is typed | Login, reset and invitation |
| The logo's lines become a flag, helix, shield, signal or band, by the event's name | Events without a picture |
| Titles widen, rings turn with the scroll, pictures open like an iris | All pages |
| A ticket is printed as it opens, and a line crosses each new code | Ticket |
| Signals run up into the logo | Footer |

- three.js is fetched only once a slot comes near the screen. A phone gets none on the dashboard, tickets or login.
- With reduced motion everything stands still. Without WebGL, or with data saver, `stage/byte.webp` takes Byte's place.
- A slot is never the only way something is said. Words that share its place need `relative z-[2]`.

## Breakpoints

| Width | What changes |
| --- | --- |
| below 768px | Tables stack, menu button, search moves to the participants page |
| 768px | Tables, search in the top bar |
| 1024px | Sidebar appears (the website's main breakpoint, `64rem`) |
| 1280px | Overview and desk pages go to two columns |
| 1424px | Every table column is shown |
