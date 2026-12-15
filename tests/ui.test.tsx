import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
// tests/ is outside tsconfig.json, so tsx uses the classic JSX transform for this file.
import React from 'react';
void React;

// A DOM must exist before React Testing Library is imported.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
for (const key of ['HTMLElement', 'HTMLInputElement', 'Node', 'Event', 'MouseEvent', 'File', 'Blob', 'getComputedStyle']) {
  g[key] = (dom.window as unknown as Record<string, unknown>)[key];
}
g.IS_REACT_ACT_ENVIRONMENT = true;
(dom.window as unknown as { matchMedia: unknown }).matchMedia = () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
});

const { act, cleanup, fireEvent, render, screen, waitFor } = await import('@testing-library/react');
const { MemoryRouter } = await import('react-router-dom');
const { App } = await import('../src/app/App');
const { createRepositories } = await import('../src/data');
const { MemoryStore, createEmptyProgress, exportProgress, importProgress } = await import('../src/persistence');

import type { Dataset } from '../src/core/types';

const dataset: Dataset = JSON.parse(
  readFileSync(new URL('../src/data/sample/dataset.sample.json', import.meta.url), 'utf8'),
);

async function open(path: string, store = new MemoryStore()) {
  const repositories = await createRepositories({ load: async () => dataset }, store);
  const services = {
    repositories,
    exportProgress: () => exportProgress(repositories.progress),
    importProgress: async (json: string) => {
      await importProgress(repositories.progress, json);
    },
  };
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App services={services} />
    </MemoryRouter>,
  );
  return { ...view, store, repositories };
}

after(() => dom.window.close());

test('dashboard shows empty progress and the sample-data notice', async () => {
  await open('/dashboard');
  await screen.findByRole('heading', { name: 'Your German verbs' });
  assert.ok(screen.getByText('Sample data.'));
  assert.ok(screen.getByText('0 days'));
  assert.ok(screen.getByText('Basic everyday verbs'));
  assert.ok(screen.getByText('No games yet. Your results will appear here.'));
  cleanup();
});

test('the start page is the landing page, outside the app shell, and links to the dashboard', async () => {
  await open('/');
  await screen.findByRole('heading', { name: 'German verbs change shape. Learn how they do it.' });
  const critter = screen.getByRole('img', { name: /changes from gehen to geht, ging and gegangen/ });
  const forms = [...critter.querySelectorAll('.vc-form text[font-size="32"]')].map((el) => el.textContent);
  assert.deepEqual(forms, ['gehen', 'geht', 'ging', 'gegangen']);
  assert.equal(screen.queryByRole('navigation', { name: 'Main' }), null);
  const starts = screen.getAllByRole('link', { name: 'Start learning' });
  assert.ok(starts.every((link) => link.getAttribute('href') === '/dashboard'));

  // Header menu: every section link points at a section that exists.
  const sections = screen.getByRole('navigation', { name: 'Page sections' });
  for (const link of sections.querySelectorAll('a')) {
    assert.ok(document.querySelector(link.getAttribute('href') ?? ''), `missing section ${link.getAttribute('href')}`);
  }
  // The mobile menu opens and closes from a text button.
  const menu = screen.getByRole('button', { name: 'Menu' });
  fireEvent.click(menu);
  assert.equal(menu.getAttribute('aria-expanded'), 'true');
  fireEvent.click(screen.getAllByRole('link', { name: 'FAQ' })[1]!);
  assert.equal(screen.getByRole('button', { name: 'Menu' }).getAttribute('aria-expanded'), 'false');

  // FAQ answers are collapsible, and the footer links into the app.
  assert.ok(screen.getByRole('heading', { name: 'Questions and answers' }));
  assert.ok(screen.getByText('Do I need an account?').closest('details'));
  const footer = screen.getByRole('navigation', { name: 'App' });
  assert.ok([...footer.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/path'));
  cleanup();
});

test('landing page shows without waiting for the dataset; other pages wait for it', async () => {
  const repositories = await createRepositories({ load: async () => dataset }, new MemoryStore());
  let release: () => void = () => {};
  const ready = new Promise<void>((resolve) => (release = resolve));
  let loads = 0;
  const services = async () => {
    loads += 1;
    await ready;
    return { repositories, exportProgress: async () => '', importProgress: async () => {} };
  };
  const pending = services();
  const source = () => pending;

  render(
    <MemoryRouter initialEntries={['/']}>
      <App services={source} />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: 'German verbs change shape. Learn how they do it.' });
  assert.ok(screen.getByRole('heading', { name: 'Three ways a verb changes shape' }));
  cleanup();

  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App services={source} />
      </MemoryRouter>,
    );
  });
  assert.ok(screen.getByText('Loading VerbQuest…'));
  await act(async () => {
    release();
    await pending;
  });
  await screen.findByRole('heading', { name: 'Your German verbs' });
  assert.equal(loads, 1);
  cleanup();
});

