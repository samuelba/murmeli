import { ChangeDetectionStrategy, Component, DestroyRef, inject, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { TranslocoPipe } from '@jsverse/transloco';
import { AudioService } from '../../../core/audio/audio.service';
import { ExerciseHost } from '../../../learn/exercises/exercise-host';
import type { PublicDemo } from '../../../learn/learn.models';
import { DemoPlayback } from '../../../learn/player/demo-playback';
import { PreviewAudio } from './preview-audio';
import { PreviewPlayback } from './preview-playback';

/** A level's "show me how" demo, played the way the player plays it. */
@Component({
  selector: 'mu-preview-demo',
  imports: [ExerciseHost, PreviewAudio, TranslocoPipe, MatButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-testid': 'preview-demo' },
  template: `
    <header>
      <span class="label">{{ 'admin.preview.demo' | transloco }}</span>
      <span class="type">{{ demo().type }}</span>
      <button mat-flat-button type="button" data-testid="preview-demo-play" (click)="play()">
        {{ 'admin.preview.playDemo' | transloco }}
      </button>
      <button mat-button type="button" data-testid="preview-demo-stop" (click)="stop()">
        {{ 'admin.preview.stopDemo' | transloco }}
      </button>
    </header>
    <p class="say" data-testid="preview-demo-say">{{ playback.say() || demo().prompt.text }}</p>
    <ol class="steps">
      @for (step of demo().steps; track $index) {
        <li [class.current]="$index === playback.step()">
          <span>{{ step.say }}</span>
          <mu-preview-audio [segments]="[step.say]" />
        </li>
      }
    </ol>
    <div class="board" inert>
      <mu-exercise
        [exercise]="demo()"
        [locked]="true"
        [cue]="playback.cue()"
        [reveal]="playback.reveal()"
      />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--mu-space-3);
      padding: var(--mu-space-4);
      border-radius: var(--mu-radius-lg);
      border: 2px dashed var(--mu-color-secondary);
      background: var(--mu-color-surface);
    }

    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--mu-space-2);

      button {
        min-height: var(--mu-touch-adult);
      }
    }

    .label,
    .type {
      font-weight: 900;
    }

    .type {
      flex: 1;
    }

    .say {
      margin: 0;
      font-size: var(--mu-font-size-lg);
      font-weight: 700;
    }

    .steps {
      display: flex;
      flex-direction: column;
      gap: var(--mu-space-2);
      margin: 0;
      padding-left: var(--mu-space-5);

      li {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--mu-space-2);
      }

      .current {
        font-weight: 900;
      }
    }

    .board {
      padding: var(--mu-space-3);
      border-radius: var(--mu-radius-md);
      background: var(--mu-color-surface-alt);
    }
  `,
})
export class PreviewDemo {
  private readonly audio = inject(AudioService);
  private readonly owner = inject(PreviewPlayback);

  readonly demo = input.required<PublicDemo>();

  protected readonly playback = new DemoPlayback(
    () => this.demo(),
    (text) => this.audio.play(text),
  );
  private readonly halt = () => this.playback.reset();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.owner.release(this.halt)) {
        this.audio.stop();
      }
      this.playback.reset();
    });
  }

  protected play(): void {
    this.owner.claim(this.halt);
    this.playback.reset();
    void this.playback.play();
  }

  protected stop(): void {
    this.owner.release(this.halt);
    this.playback.reset();
    this.audio.stop();
  }
}
