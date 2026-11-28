import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { AudioService } from '../../../core/audio/audio.service';
import { Icon } from '../../../shared/icon/icon';
import { PreviewPlayback } from './preview-playback';

/** The segments without a clip in the audio manifest for the current language. */
export function missingSegments(audio: AudioService, segments: readonly string[]): string[] {
  return segments.filter((segment) => segment.trim() !== '' && !audio.canSpeak(segment));
}

/** Plays a line from its clips and flags every segment that has no clip. */
@Component({
  selector: 'mu-preview-audio',
  imports: [TranslocoPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="play"
      data-testid="preview-play"
      [disabled]="!playable()"
      [attr.aria-label]="'admin.preview.play' | transloco: { text: segments().join(' ') }"
      (click)="play()"
    >
      <mu-icon name="speaker" />
    </button>
    @for (segment of missing(); track $index) {
      <span class="missing" data-testid="preview-missing-audio">
        {{ 'admin.preview.missingAudio' | transloco: { text: segment } }}
      </span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--mu-space-2);
    }

    .play {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--mu-touch-adult);
      height: var(--mu-touch-adult);
      border: 0;
      border-radius: 50%;
      background: var(--mu-color-secondary);
      color: var(--mu-color-on-secondary);
      cursor: pointer;

      &:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }

      mu-icon {
        width: 55%;
        height: 55%;
      }
    }

    .missing {
      padding: var(--mu-space-1) var(--mu-space-2);
      border-radius: var(--mu-radius-pill);
      border: 2px solid var(--mu-color-error-text);
      color: var(--mu-color-error-text);
      font-size: var(--mu-font-size-sm);
    }
  `,
})
export class PreviewAudio {
  private readonly audio = inject(AudioService);
  private readonly playback = inject(PreviewPlayback);

  readonly segments = input.required<readonly string[]>();

  protected readonly missing = computed(() => missingSegments(this.audio, this.segments()));
  protected readonly playable = computed(() =>
    this.segments().some((segment) => this.audio.canSpeak(segment)),
  );

  protected play(): void {
    this.playback.claim();
    this.audio.speak(this.segments());
  }
}