test('learning path groups topics by level and locks later ones', async () => {
  await open('/path');
  await screen.findByRole('heading', { name: 'Level A1' });
  assert.ok(screen.getByRole('heading', { name: 'Level A2' }));
  assert.equal(screen.getAllByText('Available').length, 1);
  assert.ok(screen.getAllByText('Locked').length >= 6);
  cleanup();
});

test('verb explorer lists all verbs and filters by text', async () => {
  await open('/verbs');
  await screen.findByText(`${dataset.verbs.length} verbs`);
  fireEvent.change(screen.getByLabelText('Search verbs or meanings'), { target: { value: 'machen' } });
  await screen.findByText('1 verb');
  fireEvent.change(screen.getByLabelText('Search verbs or meanings'), { target: { value: 'zzzz' } });
  await screen.findByText('No verbs match these filters.');
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  await screen.findByText(`${dataset.verbs.length} verbs`);
  cleanup();
});

test('verb detail shows a separable verb with its particle and stem note', async () => {
  await open('/verbs/verb_aufstehen');
  await screen.findByRole('heading', { name: 'aufstehen' });
  assert.ok(screen.getByText(/differ from the verb stem "steh"/));
  assert.ok(screen.getByText('aufgestanden'));
  assert.equal(screen.getAllByText('auf').length >= 6, true);
  cleanup();
});

test('verb detail shows reflexive pronouns', async () => {
  await open('/verbs/verb_waschen');
  await screen.findByRole('heading', { name: 'sich waschen' });
  assert.ok(screen.getAllByText(/mich/).length > 0);
  cleanup();
});

test('urdu is shown right-to-left, with English fallback and a note when missing', async () => {
  const store = new MemoryStore();
  const first = await createRepositories({ load: async () => dataset }, store);
  await first.progress.updateProgress((p) => ({ ...p, preferences: { ...p.preferences, translationLanguage: 'ur' } }));

  await open('/verbs/verb_machen', store);
  const urdu = await screen.findByText('کرنا, بنانا');
  assert.equal(urdu.getAttribute('dir'), 'rtl');
  cleanup();

  await open('/verbs/verb_brauchen', store);
  await screen.findByRole('heading', { name: 'brauchen' });
  assert.ok(screen.getByText(/No Urdu.* translation yet, so English is shown\./));
  cleanup();
});

test('unknown verb and unknown route show helpful messages', async () => {
  await open('/verbs/nope');
  await screen.findByRole('heading', { name: 'Verb not found' });
  cleanup();
  await open('/nowhere');
  await screen.findByRole('heading', { name: 'Page not found' });
  cleanup();
});

test('settings persists preference changes', async () => {
  const store = new MemoryStore();
  await open('/settings', store);
  await screen.findByRole('heading', { name: 'Settings' });
  fireEvent.click(screen.getByLabelText('Dark'));
  await waitFor(async () => {
    const saved = await store.get<{ preferences: { theme: string } }>('progress');
    assert.equal(saved?.preferences.theme, 'dark');
  });
  assert.equal(document.documentElement.classList.contains('dark'), true);
  fireEvent.change(screen.getByLabelText('Daily goal'), { target: { value: '100' } });
  await waitFor(async () => {
    const saved = await store.get<{ dailyGoal: { targetXp: number } }>('progress');
    assert.equal(saved?.dailyGoal.targetXp, 100);
  });
  cleanup();
});

test('topic page shows notes and, when locked, the prerequisite', async () => {
  await open('/path/a2-separable-verbs');
  await screen.findByRole('heading', { name: 'Learning notes' });
  assert.ok(screen.getByRole('heading', { name: 'Learning notes' }));
  assert.ok(screen.getByRole('heading', { name: 'What you will learn' }));
  const note = screen.getByRole('note');
  assert.match(note.textContent ?? '', /Locked\. Pass .* with 80% accuracy/);
  cleanup();
});

