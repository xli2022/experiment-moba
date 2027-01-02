import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { heroIds, type HeroId } from '../game/heroes';
import type { Unit } from '../game/units';
import { heroArt } from './heroArt';

const assets = new Map<HeroId, Pick<GLTF, 'scene' | 'animations'>>();

export function prepareHeroMesh(mesh: T.Mesh) {
  mesh.frustumCulled = false;
  const m = mesh.material as T.MeshStandardMaterial;
  m.metalness = 0.48;
  m.normalScale.setScalar(0.72);
  m.emissiveIntensity = 0.85;
  if (m.map) m.map.anisotropy = 4;
}

const mobileTextureSize = 384;

// Older browsers may use HTML images or ignore ImageBitmap's resize options.
// Keep a reloadable source for WebGL context restoration.
function fitTexture(texture: T.Texture) {
  const image = texture.image as ImageBitmap | HTMLImageElement;
  const scale = mobileTextureSize / Math.max(image.width, image.height);
  if (scale >= 1) return;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  texture.image = canvas;
  if ('close' in image) image.close();
}

// The roster's 41 embedded maps take 404 MiB decoded, before GPU mipmaps.
// Download the GLBs in parallel but only decode one map at a time.
export function limitHeroTextures(loader: GLTFLoader) {
  let pending: Promise<unknown> = Promise.resolve();
  loader.register((parser) => {
    if (parser.textureLoader instanceof T.ImageBitmapLoader) {
      parser.textureLoader.setOptions({
        premultiplyAlpha: 'none',
        resizeWidth: mobileTextureSize,
        resizeQuality: 'high',
      });
    }
    return {
      name: 'PridefallMobileTextures',
      loadTexture(index) {
        const ready = pending.then(async () => {
          const texture = await parser.loadTexture(index);
          if (texture?.image) fitTexture(texture);
          return texture;
        });
        pending = ready;
        return ready;
      },
    };
  });
}

