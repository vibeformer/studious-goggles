import { useEffect, useState } from 'preact/hooks';
import { PRICING_URL, navigate, routes } from '../../app/router';
import { useStore } from '../../app/store';
import type { Interest } from '../../content/schema';
import { deleteMyData, detectEnv, disableKnocks, enableKnocks, knockSupport, updateKnocks, IOS_GUIDANCE } from '../../push/client';
import { effectiveReminderMinute, formatHHMM } from '../../shared/time';
import type { Profile } from '../../storage/db';
import { speechSupported } from '../host/speech';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { KnockButton } from '../components/KnockButton';
import { INTEREST_IDS, INTEREST_LABELS } from '../components/labels';
import { LiveRegion } from '../components/LiveRegion';
import { StepHeading } from '../components/StepHeading';
import { TimeSelect } from '../components/TimeSelect';
import { enableMessage } from './Onboarding';

/** "Daily knock at 08:30, Europe/London, quiet 21:00–08:00." (the time the knock really comes, after quiet hours). */
export function knockSchedule(p: Pick<Profile, 'reminderTime' | 'timeZone' | 'quiet'>): string {
  const at = formatHHMM(effectiveReminderMinute(p.reminderTime, p.quiet));
  return `Daily knock at ${at}, ${p.timeZone}${p.quiet ? `, quiet ${p.quiet.start}–${p.quiet.end}` : ''}.`;
}

