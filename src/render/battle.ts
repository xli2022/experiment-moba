import * as T from 'three';
import { Game, Unit, vision, type Effect } from '../game/game';
import { heroes, type HeroId } from '../game/heroes';
import { pt, towards, clamp, lanes, groves, LIMIT, type Point } from '../game/map';
import { Actor, lights } from './actors';
import { building, canvas, MAP_SIZE, minion, teamColors, terrain } from './landscape';

const ally = '#56dfff',
  enemy = '#ff636b',
  self = '#99f36c',
  gold = '#ffdb85';
const heightOf = (u: Unit) =>
  u.kind === 'minion' ? 1.95 : u.kind === 'hero' ? 4.25 : u.kind === 'tower' ? 5.95 : 8.45;
const point = (u: Point) => pt(u.x, u.z);
interface Visual {
  root: T.Object3D;
  actor?: Actor;
  shadow: T.Mesh;
  prev: Point;
  attack: number;
  moving: boolean;
}
interface Animation extends Effect {
  age: number;
  duration: number;
  team: number;
  hero?: HeroId;
}
const back = new T.Color('#102c35');

function shadowGeometry() {
  const c = canvas(64),
    ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, '#0c121fe9');
  g.addColorStop(0.54, '#091824a6');
  g.addColorStop(1, '#09182400');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const m = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

