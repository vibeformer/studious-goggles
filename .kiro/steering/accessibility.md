---
inclusion: fileMatch
fileMatchPattern: ["src/ui/**", "*.html", "src/styles/**"]
---

# Accessibility (WCAG 2.2 AA)

- Every game is fully playable with the keyboard alone, and every game has a Check button and an `aria-live="polite"` result region.
- Move focus to each step's heading (`tabIndex={-1}`) when the step changes.
- Use native controls first: `<fieldset><legend>` with radios for recall, labelled inputs for fill-in, real `<button>`s for actions, `<a>` for navigation. Use `htmlFor` on labels.
- Timeline: "Move up" / "Move down" buttons per item; announce each move.
- Connections: items are toggle buttons (`aria-pressed`), then a group bucket button; each placed item has a "Remove" button.
- Map: candidates are focusable `<g role="radio">` in a `role="radiogroup"` with arrow-key roving focus and a text description; non-candidates are `aria-hidden`. Always offer "Use a list instead".
- Colour contrast at least 4.5:1 for text (3:1 for large text and UI). Never use colour alone to show right or wrong.
- Visible focus: 3px gold focus ring on every interactive element.
- Respect `prefers-reduced-motion` and the in-app reduced-motion toggle (`html[data-reduced-motion]`).
- The host art is `role="img"` with a `<title>`. Decorative SVG is `aria-hidden="true"`.
- Touch targets at least 44 by 44 CSS pixels. Text resizes to 200% without loss.
- Playwright E2E runs axe on every screen; fix violations rather than disabling rules.
