/** Test-only: keyboard helpers. Elements are reached by focus and operated with key presses, never clicks. */
import userEvent from '@testing-library/user-event';

export function keyboard() {
  const user = userEvent.setup();
  return {
    user,
    /** Focus an element and press a key on it (Enter for buttons and links, Space for radios and checkboxes). */
    async press(el: Element, key = '{Enter}') {
      (el as HTMLElement).focus();
      await user.keyboard(key);
    },
    async type(el: Element, text: string) {
      (el as HTMLElement).focus();
      await user.keyboard(text);
    },
  };
}