export class BattleView {
  scene = new T.Scene();
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 220);
  private templates = new Map<string, T.Object3D>();
  private visuals = new Map<number, Visual>();
  private shadow = shadowGeometry();
  private land = terrain();
  private sun = new T.DirectionalLight(0xffffff, 0);
  private occupied: { x: number; y: number; w: number }[] = [];
  private circles = [self, ally, enemy].map((color, i) => {
    const mesh = new T.Mesh(
      new T.RingGeometry(i === 0 ? 0.98 : 0.85, i === 0 ? 1.07 : 0.91, 48),
      new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.96, depthWrite: false }),
    );
    return mesh;
  });
  private mist = canvas(320);
  private fog = new T.CanvasTexture(this.mist);
  private miniBase = canvas(360);
  private effects: Animation[] = [];
  private seen = new Set<number>();
  private scale = 1;
  private time = 0;
  private prevZoom = 0;
  private lastFog = -10;
  private ctx!: CanvasRenderingContext2D;
  private mini!: CanvasRenderingContext2D;
  private game!: Game;
  private player!: Unit;
  private click?: Point;
  private pulse = 0;
  private center = pt(0, 0);
  zoom = 23.5;
  follow = true;
  cursor = pt(0, 0);
  hover = -1;
  aim = -1;
  range = false;
  constructor(private renderer: T.WebGLRenderer) {
    this.scene.background = back;
    lights(this.scene, true);
    this.scene.add(this.land);
    // Keep shadow resolution concentrated around the camera.
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1536, 1536);
    this.sun.shadow.normalBias = 0.026;
    this.sun.shadow.bias = -0.0003;
    Object.assign(this.sun.shadow.camera, {
      left: -33,
      right: 33,
      top: 33,
      bottom: -33,
      near: 1,
      far: 155,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.scene.add(this.sun, this.sun.target);
    const shadows = new T.Mesh(
      new T.PlaneGeometry(MAP_SIZE, MAP_SIZE),
      new T.ShadowMaterial({ color: 0x06192a, opacity: 0.38, depthWrite: false }),
    );
    shadows.rotation.x = -Math.PI / 2;
    shadows.position.y = 0.02;
    shadows.receiveShadow = true;
    this.scene.add(shadows);
    const veil = new T.Mesh(
      new T.PlaneGeometry(MAP_SIZE, MAP_SIZE),
      new T.MeshBasicMaterial({
        map: this.fog,
        depthWrite: false,
        transparent: true,
        opacity: 0.64,
      }),
    );
    veil.rotation.x = -Math.PI / 2;
    veil.position.y = 0.014;
    this.scene.add(veil);
    this.paintMini();
  }
  start(game: Game, slot: number, overlay: HTMLCanvasElement, map: HTMLCanvasElement) {
    this.game = game;
    this.player = game.heroes[slot];
    this.center = point(this.player);
    this.follow = true;
    this.hover = this.aim = -1;
    this.range = false;
    this.land.rotation.y = this.player.team * Math.PI;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.lastFog = -10;
    this.prevZoom = 0;
    this.zoom = innerWidth < 730 ? 19 : 21.5;
    this.ctx = overlay.getContext('2d')!;
    this.mini = map.getContext('2d')!;
    this.resize();
    this.sync(true);
  }
  resize() {
    const dpr = Math.min(devicePixelRatio, 1.65),
      c = this.ctx.canvas;
    c.width = innerWidth * dpr;
    c.height = innerHeight * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.prevZoom = 0;
  }
  clear() {
    this.renderer.shadowMap.enabled = false;
    this.visuals.forEach((v) => {
      this.scene.remove(v.root, v.shadow);
      v.actor?.dispose();
    });
    this.visuals.clear();
    this.seen.clear();
    this.effects = [];
    this.click = undefined;
  }
  private create(u: Unit): Visual {
    let root: T.Object3D, actor: Actor | undefined;
    const side = u.team === this.player.team ? 0 : 1;
    if (u.kind === 'hero') {
      actor = new Actor(u.hero, side === 1);
      root = actor.root;
      root.scale.setScalar(heroes[u.hero].kit === 'archer' ? 1.94 : 1.91);
      actor.mixer.update(0.1 * u.id);
    } else {
      const key = u.kind + side + u.ranged;
      if (!this.templates.has(key))
        this.templates.set(
          key,
          u.structure ? building(side, u.kind === 'core') : minion(side, u.ranged),
        );
      root = this.templates.get(key)!.clone();
      if (u.siege) root.scale.setScalar(1.48);
    }
    const shadow = this.shadow.clone();
    root.traverse((o) => {
      if (o instanceof T.Mesh) o.castShadow = true;
    });
    if (actor) {
      const circle = this.circles[u === this.player ? 0 : side + 1].clone();
      circle.position.x = 0.07;
      circle.position.z = 0.028;
      shadow.add(circle);
    }
    shadow.scale.setScalar(u.structure ? 2.4 : u.kind === 'hero' ? 1.27 : 0.75);
    this.scene.add(root, shadow);
    root.rotation.y = Math.atan2(u.dx, u.dz);
    return { root, actor, shadow, prev: point(u), attack: -100, moving: false };
  }
  sync(init = false) {
    const g = this.game;
    for (const [id, v] of this.visuals)
      if (!g.get(id)) {
        this.scene.remove(v.root, v.shadow);
        this.visuals.delete(id);
      }
    this.seen.clear();
    for (const u of g.units) {
      if (!this.visuals.has(u.id)) this.visuals.set(u.id, this.create(u));
      const v = this.visuals.get(u.id)!;
      v.moving = (v.prev.x - u.x) ** 2 + (v.prev.z - u.z) ** 2 > 36;
      v.prev = point(u);
      const show = g.visible(this.player.team, u);
      if (show) this.seen.add(u.id);
      if (
        init ||
        !v.root.visible ||
        Math.abs(v.root.position.x * 100 - u.x) + Math.abs(v.root.position.z * 100 - u.z) > 1200
      )
        v.root.position.set(u.x / 100, 0, u.z / 100);
      v.root.visible =
        show && (u.alive || (u.kind === 'hero' && u.respawn > 0 && g.tick - u.lastHit < 48));
      v.shadow.visible = v.root.visible && u.alive;
    }
    for (const e of g.effects) {
      if (!this.seen.has(e.from) && !this.seen.has(e.to)) continue;
      const from = g.get(e.from);
      if (e.kind === 'gold' && this.player.id !== e.from) continue;
      const duration =
        e.kind === 'attack'
          ? e.value / 20
          : e.kind === 'cast'
            ? 0.48
            : e.kind === 'hit'
              ? 0.56
              : e.kind === 'gold'
                ? 1
                : 0.62;
      this.effects.push({ ...e, age: 0, duration, hero: from?.hero, team: from?.team ?? 0 });
    }
    if (g.tick - this.lastFog >= 4) this.updateFog();
  }
  private updateFog() {
    this.lastFog = this.game.tick;
    const c = this.mist,
      ctx = c.getContext('2d')!,
      s = c.width / MAP_SIZE;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#061627';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'destination-out';
    for (const u of this.game.units) {
      if (u.team !== this.player.team || !u.alive) continue;
      const x = c.width / 2 + (u.x * s) / 100,
        y = c.width / 2 + (u.z * s) / 100,
        r = (s * vision(u)) / 100;
      const grad = ctx.createRadialGradient(x, y, r * 0.65, x, y, r * 1.14);
      grad.addColorStop(0, 'black');
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4);
    }
    this.fog.needsUpdate = true;
  }
  private project(p: Point, h = 0) {
    return {
      x: innerWidth * 0.5 + ((p.x - this.center.x) * this.scale) / 100,
      y: innerHeight * 0.5 + ((p.z - this.center.z) * 0.008 - h * 0.6) * this.scale,
    };
  }
  world(x: number, y: number): Point {
    return pt(
      clamp(Math.round(this.center.x + (100 * (x - innerWidth * 0.5)) / this.scale), LIMIT),
      clamp(Math.round(this.center.z + (125 * (y - innerHeight * 0.5)) / this.scale), LIMIT),
    );
  }
  focus(p: Point) {
    this.follow = false;
    this.center = pt(clamp(p.x, LIMIT), clamp(p.z, LIMIT));
  }
  pan(dx: number, dy: number) {
    this.focus(
      pt(this.center.x - (100 * dx) / this.scale, this.center.z - (125 * dy) / this.scale),
    );
  }
  moveMark(p: Point) {
    this.click = p;
    this.pulse = 0;
  }
  pointer(x: number, y: number) {
    this.cursor = this.world(x, y);
    this.hover = -1;
    let min = Infinity;
    for (const u of this.game.units) {
      if (!u.alive || u.team === this.player.team || !this.seen.has(u.id)) continue;
      const a = this.project(u),
        b = this.project(u, heightOf(u));
      const dx = Math.abs(a.x - x),
        dy = Math.max(y - a.y, b.y - 15 - y, 0);
      const d = Math.hypot(dx, dy) / (u.radius / 100 + 0.45);
      if (d < this.scale && d < min) {
        min = d;
        this.hover = u.id;
      }
    }
    this.renderer.domElement.style.cursor = this.hover !== -1 ? 'crosshair' : 'default';
  }
  private paintMini() {
    const c = this.miniBase,
      k = c.width / 10000,
      ctx = c.getContext('2d')!;
    ctx.fillStyle = '#173c36';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.save();
    ctx.translate(c.width / 2, c.height / 2);
    ctx.scale(k, k);
    ctx.strokeStyle = '#2e7985';
    ctx.lineWidth = 680;
    ctx.beginPath();
    ctx.moveTo(-5000, -5000);
    ctx.lineTo(5000, 5000);
    ctx.stroke();
    ctx.strokeStyle = '#927e53';
    ctx.lineWidth = 465;
    ctx.lineJoin = 'round';
    for (const lane of lanes) {
      ctx.beginPath();
      lane.forEach((p) => ctx.lineTo(p.x, p.z));
      ctx.stroke();
    }
    ctx.fillStyle = '#091f25';
    for (const g of groves) {
      ctx.beginPath();
      ctx.arc(g.x, g.z, g.r, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }
  private drawMini() {
    const c = this.mini.canvas,
      ctx = this.mini,
      scale = c.width / 10000;
    ctx.drawImage(this.miniBase, 0, 0, c.width, c.height);
    const left = ((MAP_SIZE - 100) / 2 / MAP_SIZE) * this.mist.width,
      w = (100 / MAP_SIZE) * this.mist.width;
    ctx.globalAlpha = 0.59;
    ctx.drawImage(this.mist, left, left, w, w, 0, 0, c.width, c.height);
    ctx.globalAlpha = 1;
    for (const list of [this.game.units, this.game.heroes])
      for (const u of list) {
        if (!u.alive || !this.seen.has(u.id) || (u.kind === 'hero') !== (list === this.game.heroes))
          continue;
        const x = (u.x + 5000) * scale,
          y = (u.z + 5000) * scale;
        ctx.fillStyle = u === this.player ? self : u.team === this.player.team ? ally : enemy;
        if (u.structure) {
          const width = u.kind === 'core' ? 23 : 13;
          ctx.fillRect(x - width * 0.5, y - width * 0.5, width, width);
        } else {
          ctx.beginPath();
          ctx.arc(x, y, u.kind === 'hero' ? (u === this.player ? 11 : 9) : 3.6, 0, 7);
          ctx.fill();
          if (u.kind === 'hero') {
            ctx.strokeStyle = u === this.player ? '#fff' : '#061929';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
        }
      }
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 2.2;
    const x = (innerWidth / this.scale) * 50,
      z = this.zoom * 62.5;
    ctx.strokeRect(
      (this.center.x + 5000 - x) * scale,
      (this.center.z + 5000 - z) * scale,
      2 * x * scale,
      2 * z * scale,
    );
  }
  private ring(p: Point, r: number, color: string, fill = '', width = 1.6) {
    const { x, y } = this.project(p),
      ctx = this.ctx;
    ctx.beginPath();
    ctx.ellipse(x, y, this.scale * r, this.scale * r * 0.8, 0, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  private text(str: string, x: number, y: number, size: number, color: string) {
    const ctx = this.ctx;
    ctx.font = `700 ${size}px Manrope`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#04121ced';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }
  private line(x: number, y: number, a: number, b: number, w: number, color: string) {
    const ctx = this.ctx;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(a, b);
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  private halo(x: number, y: number, r: number, color: string) {
    const ctx = this.ctx,
      g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, '#fffce8');
    g.addColorStop(0.25, color);
    g.addColorStop(1, color + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  private label(u: Unit) {
    const unit = this.visuals.get(u.id)!;
    if (!unit.root.visible || !u.alive) return;
    const { x, y } = this.project(
        { x: unit.root.position.x * 100, z: unit.root.position.z * 100 },
        u.siege ? 3.1 : heightOf(u),
      ),
      ctx = this.ctx;
    if (x < -75 || x > innerWidth + 75 || y < -30 || y > innerHeight + 60) return;
    const mine = u === this.player,
      friendly = u.team === this.player.team,
      hero = u.kind === 'hero';
    const color = mine ? self : friendly ? ally : enemy;
    const size = Math.min(1.28, Math.max(0.76, this.scale / 34));
    const w = (u.kind === 'minion' ? 29 : u.kind === 'core' ? 110 : 76) * size,
      h = (u.kind === 'minion' ? 3 : 6) * size;
    const left = Math.floor(x - w * 0.5);
    let top = Math.floor(y);
    if (hero) {
      for (const box of this.occupied) {
        if (Math.abs(x - box.x) < (w + box.w) / 2 + 14 && Math.abs(top - box.y) < 33)
          top = box.y - 34;
      }
      this.occupied.push({ x, y: top, w });
      this.occupied.sort((a, b) => b.y - a.y);
    } else if (
      u.kind === 'minion' &&
      this.occupied.some(
        (box) => Math.abs(x - box.x) < (w + box.w) / 2 + 10 && Math.abs(top - box.y) < 24,
      )
    )
      return;
    ctx.fillStyle = '#030e19';
    ctx.fillRect(left - 1, top - 1, w + 2, h + (hero ? 5 : 2));
    ctx.fillStyle = '#3a2835';
    ctx.fillRect(left, top, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(left, top, (w * u.hp) / u.max, h);
    if (hero) {
      ctx.fillStyle = '#092b44';
      ctx.fillRect(left, top + h + 1, w, 2);
      ctx.fillStyle = '#40aaff';
      ctx.fillRect(left, top + h + 1, (w * u.mana) / 300, 2);
      ctx.fillStyle = '#09203273';
      for (let i = 250; i < u.max; i += 250) ctx.fillRect(left + (i * w) / u.max, top, 1, h);
      if (u.shield) {
        ctx.fillStyle = '#f5f5cf';
        ctx.fillRect(left, top - 3, (w * u.shield) / u.max, 2);
        this.ring(u, 1.17, '#ffe09e', '#fff0b318');
      }
      ctx.fillStyle = '#081b24';
      ctx.fillRect(left - 17, top - 4, 17, 17);
      this.text(String(u.level), left - 9, top + 8, 10, gold);
      this.text(
        u.stun ? 'Stunned' : u.recall ? 'Recalling' : u.name,
        x,
        top - 6,
        Math.round(12 * size),
        mine ? '#fcf6c9' : '#ffffff',
      );
      if (mine) {
        const y0 = top - 29 + Math.sin(this.time * 4) * 2;
        ctx.fillStyle = gold;
        ctx.beginPath();
        ctx.moveTo(x - 6, y0 - 5);
        ctx.lineTo(x + 6, y0 - 5);
        ctx.lineTo(x, y0 + 1);
        ctx.fill();
      }
    } else if (u.structure && this.game.locked(u)) this.text('Guarded', x, y - 6, 11, gold);
  }
  private preview() {
    const p = this.player;
    if (!p.alive) return;
    const target = this.game.get(this.hover);
    if (target) {
      this.ring(target, target.radius / 100 + 0.34, '#ff664c', '#ff352123', 2.4);
      if (target.structure) this.ring(target, target.range / 100, '#ff8068cc', '#fc3e350c');
    }
    if (this.range) this.ring(p, p.range / 100, ally + 'bb', ally + '12');
    if (this.aim < 0) return;
    const s = heroes[p.hero].skills[this.aim],
      ctx = this.ctx,
      from = this.project(p);
    const to = towards(p, this.cursor, s.range * 100, s.shape === 'line'),
      a = this.project(to);
    const tint = p.canCast(this.aim) ? '#80fff1' : '#ff7760';
    if (s.shape === 'self') this.ring(p, s.radius, tint, tint + '20');
    else if (s.shape === 'circle' || s.shape === 'leap') {
      this.ring(p, s.range, tint + '85');
      this.ring(to, s.radius, tint, tint + '34');
    } else {
      ctx.globalAlpha = 0.3;
      this.line(from.x, from.y, a.x, a.y, this.scale * s.radius * 2, tint);
      ctx.globalAlpha = 1;
      this.line(from.x, from.y, a.x, a.y, 2, tint);
      this.ring(to, s.radius, tint);
    }
  }

  private fx(dt: number) {
    const ctx = this.ctx,
      s = this.scale;
    if (this.click && (this.pulse += dt) < 0.55) {
      ctx.globalAlpha = 1 - this.pulse / 0.55;
      this.ring(this.click, 1.04 - this.pulse * 1.45, self, '#a9ff7244', 2);
      ctx.globalAlpha = 1;
    }
    this.effects = this.effects.filter((e) => {
      const t = Math.min(e.age / e.duration, 1);
      e.age += dt;
      const a = this.project(e.a, 1.2),
        b = this.project(e.b, 1);
      if (Math.min(a.x, b.x) > innerWidth + 500 || Math.max(a.x, b.x) < -500) return t < 1;
      const color = teamColors[e.team === this.player.team ? 0 : 1];
      ctx.globalAlpha = 1 - t * t;
      if (e.kind === 'attack') {
        const from = this.game.get(e.from);
        a.y -= (from?.structure ? 1.8 : from?.kind === 'hero' ? 0.41 : 0) * s;
        const x = a.x + (b.x - a.x) * t,
          y = a.y + (b.y - a.y) * t;
        this.line(
          x,
          y,
          x - (b.x - a.x) * 0.18,
          y - (b.y - a.y) * 0.18,
          from?.structure ? 5 : 3,
          color,
        );
        this.halo(x, y, from?.structure ? 13 : 7, color);
      } else if (e.kind === 'cast' && e.hero) {
        const skill = heroes[e.hero].skills[e.value];
        const c = {
          fee: e.value === 3 ? gold : '#69ffc3',
          lancelot: e.value === 3 ? gold : '#82d7ff',
          azura: ['#ff74c9', '#7dffb0', '#cf97ff', '#ffda88'][e.value],
          masamune: e.value === 1 ? '#c582ff' : '#ff6550',
          efrigid: '#83eaff',
        }[e.hero];
        if (skill.shape === 'line' || skill.shape === 'dash') {
          ctx.globalAlpha = (1 - t) * 0.3;
          this.line(a.x, a.y, b.x, b.y, e.value === 3 ? s * 2 : s * 0.72, c);
          ctx.globalAlpha = 1 - t;
          this.line(a.x, a.y, b.x, b.y, 5, c);
          this.line(a.x, a.y, b.x, b.y, 1.8, '#fff6ce');
          this.halo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, s * 0.78, c);
        } else {
          const radius = skill.radius;
          this.ring(e.b, radius, c, c + '24', 2);
          this.ring(e.b, radius * (0.3 + 0.7 * t), c, '', 4);
          for (let j = 0; j < 12; j++) {
            const x = b.x + Math.sin(j * 2.41) * s * radius * 0.78,
              y = b.y + Math.cos(j * 2.41) * s * radius * 0.63;
            this.line(x + 9, y - s * 2 * (1 - t), x, y - s * 2 * (1 - t) + s * 0.6, 2, c);
          }
        }
      } else if (e.kind === 'heal') {
        this.halo(b.x, b.y, s * 0.95, '#5fffa4');
        this.text('+' + e.value, b.x, b.y - t * 44 - 38, 16, '#7effad');
      } else if (e.kind === 'hit') {
        const mine = e.to === this.player.id;
        if (e.from === this.player.id || mine) {
          this.text(
            String(e.value),
            b.x + (mine ? -18 : 16),
            b.y - t * 42 - 20,
            mine ? 15 : 14,
            mine ? '#ff9c84' : '#fff8be',
          );
        }
        if (t < 0.35) this.halo(b.x, b.y, 12, color);
      } else if (e.kind === 'gold') this.text('+' + e.value, b.x, b.y - 28 - t * 45, 16, gold);
      else if (
        e.kind === 'fall' ||
        e.kind === 'level' ||
        e.kind === 'recall' ||
        e.kind === 'spawn'
      ) {
        const c = e.kind === 'level' ? gold : color;
        this.ring(e.b, 0.5 + 1.9 * t, c, '', 2);
        for (let i = 0; i < 10; i++)
          this.halo(
            b.x + Math.sin(i * 2.39) * s * t * 1.4,
            b.y + Math.cos(i * 2.39) * s * t * 1.4 - t * 30,
            5,
            c,
          );
      }
      ctx.globalAlpha = 1;
      return t < 1;
    });
  }
  draw(dt: number) {
    this.time += dt;
    const p = this.player;
    if (this.follow) {
      const a =
        Math.abs(p.x - this.center.x) + Math.abs(p.z - this.center.z) > 1700
          ? 1
          : 1 - Math.exp(-12 * dt);
      this.center.x += (p.x - this.center.x) * a;
      this.center.z += (p.z - this.center.z) * a;
    }
    if (this.prevZoom !== this.zoom) {
      this.prevZoom = this.zoom;
      this.scale = innerHeight / this.zoom;
      this.camera.left = -innerWidth / (2 * this.scale);
      this.camera.right = -this.camera.left;
      this.camera.top = this.zoom / 2;
      this.camera.bottom = -this.camera.top;
      this.camera.updateProjectionMatrix();
    }
    const x = this.center.x / 100,
      z = this.center.z / 100;
    this.camera.position.set(x, 80, z + 60);
    this.camera.lookAt(x, 0, z);
    const sx0 = Math.round(x),
      sz0 = Math.round(z);
    this.sun.position.set(sx0 + 38, 57, sz0 - 24);
    this.sun.target.position.set(sx0, 0, sz0);
    const ctx = this.ctx;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const u of this.game.units) {
      const v = this.visuals.get(u.id)!,
        m = v.root;
      if (!m.visible) continue;
      const { x: sx, y: sy } = this.project(u);
      if (sx < -165 || sy < -120 || sx > innerWidth + 165 || sy > innerHeight + 330) {
        m.position.set(u.x / 100, 0, u.z / 100);
        v.shadow.position.set(m.position.x, 0.04, m.position.z);
        continue;
      }
      if (u.structure) {
        const gem = m.getObjectByName('gem')!,
          orbit = m.getObjectByName('orbit')!;
        gem.rotation.y = this.time * 0.76;
        gem.position.y = orbit.position.y + 0.14 * Math.sin(this.time * 2 + u.id);
        orbit.rotation.set(1.21, this.time, 0.2);
        const loc = this.project(u, gem.position.y * m.scale.y);
        if (
          u.kind === 'tower' &&
          p.team !== u.team &&
          Math.hypot(p.x - u.x, p.z - u.z) < u.range + 300
        )
          this.ring(u, u.range / 100, enemy + '99', enemy + '0c');
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.35;
        this.halo(
          loc.x,
          loc.y,
          this.scale * m.scale.y * 1.26,
          teamColors[u.team === p.team ? 0 : 1],
        );
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      } else {
        const a = 1 - Math.exp(-25 * dt);
        m.position.x += (u.x / 100 - m.position.x) * a;
        m.position.z += (u.z / 100 - m.position.z) * a;
        const delta = Math.atan2(u.dx, u.dz) - m.rotation.y;
        if (u.dx || u.dz)
          m.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-17 * dt));
        const since = this.game.tick - u.attackAt;
        if (v.actor) {
          if (!u.alive) v.actor.play('die', 1.25);
          else if (since < 12) v.actor.play('attack', 2.5, v.attack !== u.attackAt);
          else v.actor.play(v.moving ? 'move' : 'idle', v.moving ? 1.25 : 1);
          v.actor.mixer.update(dt);
          v.attack = u.attackAt;
          if (u.alive) {
            if (u.recall) this.ring(u, 1.4 + Math.sin(this.time * 5) * 0.25, ally, '#38c9ff38', 3);
          }
        } else {
          m.position.y = v.moving ? Math.abs(Math.sin(this.time * 11 + u.id)) * 0.15 : 0;
          m.rotation.x = since < 4 ? 0.27 : 0;
        }
      }
      v.shadow.position.set(m.position.x - 0.09, 0.034, m.position.z + 0.04);
    }
    this.renderer.render(this.scene, this.camera);
    if (p.hp < p.max * 0.42) {
      const gradient = ctx.createRadialGradient(
        innerWidth / 2,
        innerHeight / 2,
        innerHeight * 0.35,
        innerWidth / 2,
        innerHeight / 2,
        Math.hypot(innerWidth, innerHeight) * 0.5,
      );
      gradient.addColorStop(0, '#760e1b00');
      gradient.addColorStop(1, p.alive ? '#b91021aa' : '#201929c7');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, innerWidth, innerHeight);
    }
    this.preview();
    this.fx(dt);
    this.occupied = [];
    for (const u of this.game.units) this.label(u);
    this.drawMini();
  }
}
