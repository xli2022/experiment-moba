import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { heroes, type HeroId } from '../game/heroes';
import { type Actor, limitHeroTextures, prepareHeroMesh } from './actors';
import { heroArt } from './heroArt';
import type { FitRequest, Skin } from './skin';

function surface(mesh: T.Mesh) {
  const { attributes, index } = mesh.geometry;
  return { position: attributes.position.array, index: index!.array };
}

// Only send geometry to the worker. The lobby keeps animating and the shared
// battle buffers stay attached while the new body is fitted.
async function fit(body: T.SkinnedMesh, parts: T.Mesh[], signal: AbortSignal) {
  const worker = new Worker(new URL('./skin.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<Skin[]>((resolve, reject) => {
      const { skinIndex, skinWeight } = body.geometry.attributes;
      worker.onmessage = (e) => resolve(e.data);
      worker.onerror = (e) => reject(e.error ?? new Error(e.message));
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      worker.postMessage({
        body: { ...surface(body), joints: skinIndex.array, weights: skinWeight.array },
        parts: parts.map(surface),
      } satisfies FitRequest);
    });
  } finally {
    worker.terminate();
  }
}

// Only the detailed body owns these resources. The skeleton and equipment
// belong to the gallery actor and share assets with the match renderer.
function dispose(scene: T.Group) {
  const materials = new Set<T.Material>();
  scene.traverse((part) => {
    if (!(part instanceof T.Mesh)) return;
    part.geometry.dispose();
    materials.add(part.material);
  });
  for (const material of materials) {
    for (const texture of new Set(Object.values(material))) {
      if (!(texture instanceof T.Texture)) continue;
      texture.dispose();
      texture.image?.close?.();
    }
    material.dispose();
  }
}

export async function showLobbyModel(
  id: HeroId,
  actor: Actor,
  signal: AbortSignal,
  compact = false,
) {
  const body = actor.root.getObjectByName(heroes[id].name + '_LowPoly');
  if (!(body instanceof T.SkinnedMesh)) throw new Error('Missing animated body for ' + id);
  const response = await fetch(heroArt[id].lobbyModel, { signal });
  if (!response.ok) throw new Error('Could not load lobby model for ' + id);
  const data = await response.arrayBuffer();
  const loader = new GLTFLoader();
  if (compact) limitHeroTextures(loader);
  else
    loader.register(({ textureLoader }) => {
      // Two separate atlases cover the head and body. Keep the seven square
      // maps within the memory budget of a single full-screen preview.
      if (textureLoader instanceof T.ImageBitmapLoader)
        textureLoader.setOptions({ resizeWidth: 2048, premultiplyAlpha: 'none' });
      return { name: 'LobbyTextures' };
    });
  const { scene } = await loader.parseAsync(data, '');
  if (signal.aborted) return dispose(scene);

  const detail = new T.Group();
  try {
    const parts: T.Mesh[] = [];
    scene.traverse((part) => {
      if (part instanceof T.Mesh) parts.push(part);
    });
    const skins = await fit(body, parts, signal);
    signal.throwIfAborted();
    parts.forEach((part, i) => {
      part.geometry.setAttribute('skinIndex', new T.BufferAttribute(skins[i].joints, 4));
      part.geometry.setAttribute('skinWeight', new T.BufferAttribute(skins[i].weights, 4));
      const mesh = new T.SkinnedMesh(part.geometry, part.material);
      mesh.name = part.name;
      mesh.bind(body.skeleton, body.bindMatrix);
      prepareHeroMesh(mesh);
      detail.add(mesh);
    });
  } catch (error) {
    dispose(scene);
    throw error;
  }
  body.parent!.add(detail);
  body.visible = false;
  signal.addEventListener(
    'abort',
    () => {
      body.visible = true;
      detail.removeFromParent();
      dispose(scene);
    },
    { once: true },
  );
}
