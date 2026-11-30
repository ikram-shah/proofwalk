# ProofWalk design guidelines

These rules cover every surface: the iPhone app and the web pages (/, /try, /district, /district/:id, /eval, /settings).
The aim is a quiet, dense, professional tool. Neutrals do most of the work, and there is no decoration.
The tokens live in two files and hold the same values:
`web/app/src/styles.css` (`:root` CSS variables) and `ios/ElementCall/Sources/DS.swift` (`DS.Space`, `DS.Radius`).
Components use tokens only. Do not hard-code sizes.

## Type
- **Web:** base 14px, line-height 1.5. Use only these sizes: 12, 13, 14, 16, 20, 24 and 32 (`--fs-12` … `--fs-32`).
  Line heights pair with them: 16, 18, 20, 24, 28, 32 and 40.
- Use only weights 400, 500 and 600. Headings are 600. At 20px and up, they also get letter-spacing -0.01em.
- Use one family: the system stack (`--sans`). Secondary text is 13px in a muted colour (`--t2`/`--t3`).
- **iOS:** use system text styles only: `.caption`, `.footnote`, `.subheadline`, `.body`, `.headline`, `.title3` and `.title2`.
  Do not use custom point sizes above `.title2`. The one exception is the single screen title (the large navigation title).
- **The /try phone** is a picture of the iPhone app, so it follows the iOS rules in CSS pixels.
  The sizes are caption 12, footnote 13, subheadline 15, body/headline 17, title3 20 and title2 22.
  Only the large screen title goes above 22.

## Spacing (4px grid)
- Use only these values: 4, 8, 12, 16, 24, 32 and 48 (`--sp-1` … `--sp-12`).
- Card padding is 12–16. Gaps are 8–12 between cards and 24–32 between sections.
  Nothing inside a component goes above 24.
- Web content is at most 1200 wide, with a 24 page gutter (16 on phones).
  Hero and landing sections use at most 96 vertical padding.

## Shape and lines
- **Radius:** 6 for controls (`--r-ctl`) and 8 for cards and panels (`--r-card`).
  12 (`--r-phone`) is used only on the phone: the /try phone's screen cards and the iPhone app's cards.
  The phone's hardware bezel is an illustration and keeps its device curve.
  Pills (full radius) are for badges and chips only.
- **Borders:** 1px hairlines in the line colour (`--line`). Do not use 2px borders or double borders.
- **Selected states:** a 1px brand border plus an inset ring (`box-shadow: inset 0 0 0 1px var(--brand)`).
  **Keyboard focus** is a 2px inset ring (`--focus`), the minimum WCAG 2.2 focus appearance asks for; inset, so a scroll container never clips it.
  Never use an outer ring or outline, because a scroll or overflow container can clip it.
  The /try step cards use this, and every scrolling list must too.
  Global `:focus-visible` uses an inset ring.
- **Shadows:** cards have none. Popovers, menus, toasts and the ask sheet share one subtle shadow (`--shadow-pop`).
- Do not use gradients, glows, blur or backdrop filters.

## Density
- **Web list rows:** 36–40px. Buttons are 32px, or 28px for small ones. Inputs are 32px.
- **iOS:** the minimum tap target is 44pt.
- Icon tiles are 24–28px at most. Icons are 16px on the web and SF Symbols at body size on iOS, all with one stroke weight.

## Colour
- Neutrals carry the UI. Navy is used only for the primary action and for selection.
- Hi-vis yellow appears at most once per screen: either the logo or one key action.
- Condition colours (Good, Fair, Poor, Severe) mean condition only, and always appear with the word.

## Words and motion
- Write in sentence case and use no emoji.
- Do not put a subtitle under every item unless it adds information.
- Motion is 150ms ease-out (`--ease`). Do not use bounce, overshoot or float animations on the web.
  Reduced motion turns all motion off.

## Checklist before a commit
- Typecheck, unit tests, `vite build` and the Playwright smoke test all pass.
- Screens show no overflow or wrapped labels, and contrast meets WCAG AA in light and dark.
- `rg -n 'font-size: (1[579]|2[2-9]|3[^2]|[4-9][0-9])px' web/app/src/styles.css` finds nothing outside `.ph`.
- Selected states in scroll containers use inset rings only.
