/** Optional read-aloud of the host's lines (off by default). A no-op when unsupported or off. */

export function speechSupported(): boolean {
  return typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function speak(text: string, enabled: boolean): boolean {
  if (!enabled || !text || !speechSupported()) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95;
  u.pitch = 0.9;
  speechSynthesis.speak(u);
  return true;
}

export function stopSpeaking(): void {
  if (speechSupported()) speechSynthesis.cancel();
}