export function SettingsScreen() {
  const store = useStore();
  const profile = store.data.profile;
  const [draft, setDraft] = useState<Profile>(profile);
  const [saved, setSaved] = useState('');
  const [knockMsg, setKnockMsg] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const support = knockSupport(detectEnv());

  // Keep the form in step with changes made elsewhere (knocks, toggles).
  useEffect(() => setDraft((d) => ({ ...d, knocksEnabled: profile.knocksEnabled, anonId: profile.anonId })), [profile.knocksEnabled, profile.anonId]);

  const toggle = (i: Interest) =>
    setDraft((d) => ({ ...d, interests: d.interests.includes(i) ? d.interests.filter((x) => x !== i) : [...d.interests, i] }));

  const save = async (e: Event) => {
    e.preventDefault();
    const p = await store.saveProfile({ interests: draft.interests, reminderTime: draft.reminderTime, quiet: draft.quiet });
    const synced = await updateKnocks(store.api, p);
    setSaved(synced ? 'Settings saved.' : 'Settings saved on this device. The knock server could not be reached, so it will try again next time you open the app.');
  };

  const setFlag = async (patch: Partial<Profile>) => {
    setDraft((d) => ({ ...d, ...patch }));
    await store.saveProfile(patch);
  };

  const turnOn = async () => {
    const r = await enableKnocks(store.api, store.data.profile);
    setKnockMsg(enableMessage(r));
    if (r.status === 'enabled') await store.saveProfile({ anonId: r.anonId, knocksEnabled: true });
  };

  const turnOff = async () => {
    try {
      await disableKnocks(store.api, store.data.profile);
      await store.saveProfile({ knocksEnabled: false });
      setKnockMsg('Daily knocks are off. The door stays open whenever you want to visit.');
    } catch {
      setKnockMsg('Daily knocks could not be turned off right now. Check your connection and try again.');
    }
  };

  const doDelete = async (force: boolean) => {
    setDeleteError(null);
    try {
      await deleteMyData(store.api, store.data.profile, () => store.deleteEverything(), { force });
      setConfirm(false);
      navigate(routes.onboarding);
    } catch {
      setDeleteError('The knock server could not be reached, so its copy of your reminder settings was not deleted.');
    }
  };

  return (
    <section class="settings" data-testid="settings">
      <StepHeading>Settings</StepHeading>

      <form class="card" onSubmit={(e) => void save(e)}>
        <h2>Interests and reminders</h2>
        <ul class="chips" aria-label="Interests">
          {INTEREST_IDS.map((i) => (
            <li key={i}>
              <button type="button" class="chip" aria-pressed={draft.interests.includes(i)} onClick={() => toggle(i)}>
                {INTEREST_LABELS[i]}
              </button>
            </li>
          ))}
        </ul>
        <TimeSelect legend="Daily knock time" value={draft.reminderTime} onChange={(v) => setDraft({ ...draft, reminderTime: v })} />
        <div class="check">
          <input
            type="checkbox"
            id="quiet-on"
            checked={draft.quiet !== null}
            onChange={(e) => setDraft({ ...draft, quiet: e.currentTarget.checked ? { start: '21:00', end: '08:00' } : null })}
          />
          <label htmlFor="quiet-on">Quiet hours</label>
        </div>
        {draft.quiet && (
          <>
            <TimeSelect legend="Quiet hours start" value={draft.quiet.start} onChange={(v) => setDraft({ ...draft, quiet: { start: v, end: draft.quiet?.end ?? '08:00' } })} />
            <TimeSelect legend="Quiet hours end" value={draft.quiet.end} onChange={(v) => setDraft({ ...draft, quiet: { start: draft.quiet?.start ?? '21:00', end: v } })} />
          </>
        )}
        <Button type="submit">Save changes</Button>
        <LiveRegion>{saved}</LiveRegion>
      </form>

      <section class="card" aria-labelledby="knocks-title">
        <h2 id="knocks-title">Daily knocks</h2>
        <p data-testid="knock-schedule">{profile.knocksEnabled ? knockSchedule(profile) : 'Daily knocks are off.'}</p>
        {support === 'ios-install' && !profile.knocksEnabled ? (
          <p class="note">{IOS_GUIDANCE}</p>
        ) : profile.knocksEnabled ? (
          <Button variant="secondary" onClick={() => void turnOff()}>
            Turn off daily knocks
          </Button>
        ) : (
          <Button onClick={() => void turnOn()}>Turn on daily knocks</Button>
        )}
        <LiveRegion testId="knock-setup">{knockMsg}</LiveRegion>
        <KnockButton label="Knock now" />
      </section>

      <section class="card" aria-labelledby="comfort-title">
        <h2 id="comfort-title">Voice and motion</h2>
        <div class="check">
          <input type="checkbox" id="voice" checked={draft.voice} disabled={!speechSupported()} onChange={(e) => void setFlag({ voice: e.currentTarget.checked })} />
          <label htmlFor="voice">Read the host's lines aloud{speechSupported() ? '' : ' (not available in this browser)'}</label>
        </div>
        <div class="check">
          <input type="checkbox" id="reduced-motion" checked={draft.reducedMotion} onChange={(e) => void setFlag({ reducedMotion: e.currentTarget.checked })} />
          <label htmlFor="reduced-motion">Reduce motion</label>
        </div>
      </section>

      <section class="card" aria-labelledby="plan-title">
        <h2 id="plan-title">Plan</h2>
        <p>Preview build: everything unlocked.</p>
        <a href={PRICING_URL}>See plans and pricing</a>
      </section>

      <section class="card" aria-labelledby="data-title">
        <h2 id="data-title">Your data</h2>
        <p>Your progress lives only on this device. Deleting it also removes your reminder settings from the knock server.</p>
        <Button variant="danger" onClick={() => setConfirm(true)}>
          Delete my data
        </Button>
      </section>

      <Dialog open={confirm} title="Delete everything?" onClose={() => setConfirm(false)} testId="delete-dialog">
        <p>This removes your progress, streak, My list, and reminder settings. It can't be undone.</p>
        {deleteError && (
          <p role="alert" class="error">
            {deleteError}
          </p>
        )}
        <div class="dialog__actions">
          <Button variant="secondary" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          {deleteError ? (
            <Button variant="danger" onClick={() => void doDelete(true)}>
              Delete on this device anyway
            </Button>
          ) : (
            <Button variant="danger" onClick={() => void doDelete(false)}>
              Delete everything
            </Button>
          )}
        </div>
      </Dialog>
    </section>
  );
}
