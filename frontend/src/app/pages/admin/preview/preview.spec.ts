import { Clipboard } from '@angular/cdk/clipboard';
import { signal } from '@angular/core';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { AudioService } from '../../../core/audio/audio.service';
import { SoundEffects } from '../../../core/audio/sound-effects';
import { LanguageService } from '../../../core/i18n/language.service';
import type { PublicDemo } from '../../../learn/learn.models';
import {
  byTestId,
  provideAppTesting,
  renderComponent,
  settle,
  type,
} from '../../../../testing/app-testing';
import { DEMO, PAYLOADS } from '../../../../testing/learn-testing';
import { AdminPreviewPage, filterCatalog } from './admin-preview';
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

const SILENT = 'stumm';

function item(levelId: string, generator = 0, speak = ['Wie viele', 'Äpfel?']): PreviewItem {
  return {
    index: generator,
    type: 'count-objects',
    prompt: { text: speak.join(' '), speak },
    payload: PAYLOADS['count-objects'],
    source: { levelId, generator, seed: 7 },
    solution: { value: 3 },
  } as PreviewItem;
}

function level(id: string, items: PreviewItem[], demo: PublicDemo = DEMO): PreviewLevel {
  return { id, title: `Stufe ${id}`, demo, items, failures: [] };
}

const TRACKS: PreviewTrack[] = [
  {
    id: 'math',
    title: 'Mathe',
    worlds: [
      {
        id: 'w1',
        title: 'Zahlenwiese',
        grade: 'KG1',
        levels: [
          level('count-1', [item('count-1'), item('count-1', 1, [SILENT])]),
          {
            ...level('count-2', [{ ...item('count-2'), type: 'add-sub' } as PreviewItem]),
            failures: [{ generator: 1, message: 'boom' }],
          },
        ],
      },
    ],
  },
  {
    id: 'reading-de',
    title: 'Lesen',
    worlds: [
      { id: 'w2', title: 'Buchstaben', grade: 'KG2', levels: [level('abc', [item('abc')])] },
    ],
  },
];

const CATALOG: PreviewCatalog = { locale: 'de-CH', tracks: TRACKS };

