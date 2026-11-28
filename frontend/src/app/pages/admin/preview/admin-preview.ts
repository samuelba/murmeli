import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { TranslocoPipe } from '@jsverse/transloco';
import { AudioService } from '../../../core/audio/audio.service';
import { ErrorMessage, errorMessage } from '../../../core/errors/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { LANGUAGES, Language } from '../../../core/i18n/languages';
import { spokenPhrases } from '../../../learn/content/learn-content';
import { EXERCISE_TYPE_IDS } from '../../../learn/learn.models';
import { FormError } from '../../../shared/form-error/form-error';
import {
  PreviewApi,
  PreviewCatalog,
  PreviewItem,
  PreviewLevel,
  PreviewTrack,
} from './preview-api.service';
import { PreviewAudio, missingSegments } from './preview-audio';
import { PreviewCard } from './preview-card';
import { PreviewDemo } from './preview-demo';

export function itemKey({ source }: Pick<PreviewItem, 'source'>): string {
  return `${source.levelId}:${source.generator}`;
}

export interface PreviewFilter {
  readonly type: string;
  readonly track: string;
  readonly search: string;
  readonly onlyProblems: boolean;
}

type Problem = (item: PreviewItem) => boolean;

interface LevelView {
  readonly level: PreviewLevel;
  readonly items: readonly PreviewItem[];
  readonly showDemo: boolean;
}

/** The tracks, worlds and levels that pass the filter, each with its visible items. */
export function filterCatalog(
  tracks: readonly PreviewTrack[],
  filter: PreviewFilter,
  itemProblem: Problem,
  demoProblem: (level: PreviewLevel) => boolean,
) {
  const search = filter.search.trim().toLowerCase();
  const typeFits = (type: string) => filter.type === '' || type === filter.type;
  return tracks
    .filter((track) => filter.track === '' || track.id === filter.track)
    .map((track) => ({
      track,
      worlds: track.worlds
        .map((world) => ({
          world,
          levels: world.levels
            .filter(
              (level) =>
                search === '' ||
                level.id.includes(search) ||
                level.title.toLowerCase().includes(search),
            )
            .map((level): LevelView => ({
              level,
              items: level.items.filter(
                (item) => typeFits(item.type) && (!filter.onlyProblems || itemProblem(item)),
              ),
              showDemo: typeFits(level.demo.type) && (!filter.onlyProblems || demoProblem(level)),
            }))
            .filter(
              (view) =>
                view.items.length > 0 ||
                view.showDemo ||
                (view.level.failures.length > 0 && filter.type === ''),
            ),
        }))
        .filter((world) => world.levels.length > 0),
    }))
    .filter((track) => track.worlds.length > 0);
}

/** Every exercise of the curriculum on one page, to check pictures, audio and answers fast. */
@Component({
  selector: 'mu-admin-preview',
  imports: [
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatSlideToggle,
    TranslocoPipe,
    FormError,
    PreviewAudio,
    PreviewCard,
    PreviewDemo,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-preview.html',
  styleUrl: './admin-preview.scss',
})
export class AdminPreviewPage implements OnInit {
  private readonly api = inject(PreviewApi);
  private readonly language = inject(LanguageService);
  private readonly document = inject(DOCUMENT);
  protected readonly audio = inject(AudioService);

  private readonly previousLanguage = this.language.language();
  private loadGeneration = 0;

  protected readonly languages = LANGUAGES;
  protected readonly types = EXERCISE_TYPE_IDS;
  protected readonly locale = signal<Language>(this.previousLanguage);
  protected readonly catalog = signal<PreviewCatalog | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<ErrorMessage | null>(null);
  protected readonly type = signal('');
  protected readonly track = signal('');
  protected readonly search = signal('');
  protected readonly onlyProblems = signal(false);
  protected readonly broken = signal<ReadonlyMap<string, number>>(new Map());

  protected readonly phrases = computed(() => spokenPhrases(this.locale()));
  protected readonly missingPhrases = computed(() =>
    missingSegments(
      this.audio,
      this.phrases().map((phrase) => phrase.text),
    ),
  );
  protected readonly view = computed(() =>
    filterCatalog(
      this.catalog()?.tracks ?? [],
      {
        type: this.type(),
        track: this.track(),
        search: this.search(),
        onlyProblems: this.onlyProblems(),
      },
      (item) => this.itemProblem(item),
      (level) => this.demoMissing(level).length > 0,
    ),
  );
  protected readonly summary = computed(() => {
    const levels = (this.catalog()?.tracks ?? []).flatMap((track) =>
      track.worlds.flatMap((world) => world.levels),
    );
    const items = levels.flatMap((level) => level.items);
    return {
      levels: levels.length,
      items: items.length,
      missingAudio:
        items.reduce((sum, item) => sum + this.itemMissing(item).length, 0) +
        levels.reduce((sum, level) => sum + this.demoMissing(level).length, 0) +
        this.missingPhrases().length,
      brokenPictures: [...this.broken().values()].reduce((sum, count) => sum + count, 0),
      failures: levels.reduce((sum, level) => sum + level.failures.length, 0),
    };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.audio.stop();
      this.language.useLanguage(this.previousLanguage);
    });
  }

  ngOnInit(): void {
    this.audio.prepare();
    void this.load();
  }

  protected async setLocale(locale: Language): Promise<void> {
    if (locale === this.locale()) {
      return;
    }
    this.locale.set(locale);
    this.language.useLanguage(locale);
    this.track.set('');
    await this.load();
  }

  protected markBroken(item: PreviewItem, pictures: readonly string[]): void {
    this.broken.update((broken) => new Map(broken).set(itemKey(item), pictures.length));
  }

  protected jumpTo(id: string): void {
    this.document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }

  protected readonly itemKey = itemKey;

  private itemMissing(item: PreviewItem): string[] {
    return missingSegments(this.audio, item.prompt.speak);
  }

  private demoMissing(level: PreviewLevel): string[] {
    return missingSegments(
      this.audio,
      level.demo.steps.map((step) => step.say),
    );
  }

  private itemProblem(item: PreviewItem): boolean {
    return this.itemMissing(item).length > 0 || (this.broken().get(itemKey(item)) ?? 0) > 0;
  }

  private async load(): Promise<void> {
    const generation = ++this.loadGeneration;
    this.loading.set(true);
    this.error.set(null);
    this.catalog.set(null);
    this.broken.set(new Map());
    try {
      const catalog = await this.api.catalog(this.locale());
      if (generation === this.loadGeneration) {
        this.catalog.set(catalog);
      }
    } catch (error) {
      if (generation === this.loadGeneration) {
        this.error.set(errorMessage(error));
      }
    } finally {
      if (generation === this.loadGeneration) {
        this.loading.set(false);
      }
    }
  }
}
