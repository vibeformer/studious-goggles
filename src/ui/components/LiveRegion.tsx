import type { ComponentChildren } from 'preact';

/**
 * A polite live region. Render it before the message arrives so screen readers announce changes.
 * `hidden` keeps it for assistive technology only.
 */
export function LiveRegion(props: { children?: ComponentChildren; hidden?: boolean; class?: string; testId?: string }) {
  return (
    <div aria-live="polite" aria-atomic="true" class={[props.hidden ? 'sr-only' : 'live', props.class].filter(Boolean).join(' ')} data-testid={props.testId}>
      {props.children}
    </div>
  );
}
