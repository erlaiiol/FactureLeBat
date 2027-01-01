# Design System

This document records the visual identity decisions for FactureLe: palette, typography, the line-badge motif, and the motion principles. It is the "what we chose and why" companion to the roadmap — see [roadmap.md](roadmap.md) for the features these choices apply to (Phases 5–9 in particular).

These decisions came out of a visual comparison of four candidate directions ("Au carré", "Bleu de travail", "Chantier net", "Atelier sobre"). "Chantier calibré" below is a deliberate hybrid of two of them, not one of the four as originally proposed.

## Primary identity: "Terre douce"

Used everywhere in the working application, on web, Android and iOS alike — invoice/customer/product screens, dashboards, lists.

On 2027-01-01 this palette replaced the original "Chantier calibré" one (safety orange `#FF6B00`, fluorescent chartreuse, neutral black ink), judged too loud and too construction-coded. The direction is quiet design: Japanese minimalism, Scandinavian hygge, soft clay. Warm cream background, near-white sheets on top, saturated chocolate ink, and the orange kept but brought down to a pastel apricot. Type and layout did not change. Code comments and older phase docs that say "Chantier calibré" mean this same primary identity.

- **Pastels are fills, never text.** `bg-primary` is the apricot with chocolate text on it. `text-primary`, `text-warning` and `border-primary` resolve to deeper steps (`#8F3F10`, `#704C08`, `#C2622A`) through Tailwind's `--text-color-*` / `--border-color-*` namespaces, so no template has to choose. This is an invoicing tool: quiet must never mean washed out. Body, secondary and link text target 7:1; every other text pair stays above WCAG AA (4.5:1), in both themes. The deep blue and the status colors carry the contrast.
- **Never put `text-white` on `bg-primary`.** Use `text-primary-fg`.
- **Soft-clay relief.** `shadow-sm` to `shadow-xl` are redefined as wide, chocolate-tinted shadows with a faint inner top light. Borders stay: pure neumorphism would lose field edges outdoors.
- **App icon:** orange F on a dark chocolate (`#22110A`) dog-eared sheet with a thin copper outline (`#8A5A3C`), over a square split along its diagonal: lighter brown `#5E3620` top-left, darker brown `#3E2114` bottom-right. All sizes for web, Android and iOS come from one drawing: `node scripts/build-icons.cjs` in `frontend/`. The splash screens keep the plain chocolate background.

### Palette

| Token | Hex | Role |
|---|---|---|
| `bg` | `#F7E8CF` | Page background |
| `surface` | `#FFFDF8` | Cards, panels |
| `ink` | `#2A1508` | Primary text |
| `ink-soft` | `#573823` | Secondary/meta text |
| `line` | `#D6BB9A` | Hairlines, dividers |
| `accent` | `#C2622A` | Focus outline, native checkbox tint, the total's pulse (button fill is `primary`) |
| `badge-bg` | `#D5DFAB` | Line-marking badge background (see below) |
| `badge-ink` | `#2F3A17` | Line-marking badge text |
| `badge-edge` | `#98A866` | Badge border / offset shadow |

### Typography

| Role | Typeface | Weight | Note |
|---|---|---|---|
| Headings, buttons, labels | Barlow Condensed | 700 | Carries the weight and modernity — used uppercase, sparingly, never for body copy (too condensed to read comfortably at length) |
| Body / UI text | Barlow | 400 | Pairs with the condensed display face |
| **All numbers** — quantities, unit prices, line totals, invoice total | IBM Plex Mono | 500 | Tabular figures (`font-variant-numeric: tabular-nums`); precision and trustworthiness on the numbers that matter most, independent of the rest of the UI's typeface |

### The line-marking badge

The badge that marks a redistributed service line (Phase 5 — "Réparti sur les lignes") is a muted matcha green: `badge-bg` #D5DFAB with dark olive text, small border-radius (2px, not a pill), a thin darker-tint border, a 1px offset shadow, and a slight -1.5° rotation. It still reads as a physically-stamped tag rather than a soft SaaS pill; only the original fluorescent chartreuse is gone.

