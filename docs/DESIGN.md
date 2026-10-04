# Design

The style guide. Token values live in `apps/web/app/globals.css`. If this file and the code disagree, the code wins, and you update this file in the same change.

## Rules

1. **One composition, no clutter.** The landing page is one viewport: header, hero, stats. No cards in the hero.
2. **Build on shadcn.** A new look is a `cva` variant or a prop on the component we own (`components/ui/*`). Never a hand-written replacement, never a one-off class string exported beside a component.
3. **Soft, not heavy.** One glow (`.glow-primary`), reserved for the single primary action on a screen: Get started, Sign in, Create account, Continue.
4. **A repeated motif: three dots.** The logo mark and the active sidebar indicator (`components/brand.tsx`). Do not invent another indicator.
5. **Honest copy.** No fake logos, user counts or uptime. Landing stats are product facts: the 0.5 match threshold, 3 source formats, 0 stored IPs.
6. **Motion reveals; it does not perform.** Nothing loops. The marketing backdrop is a still gradient field (there is no background video in the local build). Everything respects `prefers-reduced-motion`.
7. **Two surfaces, one token system.** Marketing and auth are always dark (`.surface-marketing`). The dashboard is the shadcn neutral theme, light and dark. Color on the marketing surface comes from the backdrop only.
8. **One type family.** Geist Sans for UI, Geist Pixel (Square) for display only, at 18px or larger: headlines, landing stats, the auth panel line. Geist Mono for code.
9. **Sentence case.** Never uppercase labels with wide tracking.
10. **Dashboard motion is quiet.** Animate arrivals (new messages, new widget messages, a source turning ready), not page loads, keystrokes or sidebar switches.

## Color has a job

The app is monochrome until color means something:

| Token | Used for |
|---|---|
| `--state-ai`, `--state-waiting`, `--state-human`, `--state-closed` | Conversation state badges; the left border on agent messages in the inbox |
| `--success` | A ready source |
| `--destructive` | Errors and failed sources |
| The workspace widget color | Only inside the widget: header, launcher, visitor bubbles, send button, suggested question borders. Text color is computed for contrast (`readableOn`). |

Panels stay gray or black. No orange "waiting" panels, no warning bars, no color floods.

## Screens

- **Landing** (`app/page.tsx`): header (logo, How it works, session-aware Sign in or Dashboard read on the client so the page stays static), hero, stats. Mobile nav in a sheet.
- **Auth** (`app/auth/layout.tsx`): one layout for sign-in and sign-up. The logo and backdrop panel never remount. The backdrop panel shows on large screens only. OTP uses the shadcn `input-otp` component. Magic link is a second button under "or continue with".
- **Dashboard shell**: shadcn sidebar with Home and Inbox only; logo at the top; user menu (avatar, name, email, theme, sign out) at the bottom; collapses to icons.
- **Home**: tabs in the URL (`?tab=widget|knowledge|install`). Widget settings flex, the preview is capped at 400px. Position cards are small, with the mini widget taking most of the card.
- **Inbox**: list | thread | visitor details. Selection and filter in the URL. One pane on a phone. Agent messages have a state-ai left border; owner messages are solid primary.
- **Widget**: launcher plus panel, white surface, workspace color in the header. On phones it fills the screen.

## Known, accepted gaps

- The live widget picks up new settings on its next page load. The dashboard preview updates instantly.
- No avatar upload for owners in V1 (Google picture or DiceBear glass).
