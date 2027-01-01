import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { heroes, heroIds } from '../src/game/heroes';
import { Actor, loadHeroes } from '../src/render/actors';
import { heroArt } from '../src/render/heroArt';
import { showLobbyModel } from '../src/render/lobbyModel';
import { fitLobbyModel, type FitRequest, type Skin } from '../src/render/skin';

beforeAll(async () => {
  // Parse the shipped rigs and clips in Node, leaving texture decoding to Chrome.
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('createImageBitmap', async () => ({}));
  // Run the same fitting code in-process. Chrome exercises the real worker.
  vi.stubGlobal(
    'Worker',
    class {
      onmessage!: (event: { data: Skin[] }) => void;
      postMessage(request: FitRequest) {
        this.onmessage({ data: fitLobbyModel(request) });
      }
      terminate() {}
    },
  );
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
  }
});
afterAll(() => vi.unstubAllGlobals());

it.each(heroIds)('fits the detailed %s body only to the lobby rig', async (id) => {
  const preview = new Actor(id);
  const controller = new AbortController();
  const bodyName = heroes[id].name + '_LowPoly';
  const body = preview.root.getObjectByName(bodyName) as T.SkinnedMesh;
  const data = await readFile(new URL(heroArt[id].lobbyModel));
  const request = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(data));
  try {
    await showLobbyModel(id, preview, controller.signal);
    expect(request).toHaveBeenCalledWith(heroArt[id].lobbyModel, { signal: controller.signal });
  } finally {
    request.mockRestore();
  }
  expect(body.visible).toBe(false);
  const detail: T.SkinnedMesh[] = [];
  preview.root.traverseVisible((part) => {
    if (part instanceof T.SkinnedMesh && part.skeleton === body.skeleton) detail.push(part);
  });
  const vertices = detail.reduce((n, part) => n + part.geometry.attributes.position.count, 0);
  expect(vertices).toBeGreaterThan(body.geometry.attributes.position.count * 5);
  expect(preview.current!.isRunning()).toBe(true);
  // The detailed export starts with outstretched arms. It should now follow
  // the animated silhouette to within a few centimeters in the idle pose.
  preview.mixer.update(0.6);
  preview.root.updateMatrixWorld();
  const pose = new T.Box3().setFromObject(body, true);
  const fitted = new T.Box3();
  for (const part of detail) fitted.expandByObject(part, true);
  expect(fitted.min.distanceTo(pose.min)).toBeLessThan(0.05);
  expect(fitted.max.distanceTo(pose.max)).toBeLessThan(0.05);
  if (id === 'yan') {
    const skirt = detail.find((p) => p.name === 'Yan_Skirt')!;
    // Yan's front folds blend with the thighs. A thigh can outweigh one
    // skirt bone, but the skirt bones together must still drive the fold.
    function maxThighWeight(mesh: T.SkinnedMesh) {
      const { skinIndex, skinWeight } = mesh.geometry.attributes;
      let max = 0;
      for (let i = 0; i < skinIndex.count; i++) {
        let cloth = 0;
        let thigh = 0;
        for (let j = 0; j < 4; j++) {
          const bone = mesh.skeleton.bones[skinIndex.getComponent(i, j)];
          const weight = skinWeight.getComponent(i, j);
          if (bone.name.startsWith('Skirt')) cloth += weight;
          if (bone.name.startsWith('UpperLeg')) thigh += weight;
        }
        // The source body also contains the legs underneath the skirt.
        if (mesh === body && cloth === 0) continue;
        if (thigh > 0) expect(cloth).toBeGreaterThan(thigh);
        max = Math.max(max, thigh);
      }
      return max;
    }
    expect(maxThighWeight(skirt)).toBeCloseTo(maxThighWeight(body), 4);
  }

  const battle = new Actor(id, true);
  const inGame = battle.root.getObjectByName(bodyName) as T.SkinnedMesh;
  expect(inGame.visible).toBe(true);
  expect(inGame.geometry).toBe(body.geometry);
  expect(battle.root.getObjectByName(detail[0].name)).toBeUndefined();
  const disposed = vi.fn();
  detail[0].geometry.addEventListener('dispose', disposed);
  controller.abort();
  expect(disposed).toHaveBeenCalledOnce();
  expect(body.visible).toBe(true);
  expect(preview.root.getObjectByName(detail[0].name)).toBeUndefined();
  preview.dispose();
  battle.dispose();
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