export async function loadHeroes(
  progress: (loaded: number, total: number) => void,
  compact = false,
) {
  const loader = new GLTFLoader();
  if (compact) limitHeroTextures(loader);
  await Promise.all(
    heroIds.map(async (id) => {
      const { scene, animations } = await loader.loadAsync(heroArt[id].model);
      scene.traverse((obj) => {
        if (obj instanceof T.Mesh) prepareHeroMesh(obj);
      });
      assets.set(id, { scene, animations });
      progress(assets.size, heroIds.length);
    }),
  );
}
type Action = 'idle' | 'move' | 'walk' | 'run' | 'attack' | 'die';
export class Actor {
  root = new T.Group();
  mixer: T.AnimationMixer;
  actions: Record<string, T.AnimationAction> = {};
  current?: T.AnimationAction;
  private materials = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>();
  private light = { value: new T.Vector4() };
  private readonly castLight: T.Color;
  constructor(id: HeroId, battle = false, castTint = 0xffffff) {
    this.castLight = new T.Color(castTint);
    const g = assets.get(id)!;
    const body = clone(g.scene);
    this.root.add(body);
    // Skeleton clones normally share materials with the gallery and both
    // teams. Give battle actors independent lighting, keeping textures shared.
    if (battle)
      body.traverse((part) => {
        if (!(part instanceof T.Mesh)) return;
        part.castShadow = part.receiveShadow = true;
        const source = part.material as T.MeshStandardMaterial;
        let material = this.materials.get(source);
        if (!material) {
          material = source.clone();
          material.onBeforeCompile = (shader) => {
            shader.uniforms.contactLight = this.light;
            shader.fragmentShader =
              'uniform vec4 contactLight;\n' +
              shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
              float edge=pow(1.0-saturate(normal.z),2.0);
              // Weight light toward the silhouette so stacked effects leave
              // the face, armour and cloth readable.
              outgoingLight = outgoingLight*contactLight.w + contactLight.rgb*(.13+.92*edge);
              #include <opaque_fragment>`,
              );
          };
          this.materials.set(source, material);
        }
        part.material = material;
      });
    this.light.value.w = 1;
    this.mixer = new T.AnimationMixer(body);
    for (const clip of g.animations) {
      this.actions[clip.name] = this.mixer.clipAction(clip);
    }
    this.play('idle');
    this.mixer.update(0);
  }
  play(name: Action, rate = 1, restart = false) {
    const a = this.actions[name] ?? this.actions.idle;
    if (!a) return;
    if (!restart && a === this.current) {
      if (a.timeScale !== rate) a.setEffectiveTimeScale(rate);
      return;
    }
    const once = name === 'die' || name === 'attack';
    a.clampWhenFinished = once;
    a.setLoop(once ? T.LoopOnce : T.LoopRepeat, once ? 1 : Infinity);
    if (this.current && a !== this.current) this.current.fadeOut(0.12);
    a.reset().setEffectiveTimeScale(rate).setEffectiveWeight(1).play();
    if (this.current && a !== this.current) a.fadeIn(0.12);
    this.current = a;
  }
  move(speed: number) {
    // Upgraded boots bring even the slowest hero to 370. The shorter run
    // cycle needs a lower playback rate to keep the change in cadence small.
    if (this.actions.run && speed >= 370) this.play('run', speed / 450);
    else this.play(this.actions.walk ? 'walk' : 'move', speed / 300);
  }
  // Sample the supplied clip at the simulation's release pose. Slow renders
  // and attack-speed changes must never move a weapon strike past its hit.
  strike(phase: number, restart: boolean) {
    this.play('attack', 1, restart);
    const action = this.actions.attack;
    if (!action) return;
    action.paused = true;
    action.time = phase * action.getClip().duration;
  }
  illuminate(u: Unit, now: number, reducedMotion: boolean) {
    const v = this.light.value;
    if (u.stasis) v.set(2.1, 1.14, 0.16, 0.52);
    else if (u.invis) v.set(0.44, 0.12, 0.92, 0.41);
    else if (u.unstoppable) v.set(0.95, 0.36, 0.08, 1);
    else if (u.chronoUntil > now) v.set(0.88, 0.72, 0.18, 1);
    else if (u.brittle) v.set(0.85, 0.42, 0.1, 0.96);
    else if (u.recall) v.set(0.06, 0.61, 0.85, 1);
    else if (u.frost || u.root) v.set(0.05, 0.33, 0.68, 0.94);
    else if (u.qEmpower) v.set(0.68, 0.36, 0.09, 1);
    else if (u.passiveReady) v.set(0.83, 0.13, 0.05, 1);
    else if (u.qActive || u.qChargeAt >= 0) v.set(0.1, 0.56, 0.84, 1);
    else v.set(0, 0, 0, 1);
    if (reducedMotion) return;
    if (u.casting && now < u.releaseAt) {
      const t = (now - u.attackAt) / Math.max(1, u.releaseAt - u.attackAt);
      const glow = 0.64 * t * t;
      v.x += this.castLight.r * glow;
      v.y += this.castLight.g * glow;
      v.z += this.castLight.b * glow;
    }
    const flash = Math.max(0, 1 - (now - u.lastHit) / 3.5) ** 2;
    v.x += 1.35 * flash;
    v.y += 0.81 * flash;
    v.z += 0.52 * flash;
  }
  dispose() {
    this.materials.forEach((material) => material.dispose());
    this.materials.clear();
    this.mixer.stopAllAction();
    this.root.traverse((o) => {
      if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
    });
  }
}
export function lights(scene: T.Scene, sun?: T.DirectionalLight) {
  if (sun) {
    scene.add(sun, sun.target);
    scene.add(new T.HemisphereLight(0xe0f5ff, 0xdfc0aa, 1.7));
    const fill = new T.DirectionalLight(0xc4eaff, 1.2);
    fill.position.set(-3, 2, 5);
    const bounce = new T.DirectionalLight(0xffedd5, 0.87);
    bounce.position.set(3, 1, 4);
    scene.add(fill, bounce);
    return;
  }
  scene.add(new T.HemisphereLight(0xe7f7ff, 0xffddbb, 1.48));
  for (const [color, power, x, y, z] of [
    [0xffedcc, 2.25, 4, 6, 4],
    [0xaee8ff, 1.4, -4, 2, 2],
    [0xfff0c5, 4.1, 2, 3, -4],
  ]) {
    const key = new T.DirectionalLight(color, power);
    key.position.set(x, y, z);
    scene.add(key);
  }
}
