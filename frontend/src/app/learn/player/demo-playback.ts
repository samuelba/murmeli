import { computed, signal } from '@angular/core';
import type { AnyAnswer, DemoAction, PublicDemo } from '../learn.models';
import { cueDuration } from './demo-timing';

const DEMO_MIN_STEP_MS = 1800;
const DEMO_MS_PER_CHAR = 55;
const REVEALING: readonly (keyof DemoAction)[] = [
  'tapAnswer',
  'fillBlank',
  'placeTiles',
  'hop',
  'clap',
  'trace',
  'placeCoins',
];

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Steps through a demo: each step shows its cue and says its line, and stays at least as long
 * as the line and the cue animation take. A new `play` or `stop` cancels the running one.
 */
export class DemoPlayback {
  private generation = 0;

  readonly step = signal(-1);
  readonly done = signal(false);
  readonly cue = computed<DemoAction | null>(() => {
    const steps = this.demo()?.steps ?? [];
    return steps[this.step()]?.action ?? null;
  });
  readonly say = computed(() => this.demo()?.steps[this.step()]?.say ?? '');
  readonly reveal = computed<AnyAnswer | null>(() => {
    const demo = this.demo();
    const shown = demo?.steps
      .slice(0, this.step() + 1)
      .some((step) => REVEALING.some((key) => step.action[key] !== undefined));
    return demo && (shown || this.done()) ? demo.answer : null;
  });

  constructor(
    private readonly demo: () => PublicDemo | null | undefined,
    private readonly speak: (text: string) => Promise<void>,
  ) {}

  async play(): Promise<void> {
    const demo = this.demo();
    if (!demo) {
      return;
    }
    const generation = ++this.generation;
    this.done.set(false);
    for (const [index, step] of demo.steps.entries()) {
      this.step.set(index);
      const minimum =
        Math.max(DEMO_MIN_STEP_MS, step.say.length * DEMO_MS_PER_CHAR) +
        cueDuration(demo.type, step.action, demo.payload, demo.answer);
      await Promise.all([this.speak(step.say), wait(minimum)]);
      if (generation !== this.generation) {
        return;
      }
    }
    this.done.set(true);
  }

  stop(): void {
    this.generation += 1;
  }

  reset(): void {
    this.stop();
    this.step.set(-1);
    this.done.set(false);
  }
}
