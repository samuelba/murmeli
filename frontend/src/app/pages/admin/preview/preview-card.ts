import { Clipboard } from '@angular/cdk/clipboard';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { TranslocoPipe } from '@jsverse/transloco';
import { SoundEffects } from '../../../core/audio/sound-effects';
import { ErrorMessage, errorMessage } from '../../../core/errors/error-message';
import type { Language } from '../../../core/i18n/languages';
import { LearnContent } from '../../../learn/content/learn-content';
import { ExerciseHost } from '../../../learn/exercises/exercise-host';
import type { AnyAnswer } from '../../../learn/learn.models';
import { FormError } from '../../../shared/form-error/form-error';
import { PreviewApi, PreviewCheckResponse, PreviewItem } from './preview-api.service';
import { PreviewAudio } from './preview-audio';

const MAX_SEED = 2 ** 32;
const COPIED_MS = 2000;

export function sourceLabel({ source }: Pick<PreviewItem, 'source'>): string {
  return `${source.levelId} #${source.generator} seed ${source.seed}`;
}

function imageSource(target: EventTarget | null): string | null {
  if (target instanceof HTMLImageElement) {
    return target.getAttribute('src') ?? '';
  }
  if (target instanceof SVGImageElement) {
    return target.href.baseVal;
  }
  return null;
}

/** One exercise of the preview: try it, hear it, see the solution, roll a new one. */
@Component({
  selector: 'mu-preview-card',
  imports: [ExerciseHost, PreviewAudio, TranslocoPipe, MatButton, FormError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-testid': 'preview-card',
    role: 'group',
    '[attr.data-type]': 'current().type',
    '[attr.aria-label]': 'label()',
  },
  template: `
    <header>
      <span class="type">{{ current().type }}</span>
      <code>{{ label() }}</code>
      <button mat-button type="button" data-testid="preview-copy" (click)="copy()">
        {{ (copied() ? 'admin.preview.copied' : 'admin.preview.copy') | transloco }}
      </button>
    </header>
    <div class="prompt">
      <p>{{ current().prompt.text }}</p>
      <mu-preview-audio [segments]="current().prompt.speak" />
    </div>
    @for (key of [version()]; track key) {
      <div class="board">
        <mu-exercise
          [exercise]="current()"
          [locked]="checking()"
          [reveal]="solutionShown() ? current().solution : null"
          [hint]="result()?.hint ?? null"
          (answered)="check($event)"
        />
      </div>
    }
    @if (result(); as outcome) {
      <p
        class="result"
        role="status"
        [class.correct]="outcome.correct"
        data-testid="preview-result"
      >
        {{ (outcome.correct ? 'admin.preview.correct' : 'admin.preview.wrong') | transloco }}
        @if (hintText(); as hint) {
          <span> · {{ hint }}</span>
        }
      </p>
    }
    @for (src of brokenPictures(); track src) {
      <p class="broken" data-testid="preview-broken-picture">
        {{ 'admin.preview.brokenPicture' | transloco: { src } }}
      </p>
    }
    <mu-form-error [error]="error()" />
    <div class="actions">
      <button mat-button type="button" data-testid="preview-solution" (click)="toggleSolution()">
        {{
          (solutionShown() ? 'admin.preview.hideSolution' : 'admin.preview.showSolution')
            | transloco
        }}
      </button>
      <button mat-button type="button" data-testid="preview-reset" (click)="reset()">
        {{ 'admin.preview.reset' | transloco }}
      </button>
      <button mat-button type="button" data-testid="preview-reroll" (click)="reroll()">
        {{ 'admin.preview.reroll' | transloco }}
      </button>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--mu-space-3);
      padding: var(--mu-space-4);
      border-radius: var(--mu-radius-lg);
      background: var(--mu-color-surface);
      box-shadow: var(--mu-shadow-card);
    }

    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--mu-space-2);
    }

    .type {
      font-weight: 900;
    }

    header button {
      min-height: var(--mu-touch-adult);
    }

    code {
      flex: 1;
      font-size: var(--mu-font-size-sm);
      overflow-wrap: anywhere;
    }

    .prompt {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--mu-space-3);

      p {
        margin: 0;
        font-size: var(--mu-font-size-lg);
        font-weight: 700;
      }
    }

    .board {
      padding: var(--mu-space-3);
      border-radius: var(--mu-radius-md);
      background: var(--mu-color-surface-alt);
    }

    .result,
    .broken {
      margin: 0;
      font-weight: 700;
      color: var(--mu-color-error-text);
    }

    .result.correct {
      color: var(--mu-color-success);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--mu-space-2);

      button {
        min-height: var(--mu-touch-adult);
      }
    }
  `,
})
export class PreviewCard {
  private readonly api = inject(PreviewApi);
  private readonly effects = inject(SoundEffects);
  private readonly content = inject(LearnContent);
  private readonly clipboard = inject(Clipboard);

  readonly item = input.required<PreviewItem>();
  readonly locale = input.required<Language>();
  /** Every picture of this card that failed to load, so far. */
  readonly brokenChange = output<readonly string[]>();

  protected readonly current = linkedSignal(() => this.item());
  protected readonly version = signal(0);
  protected readonly solutionShown = signal(false);
  protected readonly checking = signal(false);
  protected readonly result = signal<PreviewCheckResponse | null>(null);
  protected readonly copied = signal(false);
  protected readonly error = signal<ErrorMessage | null>(null);
  protected readonly brokenPictures = signal<readonly string[]>([]);
  protected readonly label = computed(() => sourceLabel(this.current()));
  protected readonly hintText = computed(() => this.content.hint(this.result()?.hint));
  private request = 0;
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const onError = (event: Event) => {
      const src = imageSource(event.target);
      if (src !== null && !this.brokenPictures().includes(src)) {
        this.brokenPictures.update((list) => [...list, src]);
        this.brokenChange.emit(this.brokenPictures());
      }
    };
    host.addEventListener('error', onError, true);
    inject(DestroyRef).onDestroy(() => {
      host.removeEventListener('error', onError, true);
      clearTimeout(this.copiedTimer);
    });
  }

  protected async check(answer: AnyAnswer): Promise<void> {
    const request = this.request;
    this.checking.set(true);
    this.error.set(null);
    try {
      const outcome = await this.api.check(this.locale(), this.current().source, answer);
      if (request === this.request) {
        this.result.set(outcome);
        this.effects.play(outcome.correct ? 'correct' : 'wrong');
      }
    } catch (error) {
      if (request === this.request) {
        this.error.set(errorMessage(error));
      }
    } finally {
      if (request === this.request) {
        this.checking.set(false);
      }
    }
  }

  protected toggleSolution(): void {
    this.solutionShown.update((shown) => !shown);
  }

  protected reset(): void {
    this.request += 1;
    this.checking.set(false);
    this.solutionShown.set(false);
    this.result.set(null);
    this.error.set(null);
    this.version.update((version) => version + 1);
  }

  protected async reroll(): Promise<void> {
    const seed = Math.floor(Math.random() * MAX_SEED);
    const request = ++this.request;
    try {
      const item = await this.api.item(this.locale(), { ...this.current().source, seed });
      if (request !== this.request) {
        return;
      }
      this.current.set(item);
      this.reset();
      if (this.brokenPictures().length > 0) {
        this.brokenPictures.set([]);
        this.brokenChange.emit([]);
      }
    } catch (error) {
      if (request === this.request) {
        this.error.set(errorMessage(error));
      }
    }
  }

  protected copy(): void {
    this.copied.set(this.clipboard.copy(this.label()));
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.copied.set(false), COPIED_MS);
  }
}
