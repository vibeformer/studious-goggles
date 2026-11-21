/** Test-only: renders a screen inside a store with injected content, clock, and push API. */
import { render } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import type { AppContent } from '../../app/content';
import { StoreGate, StoreProvider } from '../../app/store';
import type { Clock } from '../../lib/clock';
import { OffPushApi, type PushApi } from '../../push/api';

export function renderScreen(ui: ComponentChildren, opts: { content: AppContent; clock: Clock; api?: PushApi }) {
  return render(
    <StoreProvider clock={opts.clock} api={opts.api ?? new OffPushApi(async () => {})} loadContent={async () => opts.content}>
      <main>
        <StoreGate>{ui}</StoreGate>
      </main>
    </StoreProvider>,
  );
}
