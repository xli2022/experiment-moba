import * as T from 'three';
import { Actor, lights } from './actors';
import { heroIds, heroes, type HeroId } from '../game/heroes';
import { attunement } from './attunement';
import { showLobbyModel } from './lobbyModel';

// Portrait framing leaves room for floating crystals, Lancelot's sword
// and the name ribbon above the character.
const portraitHeight: Record<HeroId, number> = {
  fee: 4.99,
  lancelot: 5.84,
  azura: 5.25,
  masamune: 4.68,
  efrigid: 5.62,
  connie: 4.55,
  leif: 4.65,
  yan: 4.95,
  hogan: 4.95,
  bolton: 5.45,
};

export class Gallery {
  scene = new T.Scene();
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 25);
  actors = {} as Record<HeroId, Actor>;
  selected: HeroId = heroIds[0];
  rotation = 0;
  private age = 0;
  private preview?: AbortController;
  private magic = attunement();
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');
  constructor(
    private renderer: T.WebGLRenderer,
    private compact: boolean,
  ) {
    lights(this.scene);
    this.scene.add(this.magic.root);
    for (const id of heroIds) {
      const actor = (this.actors[id] = new Actor(id));
      this.scene.add(actor.root);
      // Keep the sword tip and orbiting crystals clear of the top of the gallery.
      if (id === 'lancelot') actor.root.scale.setScalar(0.95);
      if (id === 'efrigid') actor.root.scale.setScalar(0.93);
      if (id === 'bolton') actor.root.scale.setScalar(0.95);
      actor.mixer.update(0.6);
      actor.root.visible = false;
    }
    this.select(heroIds[0]);
  }
  select(id: HeroId) {
    if (this.selected !== id) this.releasePreview();
    this.actors[this.selected].root.visible = false;
    this.selected = id;
    this.magic.select(id);
    this.rotation = heroes[id].kit === 'archer' ? -0.24 : -0.34;
    this.actors[id].root.visible = true;
    this.age = 0;
  }
  releasePreview() {
    this.preview?.abort();
    this.preview = undefined;
  }
  draw(dt: number) {
    const a = this.actors[this.selected];
    this.age += dt;
    // Skip heroes passed over while cycling through the roster. The animated
    // model remains available immediately, even if the detailed asset fails.
    if (!this.preview && this.age >= 0.15) {
      const { signal } = (this.preview = new AbortController());
      void showLobbyModel(this.selected, a, signal, this.compact).catch((error) => {
        if (!signal.aborted) console.warn('Using the standard hero preview', error);
      });
    }
    const ratio = innerWidth / innerHeight;
    const mobile = ratio <= 0.89;
    const height = mobile ? portraitHeight[this.selected] : 2.98;
    a.mixer.update(dt);
    this.magic.update(this.age, this.renderer.domElement.height / height);
    const x = mobile ? 0.5 : 0.624,
      y = mobile ? 0.584 : 0.745;
    const cam = this.camera;
    cam.left = -height * ratio * x;
    cam.right = height * ratio * (1 - x);
    cam.top = height * y;
    cam.bottom = -height * (1 - y);
    cam.position.set(0, 0.72, 7);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    a.root.rotation.y = this.rotation + (this.reduced.matches ? 0 : Math.exp(-this.age * 7) * 0.48);
    this.renderer.render(this.scene, cam);
  }
}