test('playing a topic round saves progress and unlocks the next topic', async () => {
  const { store } = await open('/play/fill-in-the-blank?topic=a1-basic-everyday');
  const topic = dataset.topics.find((t) => t.id === 'a1-basic-everyday')!;
  for (let i = 0; i < topic.verbIds.length; i++) {
    const input = await screen.findByLabelText('Your answer');
    const prompt = input.closest('.card')!.querySelector('p')!.textContent!;
    const ex = dataset.verbs.flatMap((v) => v.examples).find((e) => prompt === e.de.replace(e.focusForms[0]!, '_____'))!;
    fireEvent.change(input, { target: { value: ex.focusForms[0] } });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByText('Correct.');
    fireEvent.click(screen.getByRole('button', { name: i === topic.verbIds.length - 1 ? 'See results' : 'Next question' }));
  }
  await screen.findByRole('heading', { name: 'Round complete' });
  await screen.findByText('Unlocked: Regular verbs');
  const saved = await store.get<{ completedTopicIds: string[]; unlockedTopicIds: string[]; gameHistory: unknown[]; xp: number }>('progress');
  assert.deepEqual(saved?.completedTopicIds, ['a1-basic-everyday']);
  assert.ok(saved?.unlockedTopicIds.includes('a1-regular-verbs'));
  assert.equal(saved?.gameHistory.length, 1);
  assert.equal(saved?.xp, 8 * 3 + 5);
  cleanup();
});

test('a locked topic cannot be played', async () => {
  await open('/play/meaning-match?topic=a1-regular-verbs');
  await screen.findByText(/still locked/);
  assert.equal(screen.queryByRole('button', { name: 'Check' }), null);
  cleanup();
});

test('meaning match shows four choices and marks the answer', async () => {
  await open('/play/meaning-match');
  const list = await screen.findByRole('list', { name: 'Answers' });
  assert.equal(list.querySelectorAll('button').length, 4);
  fireEvent.click(list.querySelector('button')!);
  await screen.findByRole('button', { name: /Next question|See results/ });
  cleanup();
});

test('dashboard shows level, achievements and due reviews after a round', async () => {
  const { store } = await open('/play/fill-in-the-blank?topic=a1-basic-everyday');
  const topic = dataset.topics.find((t) => t.id === 'a1-basic-everyday')!;
  for (let i = 0; i < topic.verbIds.length; i++) {
    const input = await screen.findByLabelText('Your answer');
    const prompt = input.closest('.card')!.querySelector('p')!.textContent!;
    const ex = dataset.verbs.flatMap((v) => v.examples).find((e) => prompt === e.de.replace(e.focusForms[0]!, '_____'))!;
    // answer the first one wrongly so one verb is due again right away
    fireEvent.change(input, { target: { value: i === 0 ? 'zzz' : ex.focusForms[0] } });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByRole('status');
    fireEvent.click(screen.getByRole('button', { name: i === topic.verbIds.length - 1 ? 'See results' : 'Next question' }));
  }
  await screen.findByText(/Achievement unlocked: First round/);
  cleanup();
  await open('/dashboard', store);
  await screen.findByRole('heading', { name: 'Your German verbs' });
  await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === '1 verb is due for review.');
  assert.ok(screen.getByRole('progressbar', { name: 'Progress to level 2' }));
  assert.ok(screen.getByRole('heading', { name: /Achievements \(2 of/ }));
  cleanup();
});

test('revision: nothing due shows a message; due verbs make a round', async () => {
  await open('/play/revision');
  await screen.findByText(/Nothing is due for review/);
  cleanup();

  const store = new MemoryStore();
  const ids = ['verb_machen', 'verb_gehen', 'verb_lesen', 'verb_sein', 'verb_haben', 'verb_kaufen'];
  const seeded = createEmptyProgress(['a1-basic-everyday']);
  for (const verbId of ids) {
    seeded.verbStats[verbId] = { verbId, attempts: 2, correct: 1, incorrect: 1, lastReviewedAt: null, nextReviewAt: '2020-01-01T00:00:00.000Z', box: 1, mastery: 'learning' };
  }
  await store.set('progress', seeded);
  await open('/play/revision', store);
  await screen.findByText('Question 1 of 6');
  cleanup();
});
