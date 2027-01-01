import { readFile } from 'node:fs/promises';
import { beforeAll, expect, it, vi } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { heroes, heroIds } from '../src/game/heroes';
import { Actor, loadHeroes } from '../src/render/actors';

beforeAll(async () => {
  // Parse the shipped rigs and clips in Node, leaving texture decoding to Chrome.
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('createImageBitmap', async () => ({}));
  const loader = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async function (
    this: GLTFLoader,
    url,
  ) {
    const data = await readFile(new URL(url));
    return this.parseAsync(data.buffer, '');
  });
  try {
    await loadHeroes(() => {});
  } finally {
    loader.mockRestore();
    vi.unstubAllGlobals();
  }
});

it.each(heroIds)('animates %s at base speed, under slows and with upgraded boots', (id) => {
  const actor = new Actor(id, true);
  const clip = () => actor.current!.getClip().name;
  const { ms, contact } = heroes[id];
  expect(clip()).toBe('idle');
  actor.move(ms);
  actor.mixer.update(0.2);
  expect(clip()).toBe('walk');
  const step = actor.current!.time;
  const rate = actor.current!.timeScale;
  actor.move(ms * 0.6);
  expect(clip()).toBe('walk');
  expect(actor.current!.time).toBe(step);
  expect(actor.current!.timeScale).toBeLessThan(rate);

  actor.move(ms + 45);
  actor.mixer.update(1);
  expect(clip()).toBe('run');
  expect(actor.current!.isRunning()).toBe(true);
  actor.strike(contact, true);
  actor.mixer.update(0.2);
  expect(clip()).toBe('attack');
  expect(actor.current!.time).toBeCloseTo(contact * actor.current!.getClip().duration);
  actor.play('die', 1.25);
  actor.mixer.update(2.4);
  expect(clip()).toBe('die');
  expect(actor.current!.paused).toBe(true);
  actor.dispose();
});