### Paper

Shapes follow a restrained "paper UI": warm and slightly organic, never decorative enough to slow down reading an invoice. Everything lives in the paper section of `styles.css`.

- **Hand-cut corners.** `rounded-lg`/`xl`/`2xl` resolve to four slightly unequal radii. Use these utilities as usual; don't write one-off radii.
- **Sheets.** Bordered `bg-surface` cards get a soft contact shadow automatically. The fibre grain (`.paper-grain`) is on the page background only, never under text inside a card, field or table.
- **Fields** are white, pressed into the sheet, with a clear accent ring on focus.
- **`.paper-tag`** (on `app-badge`) is a small cut label.
- **`.paper-fold`** is the logo's dog-ear, top right. Reserve it for things that *are* a document or a choice of document: the three creation modes, the invoice preview, the landing feature cards. It needs a positioned, non-scrolling element. `corner-shape: bevel` truly cuts the corner; browsers without it (Safari, so iOS) keep a rounded corner with the flap drawn inside.
- **The "+" buttons** are pebbles when closed and unfold into a dog-eared strip of paper when open; their panel unfolds from the same edge.

### Relief

One rule tells what can be clicked: **raised means clickable, pressed in means current (page, step, tab) or being pressed, flat means disabled.** Fields are the opposite of buttons: hollowed out.

It is deliberately slight: a 1px light line on top, a 3px hard edge at the bottom, a short cast shadow. No gradients. The relief section of `styles.css` applies it to any rounded, filled or outlined `<a>`/`<button>`, so new buttons get it without extra classes. `relief-pressed` marks a selected tab; `relief-none` opts out. Dashed "add" placeholders, plain text links and badges stay flat.

## Semantic colors

A Bootstrap-style status system (primary/secondary/success/warning/danger/info), derived from "Terre douce" rather than generic library defaults. Each role has a **solid** variant (filled buttons, strong emphasis) and a **subtle** variant (badges, alerts, inline status) — a soft tinted background with a deep-toned, readable text color in the same hue.

