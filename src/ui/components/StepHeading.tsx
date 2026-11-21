import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/** A heading that takes focus when it mounts, so each new step or screen is announced. */
export function StepHeading(props: { level?: 1 | 2; children: ComponentChildren; id?: string; class?: string; takeFocus?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const takeFocus = props.takeFocus ?? true;
  useEffect(() => {
    if (takeFocus) ref.current?.focus();
  }, [takeFocus]);
  const Tag = props.level === 2 ? 'h2' : 'h1';
  return (
    <Tag ref={ref} tabIndex={-1} id={props.id} class={['step-heading', props.class].filter(Boolean).join(' ')}>
      {props.children}
    </Tag>
  );
}
