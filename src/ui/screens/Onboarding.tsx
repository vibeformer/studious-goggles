import { useState } from 'preact/hooks';
import { navigate, routes } from '../../app/router';
import { useContent, useStore } from '../../app/store';
import { brand } from '../../config/brand';
import type { Interest } from '../../content/schema';
import { nextLevel } from '../../engine/session';
import { linesFor } from '../../host/lines';
import { fillLine } from '../../host/pick';
import { IOS_GUIDANCE, detectEnv, enableKnocks, knockSupport, type EnableResult } from '../../push/client';
import type { Profile } from '../../storage/db';
import { Button } from '../components/Button';
import { INTEREST_IDS, INTEREST_LABELS } from '../components/labels';
import { LiveRegion } from '../components/LiveRegion';
import { StepHeading } from '../components/StepHeading';
import { TimeSelect } from '../components/TimeSelect';
import { Host } from '../host/Host';

type Step = 'welcome' | 'interests' | 'reminder' | 'knocks' | 'ready';

const line = (n: number) => fillLine(linesFor('onboarding')[n]?.text ?? '');

export function enableMessage(r: EnableResult): string {
  switch (r.status) {
    case 'enabled':
      return "Daily knocks are on. I'll see you at the door.";
    case 'local-only':
      return 'Notifications are allowed. This preview build has no knock server yet, so knocks come when you press "Hear a knock now".';
    case 'denied':
      return 'Notifications are blocked for this site. You can allow them in your browser settings later. "Hear a knock now" still works inside the app.';
    case 'unsupported':
      return "This browser can't show notifications. Everything else works, and \"Hear a knock now\" knocks inside the app.";
    case 'ios-install':
      return IOS_GUIDANCE;
    case 'error':
      return `The knock could not be set up (${r.message}). You can try again from Settings.`;
  }
}

/** Welcome -> interests -> reminder and quiet hours -> notifications -> first level. */
export function OnboardingScreen() {
  const store = useStore();
  const content = useContent();
  const [step, setStep] = useState<Step>('welcome');
  const [draft, setDraft] = useState<Profile>(() => ({ ...store.data.profile, timeZone: store.clock.timeZone() }));
  const [knockMsg, setKnockMsg] = useState('');
  const [knocksTried, setKnocksTried] = useState(false);
  const support = knockSupport(detectEnv());

  const toggle = (i: Interest) =>
    setDraft((d) => ({ ...d, interests: d.interests.includes(i) ? d.interests.filter((x) => x !== i) : [...d.interests, i] }));

  const turnOn = async () => {
    const r = await enableKnocks(store.api, draft);
    setKnockMsg(enableMessage(r));
    setKnocksTried(true);
    if (r.status === 'enabled') {
      const next = { ...draft, anonId: r.anonId, knocksEnabled: true };
      setDraft(next);
      await store.saveProfile(next);
    }
  };

  const finish = async () => {
    const saved = await store.saveProfile({ ...draft, onboarded: true });
    const first = nextLevel(content.course, new Set(Object.keys(store.data.levels)), saved.interests);
    navigate(first ? routes.level(first) : routes.home);
  };

  return (
    <section class="onboarding" data-testid="onboarding" data-step={step}>
      {step === 'welcome' && (
        <>
          <StepHeading>Welcome to {brand.productName}</StepHeading>
          <Host mood="greet" line={line(0)} voice={draft.voice} />
          <p class="lead">{line(4)}</p>
          <Button onClick={() => setStep('interests')}>Let's begin</Button>
        </>
      )}
      {step === 'interests' && (
        <>
          <StepHeading>What are you curious about?</StepHeading>
          <Host mood="think" line={line(1)} size="sm" />
          <ul class="chips" aria-label="Interests">
            {INTEREST_IDS.map((i) => (
              <li key={i}>
                <button type="button" class="chip" aria-pressed={draft.interests.includes(i)} onClick={() => toggle(i)}>
                  {INTEREST_LABELS[i]}
                </button>
              </li>
            ))}
          </ul>
          <Button onClick={() => setStep('reminder')}>Next</Button>
        </>
      )}
      {step === 'reminder' && (
        <>
          <StepHeading>When should I knock?</StepHeading>
          <Host mood="knock" line={line(2)} size="sm" />
          <TimeSelect legend="Daily knock time" value={draft.reminderTime} onChange={(v) => setDraft({ ...draft, reminderTime: v })} testId="reminder-time" />
          <p>{line(3)}</p>
          <TimeSelect
            legend="Quiet hours start"
            value={draft.quiet?.start ?? '21:00'}
            onChange={(v) => setDraft({ ...draft, quiet: { start: v, end: draft.quiet?.end ?? '08:00' } })}
          />
          <TimeSelect
            legend="Quiet hours end"
            value={draft.quiet?.end ?? '08:00'}
            onChange={(v) => setDraft({ ...draft, quiet: { start: draft.quiet?.start ?? '21:00', end: v } })}
          />
          <Button onClick={() => setStep('knocks')}>Next</Button>
        </>
      )}
      {step === 'knocks' && (
        <>
          <StepHeading>Daily knocks</StepHeading>
          <p class="lead">
            Once a day, {brand.hostName} knocks with a notification and a question. Search engines and chatbots wait to be asked; {brand.productName} comes to you every
            day.
          </p>
          {support === 'ios-install' ? (
            <p class="note" data-testid="ios-guidance">
              {IOS_GUIDANCE}
            </p>
          ) : (
            !knocksTried && <Button onClick={() => void turnOn()}>Turn on daily knocks</Button>
          )}
          <LiveRegion testId="knock-setup">{knockMsg}</LiveRegion>
          <Button variant={knocksTried || support === 'ios-install' ? 'primary' : 'quiet'} onClick={() => setStep('ready')}>
            {knocksTried || support === 'ios-install' ? 'Continue' : 'Maybe later'}
          </Button>
        </>
      )}
      {step === 'ready' && (
        <>
          <StepHeading>You're all set</StepHeading>
          <Host mood="cheer" line={line(5)} voice={draft.voice} />
          <Button onClick={() => void finish()}>Open your first volume</Button>
        </>
      )}
    </section>
  );
}