| Role | Solid bg | Solid text | Subtle bg | Subtle text | Subtle border | Typical use |
|---|---|---|---|---|---|---|
| `primary` | `#F3934A` | `#2B1608` | `#FDE6D5` | `#74340F` | `#EEB78F` | Main actions — "Enregistrer", "Prévisualiser la facture" |
| `secondary` | `#573823` | `#FFFFFF` | `#EBD3B1` | `#432A19` | `#C6A47C` | Lower-emphasis actions — "Annuler", "Retour" |
| `success` | `#3A6B45` | `#FFFFFF` | `#DFEEDD` | `#27512F` | `#A5C9A5` | Confirmations — "Facture envoyée", "Client enregistré" |
| `warning` | `#EBC26A` | `#2E2008` | `#FBEFD0` | `#5F4108` | `#E3C47C` | Needs attention, non-blocking — "SIRET non vérifié" |
| `danger` | `#AB3A25` | `#FFFFFF` | `#FBE0D8` | `#7D2413` | `#E5A593` | Blocking/destructive — "En retard de paiement", validation errors |
| `info` | `#245A78` | `#FFFFFF` | `#DBEAF1` | `#173F56` | `#9DC1D2` | Neutral notices — "À vérifier avant commande" (Phase 9's supplier suggestions are the reference case) |

Notes on the choices:

- `primary` is the identity's apricot — there is only one primary action color in the app, not a second one invented for this system.
- `danger` (`#AB3A25`, terracotta) is deliberately a different hue register from `primary` (`#F3934A`, apricot) even though both are warm — a destructive action must never look like a shade of the main CTA.
- `info` is a "calm sea" blue (deep, slightly teal), descended from the blueprint-blue explored in "Au carré" and the workwear denim from "Bleu de travail" — a callback to the directions that didn't become the primary identity, rather than an arbitrary blue.
- **Shape rule:** semantic badges are straight rectangles, small radius, no rotation. The tilted, stamped look was originally reserved for the Phase 5 line-marking badge alone; Phase 1.1-4 carves out one deliberate second use — the Devis/Facture toggle on "Nouveau document" — reusing the stamp geometry (sharp 2px corners, offset shadow, -1.5° rotation) but in `info` blue, never the badge's matcha. Color, not shape, is what an artisan actually reads as "this means a redistributed line" vs. "this is the document-type switch" — `info`'s calm-sea blue and the badge's matcha are different enough hue registers (same reasoning as `danger` vs. `primary` above) that the two never risk being mistaken for each other, even sharing the tilt. Still no third reuse without the same reasoning being re-applied here.

## Secondary identity: "Atelier sobre" (accent only)

A warmer, calmer palette reserved for the few places the application speaks about the artisan's business rather than asking them to enter numbers quickly. **Never used on "Nouvelle facture" or any other data-entry screen** — mixing it into the working UI would dilute both identities.

### Palette

| Token | Hex | Role |
|---|---|---|
| `bg` | `#F4E2C6` | Warm stone/greige background |
| `surface` | `#FFFAF0` | Cards |
| `ink` | `#2F180B` | Text |
| `ink-soft` | `#5F412C` | Secondary text |
| `walnut` | `#6B3F22` | Primary accent (buttons, emphasis) — the tone of the wood being installed |
| `moss` | `#5C6B4F` | Secondary accent (progress, confirmation) |

### Typography

Work Sans (400/700) for body and UI text; **Zilla Slab (600) reserved for headings only** — never for body copy or numbers.

### Where it's allowed to appear

1. **The invoice PDF header sent to the client** — the delivered document can afford more warmth than the screen that produced it; it's the artisan's professional face to their own client.
2. **The guided tour** (Phase 8) — a narrative, human moment, distinct from the transactional screens it's guiding the user through.
3. **"Mon activité" in settings** — company identity (name, SIRET, legal status), not transactional data entry.
4. **The public landing page** (Phase 13.3) — the application talking about the artisan's business to a stranger, the same non-transactional register as the other three spots.

If a new screen is being designed and it's unclear which identity applies, default to "Terre douce" — "Atelier sobre" is the exception, not a second theme to reach for casually.

### The mascot

The guided tour and its opt-in modal are hosted by a small character. Every step in `tour-definitions.ts` has a required `mood`, which picks `frontend/public/mascotte/<mood>.webp`.

- **Size:** 96px tall, in the card's header row beside the title, cut at the waist so it leans on the progress bar. It never sits over the page or the body text, and it's hidden when the viewport is 540px high or less.
- **Choosing a mood:** match what the step asks of the user (a choice: `perplexite`; something to fill in carefully: `concentration`; a finished tour: `fierte`, `enthousiasme`). `fatigue`, `frustration` and `tristesse` exist in the sources but aren't exported: a tutorial shouldn't look discouraged.
- **Decorative only:** `alt=""`, so the text must make sense without it.
- **Regenerating:** `node scripts/build-mascot.cjs` from `frontend/`, which reads the originals in `docs/mascotte/`.

## Motion

Motion exists to confirm a real action, never as decoration. Four duration bands cover almost everything — the two original bands stay reserved for small, frequent feedback; the two added for the UI/UX polish pass ([front/](front/README.md)) are deliberately slower, reserved for moments meant to be *felt*, not just registered:

| Band | Duration | Easing | Used for |
|---|---|---|---|
| Touch | ~120ms | none on press (instant), `cubic-bezier(.2,.8,.2,1)` on release | Direct-manipulation press feedback (`buttonPress`) — tracks the finger, doesn't confirm an outcome |
| Entrance | ~250ms | `cubic-bezier(.2,.8,.2,1)` (sharp ease-out) | A new invoice line appearing, a tour step sliding in |
| Emphasis | ~400ms | same ease-out | The total pulsing/flashing accent color when it changes, so an increment is felt, not just read |
| Materialize | ~500–650ms | same ease-out | Navbar/dropdown open-close, a "card with input fields" resolving into its finished card form (invoice/client cards) |
| Contemplative reveal | ~700–1000ms | same ease-out | Scroll-triggered fade-in of cards/sections entering the viewport |

A frequent, small-scale confirmation (a toggle, a line appearing) stays fast — the slower bands are for the handful of transitions per screen that are meant to read as premium and deliberate, not for everything at once. Reserving them for genuinely structural moments (a navbar opening, a modal opening, a form becoming a card, content entering view) is what keeps them feeling premium instead of sluggish — see [front/README.md](front/README.md)'s pitfalls list for the failure mode of over-applying them.

The Touch band is deliberately separate from the other four: it's not a *confirmation* of a completed state change (that's what Entrance/Emphasis are for) but direct manipulation feedback — the button should look pressed the instant a finger/pointer is down, with zero transition delay, and only ease back to rest on release. Applying Entrance's 250ms to the press-down edge would read as laggy under a finger, not premium.

