import type { ComponentProps } from 'preact';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';

/** A real <button> (type="button" unless told otherwise) with the app's styles. */
export function Button({ variant = 'primary', class: cls, type = 'button', ...rest }: ComponentProps<'button'> & { variant?: Variant }) {
  return <button type={type} class={['btn', `btn--${variant}`, cls].filter(Boolean).join(' ')} {...rest} />;
}
