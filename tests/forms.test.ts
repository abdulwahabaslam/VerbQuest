import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseInfinitive, diffFromStem, markWords, splitSeparable, verbStem } from '../src/core/util/forms';

test('baseInfinitive strips reflexive and separable prefix', () => {
  assert.equal(baseInfinitive('sich freuen', null), 'freuen');
  assert.equal(baseInfinitive('aufstehen', 'auf'), 'stehen');
  assert.equal(baseInfinitive('machen', null), 'machen');
});

test('verbStem handles -en and -n verbs', () => {
  assert.equal(verbStem('machen'), 'mach');
  assert.equal(verbStem('sein'), 'sei');
  assert.equal(verbStem('wandern'), 'wander');
});

test('diffFromStem flags endings and stem changes', () => {
  assert.deepEqual(diffFromStem('machst', 'mach'), [
    { text: 'mach', changed: false },
    { text: 'st', changed: true },
  ]);
  assert.deepEqual(diffFromStem('ging', 'geh'), [
    { text: 'g', changed: false },
    { text: 'ing', changed: true },
  ]);
  assert.deepEqual(diffFromStem('bin', 'sei'), [{ text: 'bin', changed: true }]);
});

test('splitSeparable separates the particle only when it matches', () => {
  assert.deepEqual(splitSeparable('stehe auf', 'auf'), { main: 'stehe', particle: 'auf' });
  assert.deepEqual(splitSeparable('mache', null), { main: 'mache', particle: null });
  assert.deepEqual(splitSeparable('stehe auf', 'an'), { main: 'stehe auf', particle: null });
});

test('markWords matches whole words only', () => {
  const parts = markWords('Wir kaufen am Samstag ein.', ['kaufen', 'ein']);
  assert.deepEqual(
    parts.filter((p) => p.match).map((p) => p.text),
    ['kaufen', 'ein'],
  );
  assert.equal(parts.map((p) => p.text).join(''), 'Wir kaufen am Samstag ein.');
  const einen = markWords('Wir sehen einen Film.', ['ein']);
  assert.equal(einen.some((p) => p.match), false);
  assert.deepEqual(markWords('Kommst du mit?', ['Kommst', 'mit']).filter((p) => p.match).length, 2);
});