Named effects to implement (prototyped in the design-comparison artifact):

- **`lineIn`** — fade + slight upward slide (8px) + scale from 97%. Applied when a product/service line is added to an invoice.
- **`totalPulse`** — brief scale-up (112%) with a flash to `accent` color, back to rest. Applied whenever the visible total changes — ties directly into the Phase 5/6 requirement that the total always visibly increments.
- **`badgeStamp`** — scale-in from 40% with a slight overshoot and rotation settle, evoking a stamp being applied. Applied when the redistribution badge first appears on a line.
- **Tour step transitions** — directional slide + fade between steps (forward = slide from right).
- **Tour completion — the one deliberate "reward" moment in the authenticated app** — a checkmark that draws itself (`stroke-dashoffset` animation) plus a brief soft glow around the card, on finishing the guided tour. This is the single place the working app is allowed to feel a little celebratory; everywhere else stays calm on purpose, so this moment isn't diluted by scattered animation elsewhere.
- **`heroLitany`** — the public landing page's hero (Phase 13.3): a stack of short lines cross-fades in sequence, one at a time, settling permanently on "FactureLe en 1 clic." Plays exactly once per page load, then stops for good — the trigger is "the hero has just mounted," a real, one-time state change, the same justification as `scrollReveal` firing once per element, not an idle/looping effect. Scoped to the landing page's own "Atelier sobre" storytelling register (the same register the tour-completion exception is scoped to the authenticated app's own working screens) — not a precedent for adding ambient motion to data-entry screens. Reduced motion skips the sequence outright and shows the resting "FactureLe en 1 clic" state immediately, since the generic delay-based rule below isn't enough on its own to prevent a multi-second frozen frame (see `.anim-hero-litany-line`'s dedicated `prefers-reduced-motion` override in styles.css).
- **`scrollReveal`** (Materialize/Contemplative reveal bands) — fade + slight upward slide (12–16px, deliberately larger than `lineIn`'s 8px, since it's covering more distance over a longer duration) as a card/section first enters the viewport. Fires once per element (`IntersectionObserver`, unobserve after first trigger) — never on every scroll pass, never a repeating/parallax effect. This is a one-time state change ("this element has now entered view for the first time"), not idle motion, so it doesn't break the "no animation without a real state change" rule below.
- **`asyncReveal`** (Materialize/Contemplative reveal bands) — the display treatment for any element whose content only exists after an API response: a skeleton/placeholder (a subtle, slow pulse — never a spinner icon) occupies the element's final size while the request is in flight, and the real content fades + settles into place with the same motion as `scrollReveal` the instant data arrives. This is arguably the single highest-value use of motion in the app — it turns a network wait into a deliberate pause instead of a jarring blank-then-pop, a silent `await`/`async` made invisible as anything but pacing. Unlike `scrollReveal`, the trigger is data arrival, not viewport entry — it applies even to already-visible, above-the-fold elements (invoice board columns on load, catalog/customer search results, a recalculated total, a regenerated preview). Default choice for any screen that waits on the backend, not just a decorative extra.
- **`panelStretch`** (Materialize band) — height + opacity expand/collapse from the trigger's edge, origin-aware (grows from the navbar item or dropdown trigger, not from a fixed corner). Applied to the navbar's dropdown menus and any other expand/collapse panel. Replaces an instant `display` toggle, never a generic accordion fade.
- **`cardMorph`** (Materialize band) — an editable "card with input fields" (an inline creation/edit row) visually resolving into its compact, finished card representation (invoice cards, client cards) on save: fields cross-fade into their display equivalents while the container's box eases to its finished size/radius, rather than the finished card abruptly replacing the form. Reserved for that one transition — not a general-purpose swap effect.
- **`modalMorph`** (Materialize band) — a modal panel opening/closing as a real FLIP transition anchored to the element that triggered it (its `getBoundingClientRect()`, not a raw cursor point — the same origin-aware reasoning `panelStretch` already uses), instead of an instant show/hide: the panel is pinned at the trigger's rect the instant it mounts and eases via `transform: translate()/scale()` out to its resting size (opening) or back to the trigger's rect (closing) — compositor-only, unlike `cardMorph`'s real width/height animation, specifically because these panels can contain a PDF `<iframe>`/canvas that would otherwise reflow/repaint every frame. Content stays hidden until the transform's own `Animation.finished` resolves, so the brief mid-flight scale distortion `cardMorph` avoids by animating real dimensions is never actually visible here. The backdrop fades independently (Emphasis band). Falls back to a plain scale+fade when there's no real origin to measure (keyboard-triggered open, trigger unmounted). See [front/front-1-global-shell-and-overlays.md](front/front-1-global-shell-and-overlays.md) for the full spec.
- **`buttonPress`** (Touch band) — every `app-big-button` (the single shared button component every action in the app renders through) visibly depresses (`scale(0.97)`, no transition) the instant a pointer/finger is down, and eases back to rest on release/cancel. Direct-manipulation feedback, not a confirmation of anything — see the Touch band's own reasoning above for why it's not Entrance-band. Never applied to a disabled button.
- **`lineOut`** (Entrance band) — the exit counterpart to `lineIn`: fade + slight downward slide (8px) + scale to 97%, mirroring `lineIn`'s entrance exactly in reverse. Applied when a product/service/discount line is removed from an invoice, so the row visibly leaves before its neighbors settle into the gap, instead of an instant disappearance that snaps the layout. `lineIn` had no exit counterpart before this — a real gap, not a new idea grafted on.
- **`actionConfirmMorph`** (Entrance band, ~250ms in, self-reverts after ~1.6s) — a button's label briefly gains a checkmark accessory and a success-tinted state after a copy/share-type action succeeds ("Copier le lien" → a checkmark + "Copié !"), then eases back to its normal state on its own rather than needing a second click to reset. Upgrades the plain instant text-swap this app's three "Copier" buttons already do (`invoice-create-preview-step`, `invoice-create-manual`, `subscribe.page`'s referral link) — the underlying state (`xCopied` signal) is unchanged, only its visual transition is.
- **`tabSwitch`** (Entrance band) — a sliding indicator (`transform: translateX`) tracks the active option in a plain two-or-more-option tab strip, instead of the active/inactive classes just swapping instantly. Scoped to `signature-modal`'s "Dessiner"/"Importer une photo" tabs — the one plain underline-tab pattern in the app today. **Not** applied to the Devis/Facture toggle on "Nouveau document" (`invoice-create-mode-choice`) — that toggle already uses the stamp geometry (design-system.md's own "Shape rule" above), a sliding underline would fight that visual metaphor; see `stampSwitch` instead.
- **`stampSwitch`** — when the Devis/Facture toggle's selection changes, the newly-active side replays `badgeStamp`'s existing scale-in-with-overshoot keyframe rather than an instant class swap. **Already implemented** (Phase 1.1-4, `invoice-create-mode-choice.page.ts`'s `STAMP_CLASSES`/`toggleClasses()`) — surfaced again during the 2026-08-31 brainstorm before being (nearly) re-proposed as new work; see [front/front-2-invoice-creation-flow.md](front/front-2-invoice-creation-flow.md) for the correction. Not a third reuse of the stamp shape/color (already at its sanctioned second use, per this doc's own "Shape rule") — it reuses the *motion* of an already-approved instance of the shape, the same way `scrollReveal` and `asyncReveal` already share one motion vocabulary across many call sites.
- **`pageUnfold`** (520ms, `--ease-page`) — on every platform, navigating to another page lifts a blank sheet off it along a diagonal fold, edged by a thin (10px) flat orange band: no gradient, no shadow. Going back mirrors it. It is a separate click-through layer animating only `transform`, so the new page is usable immediately and its `position: fixed` children never shift. It does not run on first load, when only query params change, or under reduced motion. Replaced `pageSlideTransition` (native-only directional slide) on 2027-01-01.

Rules that apply everywhere:

- Every animation is disabled (reduced to ~0) under `prefers-reduced-motion: reduce` — including `scrollReveal`, which must resolve straight to its final, fully-visible state (no hidden-forever content) when reduced motion is on.
- No animation runs without a real, corresponding state change — no idle/ambient motion, no animated illustrations, no looping/repeating effects. A `scrollReveal` firing the first time an element enters view counts as a real state change; the same element fading in and out repeatedly as the user scrolls past it back and forth does not, and must not be built.
- An animation is never load-bearing: the action it's attached to (submit, navigate, save, open, close) must already be valid/complete before the animation starts, and nothing waits for the animation to finish to become usable — see [front/README.md](front/README.md)'s "never block on motion" rule.
- One easing curve across every band, and durations pulled from this table only — not a per-component custom timing.

## Status

Both palettes and the type scale are implemented as Tailwind v4 `@theme` tokens in `frontend/src/styles.css`, including a dark-mode variant of "Terre douce" ("Atelier sobre" stays a light-only, accent-only treatment, per its own "where it's allowed to appear" list above). "Atelier sobre" has a fourth spot as of Phase 13.3: the public landing page (`features/landing/`).

The Materialize/Contemplative-reveal bands above are decisions made for the UI/UX polish initiative (see [front/](front/README.md)); rollout is tracked phase by phase there. `asyncReveal` is implemented app-wide: `.anim-skeleton` (styles.css) is the shared pulsing placeholder, `delayedSkeleton()` (`shared/utils/delayed-skeleton.ts`) gates it behind the ~180ms grace period, and `.anim-preview-in` (styles.css, originally written for the invoice preview mirror) is the one shared "content just arrived" reveal reused across every loading screen rather than duplicated per page. `panelStretch` is implemented as `.panel-stretch`/`.is-open` (styles.css) and used by the navbar's dropdown menus and the mobile menu, as well as (Phase 1.1-9.5) each folder card's inline product/prestation/remise checklists on "Mes dossiers". `modalMorph` is implemented (2026-08-31) across all nine modal components (`shared/utils/flip-morph.ts`, `shared/components/modal-morph.component.ts`) — build/tests verified, a live browser pass is still pending. Also implemented the same day: `buttonPress` (`BigButtonComponent`), `lineOut` (`invoice-create-lines-step.page.ts`), `actionConfirmMorph` (the app's three "Copier" buttons), `tabSwitch` (`signature-modal`'s tabs), and `pageSlideTransition` (since replaced by `pageUnfold`) — all build/tests-verified, none yet live-browser-verified; see [front/front-1-global-shell-and-overlays.md](front/front-1-global-shell-and-overlays.md) and [front/front-2-invoice-creation-flow.md](front/front-2-invoice-creation-flow.md) for per-effect status and open testing items. `stampSwitch` turned out to already exist (Phase 1.1-4), found rather than built. `scrollReveal`/`cardMorph` remain not yet implemented.

Every routed page also fades up on arrival (App's `replayPageEnterAnimation`, `.anim-page-in` in styles.css) — an Entrance-band effect that isn't one of the named Materialize/Contemplative effects above, but the same "no raw pop-in" principle applied to route changes themselves.