describe('admin preview', () => {
  let api: Record<keyof PreviewApi, ReturnType<typeof vi.fn>>;
  let audio: {
    canSpeak: (text: string) => boolean;
    speak: ReturnType<typeof vi.fn>;
    play: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    prepare: ReturnType<typeof vi.fn>;
    available: ReturnType<typeof signal<boolean>>;
  };
  let effects: { play: ReturnType<typeof vi.fn> };

  function configure(deferBlockBehavior = DeferBlockBehavior.Playthrough) {
    api = {
      catalog: vi.fn().mockResolvedValue(CATALOG),
      item: vi
        .fn()
        .mockResolvedValue({ ...item('count-1'), prompt: { text: 'Neu', speak: ['Neu'] } }),
      check: vi.fn().mockResolvedValue({ correct: true }),
    };
    audio = {
      canSpeak: (text) => !text.includes(SILENT),
      speak: vi.fn(),
      play: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn(),
      prepare: vi.fn(),
      available: signal(true),
    };
    effects = { play: vi.fn() };
    TestBed.configureTestingModule({
      deferBlockBehavior,
      providers: [
        ...provideAppTesting(),
        { provide: PreviewApi, useValue: api },
        { provide: AudioService, useValue: audio },
        { provide: SoundEffects, useValue: effects },
        { provide: Clipboard, useValue: { copy: vi.fn().mockReturnValue(true) } },
      ],
    });
  }

  describe('missingSegments', () => {
    it('lists the non-empty segments without a clip', () => {
      configure();
      const service = TestBed.inject(AudioService);
      expect(missingSegments(service, ['Hallo', ' ', `${SILENT} eins`])).toEqual([
        `${SILENT} eins`,
      ]);
    });
  });

  describe('PreviewAudio', () => {
    beforeEach(() => configure());

    it('plays the segments and flags each one without a clip', async () => {
      const { element } = await renderComponent(PreviewAudio, { segments: ['Hallo', SILENT] });
      const badges = element.querySelectorAll('[data-testid="preview-missing-audio"]');
      expect(badges).toHaveLength(1);
      expect(badges[0].textContent).toContain(SILENT);
      byTestId(element, 'preview-play').click();
      expect(audio.speak).toHaveBeenCalledWith(['Hallo', SILENT]);
    });

    it('cannot play a line without any clip', async () => {
      const { element } = await renderComponent(PreviewAudio, { segments: [SILENT] });
      expect(byTestId<HTMLButtonElement>(element, 'preview-play').disabled).toBe(true);
    });
  });

  describe('PreviewCard', () => {
    beforeEach(() => configure());

    async function open() {
      return renderComponent(PreviewCard, { item: item('count-1'), locale: 'de-CH' });
    }

    it('shows the exercise and checks an answer without storing anything', async () => {
      const { element, fixture } = await open();
      expect(element.getAttribute('data-type')).toBe('count-objects');
      expect(element.textContent).toContain('count-1 #0 seed 7');
      byTestId(element, 'choice-c3').click();
      await settle(fixture);
      expect(api.check).toHaveBeenCalledWith('de-CH', item('count-1').source, { value: 3 });
      expect(byTestId(element, 'preview-result').textContent).toContain('Richtig');
      expect(effects.play).toHaveBeenCalledWith('correct');
    });

    it('shows a wrong answer with its hint', async () => {
      api.check.mockResolvedValue({ correct: false, hint: 'count-again' });
      const { element, fixture } = await open();
      byTestId(element, 'choice-c2').click();
      await settle(fixture);
      expect(byTestId(element, 'preview-result').textContent).toContain('Nicht richtig');
      expect(effects.play).toHaveBeenCalledWith('wrong');
    });

    it('reveals the solution, resets and rolls a new variant', async () => {
      const { element, fixture } = await open();
      byTestId(element, 'preview-solution').click();
      await settle(fixture);
      expect(byTestId(element, 'preview-solution').textContent).toContain('Lösung verbergen');
      byTestId(element, 'preview-reset').click();
      await settle(fixture);
      expect(byTestId(element, 'preview-solution').textContent).toContain('Lösung zeigen');

      byTestId(element, 'preview-reroll').click();
      await settle(fixture);
      const [, source] = api.item.mock.calls[0] as [string, { seed: number }];
      expect(source).toMatchObject({ levelId: 'count-1', generator: 0 });
      expect(element.textContent).toContain('Neu');
    });

    it('flags a picture that does not load', async () => {
      const { element, fixture } = await open();
      const broken: (readonly string[])[] = [];
      fixture.componentInstance.brokenChange.subscribe((list) => broken.push(list));
      const img = element.querySelector('img')!;
      img.dispatchEvent(new Event('error'));
      img.dispatchEvent(new Event('error'));
      await settle(fixture);
      expect(element.querySelectorAll('[data-testid="preview-broken-picture"]')).toHaveLength(1);
      expect(broken).toEqual([[img.getAttribute('src')]]);
    });

    it('drops a check that answers after a new variant and forgets its broken pictures', async () => {
      let answer: (value: { correct: boolean }) => void = () => undefined;
      api.check.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const { element, fixture } = await open();
      const broken: (readonly string[])[] = [];
      fixture.componentInstance.brokenChange.subscribe((list) => broken.push(list));
      element.querySelector('img')!.dispatchEvent(new Event('error'));
      byTestId(element, 'choice-c3').click();
      byTestId(element, 'preview-reroll').click();
      await settle(fixture);
      answer({ correct: true });
      await settle(fixture);
      expect(element.querySelector('[data-testid="preview-result"]')).toBeNull();
      expect(element.querySelector('[data-testid="preview-broken-picture"]')).toBeNull();
      expect(broken.at(-1)).toEqual([]);
    });

    it('copies the item source', async () => {
      const { element, fixture } = await open();
      byTestId(element, 'preview-copy').click();
      await settle(fixture);
      expect(TestBed.inject(Clipboard).copy).toHaveBeenCalledWith('count-1 #0 seed 7');
      expect(byTestId(element, 'preview-copy').textContent).toContain('Kopiert');
    });
  });

  describe('PreviewDemo', () => {
    beforeEach(() => configure());

    afterEach(() => vi.useRealTimers());

    it('plays the demo through the clips and stops it', async () => {
      const { element, fixture } = await renderComponent(PreviewDemo, { demo: DEMO });
      vi.useFakeTimers();
      byTestId(element, 'preview-demo-play').click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(audio.play).toHaveBeenCalledWith('Schau, hier sind Äpfel.');
      expect(byTestId(element, 'preview-demo-say').textContent).toContain(
        'Schau, hier sind Äpfel.',
      );
      byTestId(element, 'preview-demo-stop').click();
      fixture.detectChanges();
      expect(audio.stop).toHaveBeenCalled();
      expect(byTestId(element, 'preview-demo-say').textContent).toContain(DEMO.prompt.text);
    });

    it('stops a running demo when another one starts or a line is played', async () => {
      const first = await renderComponent(PreviewDemo, { demo: DEMO });
      const second = await renderComponent(PreviewDemo, { demo: DEMO });
      const line = await renderComponent(PreviewAudio, { segments: ['Hallo'] });
      vi.useFakeTimers();
      const say = (result: typeof first) => {
        result.fixture.detectChanges();
        return byTestId(result.element, 'preview-demo-say').textContent;
      };

      byTestId(first.element, 'preview-demo-play').click();
      await vi.advanceTimersByTimeAsync(0);
      expect(say(first)).toContain('Schau, hier sind Äpfel.');
      byTestId(second.element, 'preview-demo-play').click();
      await vi.advanceTimersByTimeAsync(0);
      expect(say(first)).toContain(DEMO.prompt.text);
      expect(say(second)).toContain('Schau, hier sind Äpfel.');

      byTestId(line.element, 'preview-play').click();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(say(second)).toContain(DEMO.prompt.text);
      expect(audio.play).toHaveBeenCalledTimes(2);
    });
  });

  describe('filterCatalog', () => {
    const none = { type: '', track: '', search: '', onlyProblems: false };
    const ids = (tracks: ReturnType<typeof filterCatalog>) =>
      tracks.flatMap((t) =>
        t.worlds.flatMap((w) => w.levels.map((l) => [l.level.id, l.items.length])),
      );

    it('filters by type, track, search and problems', () => {
      const silent = (entry: PreviewItem) => entry.prompt.speak.includes(SILENT);
      const never = () => false;
      expect(ids(filterCatalog(TRACKS, none, silent, never))).toEqual([
        ['count-1', 2],
        ['count-2', 1],
        ['abc', 1],
      ]);
      expect(ids(filterCatalog(TRACKS, { ...none, type: 'add-sub' }, silent, never))).toEqual([
        ['count-2', 1],
      ]);
      expect(ids(filterCatalog(TRACKS, { ...none, track: 'reading-de' }, silent, never))).toEqual([
        ['abc', 1],
      ]);
      expect(ids(filterCatalog(TRACKS, { ...none, search: 'Stufe ABC' }, silent, never))).toEqual([
        ['abc', 1],
      ]);
      expect(ids(filterCatalog(TRACKS, { ...none, onlyProblems: true }, silent, never))).toEqual([
        ['count-1', 1],
        ['count-2', 0],
      ]);
    });
  });

  describe('AdminPreviewPage', () => {
    beforeEach(() => configure(DeferBlockBehavior.Manual));

    it('loads the catalog, sums up the problems and switches the content language', async () => {
      const language = TestBed.inject(LanguageService);
      language.useLanguage('de-CH');
      const { element, fixture } = await renderComponent(AdminPreviewPage);
      await settle(fixture);
      expect(audio.prepare).toHaveBeenCalled();
      expect(api.catalog).toHaveBeenCalledWith('de-CH');
      expect(byTestId(element, 'preview-summary').textContent).toContain(
        '3 Stufen, 4 Aufgaben · 1 ohne Audio · 0 Bilder fehlerhaft (auf bisher gezeigten Karten) · 1 Generatoren fehlgeschlagen',
      );
      expect(byTestId(element, 'preview-failure').textContent).toContain('boom');
      expect(element.querySelectorAll('[data-level]')).toHaveLength(3);

      type(byTestId<HTMLInputElement>(element, 'preview-search'), 'abc');
      await settle(fixture);
      expect(element.querySelectorAll('[data-level]')).toHaveLength(1);

      byTestId(element, 'preview-locale-en-US').click();
      await settle(fixture);
      expect(language.language()).toBe('en-US');
      expect(api.catalog).toHaveBeenLastCalledWith('en-US');

      fixture.destroy();
      expect(language.language()).toBe('de-CH');
    });

    it('warns when no audio is loaded and shows an error when the catalog fails', async () => {
      audio.available.set(false);
      api.catalog.mockRejectedValue(new Error('offline'));
      const { element, fixture } = await renderComponent(AdminPreviewPage);
      await settle(fixture);
      expect(byTestId(element, 'preview-no-audio')).toBeTruthy();
      expect(element.querySelector('[data-testid="preview-summary"]')).toBeNull();
    });
  });
});
