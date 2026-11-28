import { signal } from '@angular/core';
import { DEMO } from '../../../testing/learn-testing';
import type { PublicDemo } from '../learn.models';
import { DemoPlayback } from './demo-playback';

describe('DemoPlayback', () => {
  const demo = signal<PublicDemo | null>(DEMO);
  let speak: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;
  let playback: DemoPlayback;

  beforeEach(() => {
    vi.useFakeTimers();
    demo.set(DEMO);
    speak = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    playback = new DemoPlayback(demo, speak);
  });

  afterEach(() => vi.useRealTimers());

  it('steps through the demo, says each line and reveals the answer at the end', async () => {
    void playback.play();
    expect(playback.step()).toBe(0);
    expect(playback.cue()).toEqual({ highlight: 'objects' });
    expect(playback.reveal()).toBeNull();
    expect(speak).toHaveBeenCalledWith('Schau, hier sind Äpfel.');

    await vi.advanceTimersByTimeAsync(1800);
    expect(playback.step()).toBe(1);
    await vi.advanceTimersByTimeAsync(1800 + 3 * 700);
    expect(playback.say()).toBe('Tippe auf die Drei!');
    expect(playback.reveal()).toEqual({ value: 3 });
    await vi.advanceTimersByTimeAsync(1800);
    expect(playback.done()).toBe(true);
  });

  it('stops and resets', async () => {
    void playback.play();
    playback.stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(playback.step()).toBe(0);
    expect(playback.done()).toBe(false);

    playback.reset();
    expect(playback.step()).toBe(-1);
    expect(playback.say()).toBe('');
    expect(playback.cue()).toBeNull();
  });

  it('does nothing without a demo', async () => {
    demo.set(null);
    await playback.play();
    expect(speak).not.toHaveBeenCalled();
    expect(playback.reveal()).toBeNull();
  });
});
