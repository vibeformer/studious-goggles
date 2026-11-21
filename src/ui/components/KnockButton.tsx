import { useRef, useState } from 'preact/hooks';
import { useContent, useStore } from '../../app/store';
import { brand } from '../../config/brand';
import { knockNow } from '../../push/client';
import { inAppKnock, type KnockMessage } from '../../sw-knock';
import { Host } from '../host/Host';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { LiveRegion } from './LiveRegion';

/**
 * "Hear a knock now" / "Knock now": a server or service-worker notification when allowed,
 * otherwise an in-app knock dialog. Never asks for permission and never fails visibly.
 */
export function KnockButton({ label, variant = 'secondary' }: { label: string; variant?: 'primary' | 'secondary' }) {
  const store = useStore();
  const content = useContent();
  const [status, setStatus] = useState('');
  const [inApp, setInApp] = useState<KnockMessage | null>(null);
  const busy = useRef(false);

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    setStatus('');
    try {
      const via = await knockNow(store.api, store.data.profile);
      if (via === 'in-app') setInApp(await inAppKnock('knock', store.clock.now(), content, store.clock.timeZone()));
      else setStatus(via === 'sent' ? 'Knock on its way. Watch for a notification.' : 'Knock knock! Look for the notification.');
    } catch {
      setInApp({ type: 'knocked', kind: 'knock', at: store.clock.now(), title: `${brand.hostName} is at your door`, body: 'Knock knock!', lineId: 'fallback' });
    } finally {
      busy.current = false;
    }
  };

  return (
    <div class="knock-button">
      <Button variant={variant} onClick={() => void run()} data-testid="knock-now">
        {label}
      </Button>
      <LiveRegion testId="knock-status">{status}</LiveRegion>
      <Dialog open={inApp !== null} title={inApp?.title ?? ''} onClose={() => setInApp(null)} testId="in-app-knock">
        <Host mood="knock" line={inApp?.body ?? ''} voice={store.data.profile.voice} size="sm" />
        <Button onClick={() => setInApp(null)}>Open the door</Button>
      </Dialog>
    </div>
  );
}
