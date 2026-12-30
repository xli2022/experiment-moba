import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { heroIds, heroes, type HeroId } from '../game/heroes';

const models: Record<HeroId, { url: string; scale: number; yaw: number; portrait: number }> = {
  fee: {
    url: new URL('../../Fee/Fee_lowpoly_animated.glb', import.meta.url).href,
    scale: 1,
    yaw: 0,
    portrait: 1.5,
  },
  lancelot: {
    url: new URL('../../Lancelot/Lancelot_lowpoly_animated.glb', import.meta.url).href,
    scale: 1,
    yaw: 0,
    portrait: 1.51,
  },
};
const assets = new Map<HeroId, GLTF>();
const enemyCloth = new Map<T.Material, T.Material>();
// Shift saturated green and blue cloth into the opponent palette. Preserve
// skin, gold, leather, weapons and the original materials used by the gallery.
function rivalMaterial(base: T.MeshStandardMaterial) {
  if (!enemyCloth.has(base)) {
    const variant = base.clone();
    variant.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
       #include <map_fragment>
       vec3 rgb = diffuseColor.rgb;
       float cloth = max(rgb.b, rgb.g);
       float coverage = smoothstep(0.08, 0.36, (cloth-rgb.r)/(cloth+0.01));
       diffuseColor.rgb = mix(rgb, vec3(cloth*1.46, rgb.r*0.52, 0.17*cloth), coverage);
     `,
      );
    };
    enemyCloth.set(base, variant);
  }
  return enemyCloth.get(base)!;
}
export async function loadHeroes() {
  const loader = new GLTFLoader();
  await Promise.all(
    heroIds.map(async (id) => {
      const asset = await loader.loadAsync(models[id].url);
      asset.scene.traverse((obj) => {
        if (obj instanceof T.Mesh) {
          obj.frustumCulled = false;
          const m = obj.material as T.MeshStandardMaterial;
          m.metalness = 0.48;
          m.normalScale.setScalar(0.72);
          m.emissiveIntensity = 0.85;
          if (m.map) m.map.anisotropy = 4;
        }
      });
      assets.set(id, asset);
    }),
  );
}
type Action = 'idle' | 'move' | 'attack' | 'die';
export class Actor {
  root = new T.Group();
  mixer: T.AnimationMixer;
  actions: Record<string, T.AnimationAction> = {};
  current?: T.AnimationAction;
  constructor(id: HeroId, enemy = false) {
    const g = assets.get(id)!;
    const body = clone(g.scene);
    if (enemy)
      body.traverse((o) => {
        if (o instanceof T.Mesh && o.material.name.endsWith('_LowPoly'))
          o.material = rivalMaterial(o.material);
      });
    body.scale.setScalar(models[id].scale);
    body.rotation.y = models[id].yaw;
    this.root.add(body);
    this.mixer = new T.AnimationMixer(body);
    for (const clip of g.animations) {
      this.actions[clip.name] = this.mixer.clipAction(clip);
    }
    this.play('idle');
    this.mixer.update(0);
  }
  play(name: Action, rate = 1, restart = false) {
    const a = this.actions[name] ?? this.actions.idle;
    if (!a || (!restart && a === this.current)) return;
    const once = name === 'die' || name === 'attack';
    a.clampWhenFinished = once;
    a.setLoop(once ? T.LoopOnce : T.LoopRepeat, once ? 1 : Infinity);
    if (this.current && a !== this.current) this.current.fadeOut(0.12);
    a.reset().setEffectiveTimeScale(rate).setEffectiveWeight(1).play();
    if (this.current && a !== this.current) a.fadeIn(0.12);
    this.current = a;
  }
  dispose() {
    this.mixer.stopAllAction();
    this.root.traverse((o) => {
      if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
    });
  }
}
export function lights(scene: T.Scene, arena = false) {
  scene.add(new T.HemisphereLight(0xe7f7ff, 0xffddbb, arena ? 1.65 : 1.48));
  for (const [color, power, x, y, z] of [
    [0xffedcc, arena ? 2.1 : 2.25, 4, 6, 4],
    [0xaee8ff, arena ? 0.5 : 1.4, -4, 2, 2],
    [0xfff0c5, arena ? 1.2 : 4.1, 2, 3, -4],
  ]) {
    const sun = new T.DirectionalLight(color, power);
    sun.position.set(x, y, z);
    scene.add(sun);
  }
}
export class Gallery {
  scene = new T.Scene();
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 25);
  actors = {} as Record<HeroId, Actor>;
  portraits = {} as Record<HeroId, string>;
  selected: HeroId = heroIds[0];
  rotation = 0;
  private age = 0;
  constructor(private renderer: T.WebGLRenderer) {
    lights(this.scene);
    this.renderer.setSize(256, 256, false);
    for (const id of heroIds) {
      const actor = (this.actors[id] = new Actor(id));
      this.scene.add(actor.root);
      actor.root.rotation.y = heroes[id].kit === 'archer' ? 0.15 : -0.3;
      actor.mixer.update(0.6);
      const cam = new T.OrthographicCamera(-0.3, 0.3, 0.3, -0.3, 0.1, 10);
      cam.position.set(0, models[id].portrait, 4);
      this.renderer.render(this.scene, cam);
      this.portraits[id] = this.renderer.domElement.toDataURL('image/webp');
      actor.root.visible = false;
    }
    this.select(heroIds[0]);
  }
  select(id: HeroId) {
    this.actors[this.selected].root.visible = false;
    this.selected = id;
    this.rotation = heroes[id].kit === 'archer' ? -0.24 : -0.34;
    this.actors[id].root.visible = true;
    this.age = 0;
  }
  draw(dt: number) {
    const a = this.actors[this.selected];
    this.age += dt;
    a.mixer.update(dt);
    const ratio = innerWidth / innerHeight;
    const mobile = ratio < 0.89;
    const height = mobile ? 4.36 : 2.94;
    const x = mobile ? 0.6 : 0.605,
      y = mobile ? 0.578 : 0.748;
    const cam = this.camera;
    cam.left = -height * ratio * x;
    cam.right = height * ratio * (1 - x);
    cam.top = height * y;
    cam.bottom = -height * (1 - y);
    cam.position.set(0, 0.72, 7);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    a.root.rotation.y = this.rotation + Math.exp(-this.age * 7) * 0.48;
    this.renderer.render(this.scene, cam);
  }
}
