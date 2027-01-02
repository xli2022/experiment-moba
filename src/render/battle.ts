import * as T from 'three';
import { Game, Unit, vision, PLATING_END_TICK, smiteDamage, monsters } from '../game/game';
import { HZ, STEP } from '../game/commands';
import { MASAMUNE_R2_RANGE, troops } from '../game/units';
import { heroes } from '../game/heroes';
import { pt, towards, clamp, clearTrees, LIMIT, type Point } from '../game/map';
import { Radiance, world, sat, type Vec } from './radiance';
import { capture, impact, judgment, phase, type Animation } from './impacts';
import { heroTint, projectile, mint } from './spellArt';
import { DashTrail, enchant, fields, mark, towerLock } from './enchantments';
import { guide } from './guides';
import { Actor, lights } from './actors';
import { teamColors } from './sculpt';
import { minion } from './troops';
import { monster } from './wildlife';
import { pose } from './motion';
import { MAP_SIZE } from './surface';
import { Minimap } from './minimap';
import { building, inhibitor } from './structures';
import { canvas, terrain } from './landscape';

const ally = '#56dfff',
  enemy = '#ff636b',
  self = '#99f36c',
  gold = '#ffdb85';

const heightOf = (u: Unit) =>
  u.kind === 'monster'
    ? u.monsterKind === 'baron'
      ? 6.9
      : u.monsterKind === 'elder' || u.monsterKind === 'drake'
        ? 5.2
        : u.monsterKind === 'herald' || u.monsterKind === 'blue' || u.monsterKind === 'red'
          ? 4.0
          : u.monsterKind && monsters[u.monsterKind].large
            ? 2.7
            : 1.85
    : u.kind === 'minion'
      ? u.troop === 'herald'
        ? 3.8
        : u.siege
          ? 3.1
          : 1.95
      : u.kind === 'hero'
        ? 4.25
        : u.kind === 'inhibitor'
          ? 4.2
          : u.kind === 'tower'
            ? 5.95
            : 8.45;

// Wing tips can project well above a creature's head. Keep the click
// regions tied to the body while giving its health bar more clearance.
function labelHeight(u: Unit) {
  if (u.kind === 'hero') return heightOf(u) + 0.39;
  if (u.kind === 'minion') return heightOf(u) + (u.troop === 'siege' ? 0.38 : 0.48);
  if (u.kind !== 'monster') return heightOf(u);
  switch (u.monsterKind) {
    case 'drake':
      return 7.62;
    case 'elder':
      return 8.94;
    case 'baron':
      return 8.22;
    case 'herald':
      return 5.28;
    default:
      return heightOf(u) + 0.38;
  }
}

const point = (u: Point) => pt(u.x, u.z);

interface Visual {
  root: T.Object3D;
  actor?: Actor;
  bar?: HeroBar;
  trail?: DashTrail;
  shadow: T.Mesh;
  prev: Point;
  attack: number;
  moving: boolean;
  shown: boolean;
  step: number;
}

// Keep the solid edge exact. Only the pale segment showing recently lost HP
// lingers, and it never survives a trip through fog or a respawn.
class HeroBar {
  lift = 0;
  private hp = 0;
  private before = 0;
  private hit = 0;

  update(hp: number, tick: number, continuous: boolean) {
    if (!continuous) {
      this.lift = 0;
      this.before = hp;
    } else if (hp < this.hp) {
      this.before = this.trail(tick);
      this.hit = tick;
    }
    this.hp = hp;
  }
  trail(now: number) {
    const t = sat(1.35 - (now - this.hit) / (0.38 * HZ));
    return this.hp + Math.max(0, this.before - this.hp) * t * t;
  }
}

const back = new T.Color('#102c35');

function shadowGeometry() {
  const c = canvas(64),
    ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, '#0c121fc2');
  g.addColorStop(0.54, '#09182476');
  g.addColorStop(1, '#09182400');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  const m = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

export class BattleView {
  scene = new T.Scene();
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 220);
  private templates = new Map<string, T.Object3D>();
  private visuals = new Map<number, Visual>();
  private labelRows: { x: number; top: number; gap: number }[] = [];
  private shadow = shadowGeometry();
  private sun = new T.DirectionalLight(0xffebcb, 2.56);
  private lightDirection = new T.Vector3(38, 57, -24).normalize();
  private lightRight = new T.Vector3()
    .crossVectors(new T.Vector3(0, 1, 0), this.lightDirection)
    .normalize();
  private lightUp = new T.Vector3().crossVectors(this.lightDirection, this.lightRight);
  private circles = [self, ally, enemy].map((color, i) => {
    return new T.Mesh(
      new T.RingGeometry(i === 0 ? 0.98 : 0.85, i === 0 ? 1.045 : 0.9, 64),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        toneMapped: false,
        opacity: 0.96,
        depthWrite: false,
      }),
    );
  });
  private mist = canvas(384);
  private fog = new T.CanvasTexture(this.mist);
  private worldMap: ReturnType<typeof terrain>;
  private chart: Minimap;
  private magic = new Radiance();
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private effects: Animation[] = [];
  private seen = new Set<number>();
  private scale = 1;
  private time = 0;
  private prevZoom = 0;
  private lastFog = -10;
  private ctx!: CanvasRenderingContext2D;
  private mini!: CanvasRenderingContext2D;
  private game!: Game;
  // Spectators see Blue on the left and Red on the right.
  private player?: Unit;
  private team = 0;
  private click?: Point;
  private pulse = 0;
  private center = pt(0, 0);
  zoom = 23.5;
  private targetZoom = this.zoom;
  follow = true;
  cursor = pt(0, 0);
  hover = -1;
  aim = -1;
  range = false;

  constructor(
    private renderer: T.WebGLRenderer,
    compact: boolean,
  ) {
    this.worldMap = terrain(this.fog, compact ? 2048 : 4096);
    this.chart = new Minimap(this.worldMap.atlas, this.worldMap.trees);
    this.scene.background = back;
    lights(this.scene, this.sun);
    this.scene.add(this.worldMap.land, this.magic.root);
    this.sun.castShadow = true;
    const size = compact ? 1024 : innerWidth < 730 ? 1536 : 2048;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.normalBias = 0.022;
    this.sun.shadow.bias = -0.00016;
    this.sun.shadow.radius = 1.6;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 210;
    this.fog.generateMipmaps = false;
    this.fog.minFilter = T.LinearFilter;
  }

  start(game: Game, player: Unit | undefined, overlay: HTMLCanvasElement, map: HTMLCanvasElement) {
    this.game = game;
    this.player = player;
    this.team = player?.team ?? 0;
    this.center = point(player ?? game.cores[0]);
    this.follow = true;
    this.hover = this.aim = -1;
    this.range = false;
    this.worldMap.factions.rotation.y = this.team * Math.PI;
    this.renderer.toneMapping = T.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.lastFog = -10;
    this.prevZoom = 0;
    this.zoom = this.targetZoom = player ? (innerWidth < 730 ? 19 : 21.5) : 28;
    this.ctx = overlay.getContext('2d')!;
    this.mini = map.getContext('2d')!;
    this.resize();
    this.sync(true);
  }

  resize() {
    const dpr = Math.min(devicePixelRatio, 2),
      c = this.ctx.canvas;
    c.width = innerWidth * dpr;
    c.height = innerHeight * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.prevZoom = 0;
  }

  clear() {
    this.renderer.toneMapping = T.NoToneMapping;
    this.renderer.toneMappingExposure = 1;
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
    const side = u.team === this.team ? 0 : 1;
    if (u.kind === 'hero') {
      actor = new Actor(u.hero, true, heroTint[u.hero]);
      root = actor.root;
      root.scale.setScalar(heroes[u.hero].kit === 'archer' ? 1.94 : 1.91);
      actor.mixer.update(0.1 * u.id);
    } else if (u.kind === 'monster' && u.monsterKind) {
      const key = 'monster:' + u.monsterKind + ':' + u.monsterElement;
      if (!this.templates.has(key))
        this.templates.set(key, monster(u.monsterKind, u.monsterElement));
      root = this.templates.get(key)!.clone();
    } else {
      const key = u.kind + side + u.troop + u.tier;
      if (!this.templates.has(key))
        this.templates.set(
          key,
          u.kind === 'inhibitor'
            ? inhibitor(side)
            : u.structure
              ? building(side, u.kind === 'core', u.tier)
              : minion(side, u.troop),
        );
      root = this.templates.get(key)!.clone();
    }
    const shadow = this.shadow.clone();
    if (!actor) root.rotation.order = 'YXZ';
    if (actor) {
      const circle = this.circles[u === this.player ? 0 : side + 1].clone();
      // Keep the team identifier legible through ground fog and blizzards.
      circle.renderOrder = 7;
      circle.position.x = 0.07;
      circle.position.z = 0.028;
      shadow.add(circle);
    }
    shadow.scale.setScalar(
      u.kind === 'core'
        ? 2.6
        : u.kind === 'monster'
          ? u.monsterKind && monsters[u.monsterKind].epic
            ? 2.4
            : u.monsterKind && monsters[u.monsterKind].large
              ? 1.45
              : 0.85
          : u.kind === 'inhibitor'
            ? 1.9
            : u.structure
              ? 2.2
              : u.kind === 'hero'
                ? 1.27
                : u.siege
                  ? 1.3
                  : 0.75,
    );
    this.scene.add(root, shadow);
    root.rotation.y = Math.atan2(u.dx, u.dz);
    return {
      root,
      actor,
      bar: actor ? new HeroBar() : undefined,
      trail:
        actor && (u.hero === 'masamune' || u.hero === 'connie' || u.hero === 'leif')
          ? new DashTrail()
          : undefined,
      shadow,
      prev: point(u),
      attack: -100,
      moving: false,
      shown: false,
      step: u.id,
    };
  }

  sync(init = false) {
    const g = this.game;
    for (const [id, v] of this.visuals)
      if (!g.get(id)) {
        this.scene.remove(v.root, v.shadow);
        v.actor?.dispose();
        this.visuals.delete(id);
      }
    this.seen.clear();
    for (const u of g.units) {
      if (!this.visuals.has(u.id)) this.visuals.set(u.id, this.create(u));
      const v = this.visuals.get(u.id)!;
      v.moving = (v.prev.x - u.x) ** 2 + (v.prev.z - u.z) ** 2 > 16;
      v.prev = point(u);
      const show = !this.player || g.visible(this.team, u);
      v.bar?.update(u.hp, g.tick, show && v.shown && u.alive && !init);
      v.trail?.update(u, g.tick, show && v.shown && !init);
      if (show) this.seen.add(u.id);
      if (
        init ||
        !v.shown ||
        Math.abs(v.root.position.x * 100 - u.x) + Math.abs(v.root.position.z * 100 - u.z) > 1200
      )
        v.root.position.set(u.x / 100, 0, u.z / 100);
      v.shown =
        show && (u.alive || (u.kind === 'hero' && u.respawn > 0 && g.tick - u.lastHit < 48));
    }
    // A multiplayer worker keeps ticking even when background tabs stop drawing.
    this.effects = capture(this.effects, g, this.player, this.seen);
    if (this.player && g.tick - this.lastFog >= 4) this.updateFog();
    if (!this.player && init) {
      // The same texture can still contain the previous match's fog.
      const ctx = this.mist.getContext('2d')!;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, this.mist.width, this.mist.height);
      this.fog.needsUpdate = true;
    }
    return { events: this.effects, center: this.center };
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

    const reveal = (wx: number, wz: number, radius: number) => {
      const x = c.width / 2 + (wx * s) / 100,
        y = c.width / 2 + (wz * s) / 100,
        r = (s * radius) / 100;
      const grad = ctx.createRadialGradient(x, y, r * 0.65, x, y, r * 1.12);
      grad.addColorStop(0, 'black');
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4);
    };

    for (const u of this.game.units) {
      if (u.team !== this.team || !u.alive) continue;
      reveal(u.x, u.z, vision(u));
    }
    for (const z of this.game.zones) {
      if ((z.kind === 'vision' || z.kind === 'shrine') && z.team === this.team)
        reveal(z.x, z.z, z.radius);
    }
    for (const m of this.game.missiles) {
      if (m.kind === 'hawk' && m.team === this.team) reveal(m.head.x, m.head.z, m.radius);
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
  zoomBy(delta: number) {
    this.targetZoom = clamp(this.targetZoom + delta, 36, 15);
  }
  moveMark(p: Point) {
    this.click = p;
    this.pulse = 0;
  }
  pointer(x: number, y: number) {
    if (!this.player) return;
    this.cursor = this.world(x, y);
    this.hover = -1;
    let min = Infinity;
    for (const u of this.game.units) {
      if (!u.alive || u.stasis || u.team === this.team || !this.seen.has(u.id)) continue;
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
  private text(str: string, x: number, y: number, size: number, color: string, bold = false) {
    const ctx = this.ctx;
    ctx.font = bold ? `${size}px "Lilita One", Manrope` : `700 ${size}px Manrope`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#04121ced';
    ctx.lineWidth = bold ? 4 : 3;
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

  private label(u: Unit, now: number, dt = 0) {
    // Fallen inhibitor / nexus turret respawn timer badge
    if (!u.alive) {
      if (
        (u.kind === 'inhibitor' || (u.kind === 'tower' && u.tier === 4)) &&
        u.respawnStructure > 0
      ) {
        const { x, y } = this.project(u, 1.5);
        if (x > -60 && x < innerWidth + 60 && y > -30 && y < innerHeight + 40) {
          const sec = Math.ceil(u.respawnStructure / HZ);
          const m = Math.floor(sec / 60),
            s = String(sec % 60).padStart(2, '0');
          this.text(`${u.idLabel} ${m}:${s}`, x, y, 11, '#a9c9d8');
        }
      }
      return;
    }
    const unit = this.visuals.get(u.id)!;
    if (!unit.root.visible) return;
    const { x, y } = this.project(
        { x: unit.root.position.x * 100, z: unit.root.position.z * 100 },
        labelHeight(u),
      ),
      ctx = this.ctx;
    if (x < -75 || x > innerWidth + 75 || y < -30 || y > innerHeight + 60) return;

    const mine = u === this.player,
      friendly = u.team === this.team,
      neutral = u.kind === 'monster',
      hero = u.kind === 'hero';
    const isEpic = neutral && !!u.monsterKind && !!monsters[u.monsterKind].epic;
    const isLargeM = neutral && !!u.monsterKind && monsters[u.monsterKind].large;
    const color = neutral
      ? isEpic
        ? '#ffbe4f'
        : '#e6a543'
      : mine
        ? self
        : friendly
          ? ally
          : enemy;
    const size = Math.min(1.28, Math.max(0.76, this.scale / 34));
    const w =
        (neutral
          ? isEpic
            ? 122
            : isLargeM
              ? 68
              : 32
          : u.kind === 'minion'
            ? u.siege
              ? 48
              : 29
            : u.kind === 'core'
              ? 114
              : u.kind === 'inhibitor'
                ? 82
                : 78) * size,
      h = (neutral ? (isEpic ? 8 : isLargeM ? 5 : 3) : u.kind === 'minion' ? 3 : 6) * size;
    const left = Math.floor(x - w * 0.5);
    let top = Math.floor(y);
    if (unit.bar) {
      // Place the nearest heroes first. Let labels settle back to their
      // anchors after a scrum instead of snapping down over the other names.
      const bar = unit.bar;
      const decay = this.reducedMotion.matches ? 0 : Math.exp(-17 * dt);
      top -= Math.floor(bar.lift * decay);
      for (const row of this.labelRows) {
        if (Math.abs(row.x - x) < w + 21 && Math.abs(row.top - top) < row.gap)
          top = row.top - row.gap;
      }
      if (y >= 20) top = Math.max(20, top);
      else top = Math.floor(y);
      bar.lift = Math.floor(y) - top;
      this.labelRows.push({ x, top, gap: mine ? 51 : Math.ceil(21 + 14 * size) });
      this.labelRows.sort((a, b) => b.top - a.top);
    }

    const hasRes = hero && heroes[u.hero].resource !== 'none';
    ctx.fillStyle = '#030e19';
    ctx.fillRect(left - 1, top - 1, w + 2, h + (hasRes ? 5 : 2));
    ctx.fillStyle = '#3a2835';
    ctx.fillRect(left, top, w, h);
    if (unit.bar && !this.reducedMotion.matches) {
      const trail = unit.bar.trail(now);
      if (trail > u.hp) {
        ctx.fillStyle = '#ffe9a5';
        ctx.fillRect(left, top, w * sat(trail / u.max), h);
      }
    }
    ctx.fillStyle = color;
    ctx.fillRect(left, top, (w * u.hp) / u.max, h);

    // Outer Turret Plating dividers (5 segments until 14:00)
    if (u.kind === 'tower' && u.tier === 1 && u.plates > 0 && this.game.tick < PLATING_END_TICK) {
      ctx.fillStyle = '#ffdf78';
      for (let p = 1; p < 5; p++) {
        ctx.fillRect(left + (w * p) / 5, top - 1, 1.5, h + 2);
      }
    }

    if (neutral && (isLargeM || this.hover === u.id)) {
      // Exact LoL Smite execute marker on Large & Epic monster health bars!
      if (this.player) {
        const sDmg = smiteDamage(this.player, this.game.tick);
        const smiteX = Math.min(w, (w * sDmg) / u.max);
        if (u.hp <= sDmg) {
          ctx.fillStyle = '#fff08a';
          ctx.fillRect(left, top, (w * u.hp) / u.max, h);
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(left + smiteX - 1, top - 1, 2, h + 2);
      }
      if (u.patience < 100 || u.resetting) {
        ctx.fillStyle = '#07141f';
        ctx.fillRect(left, top + h + 2, w, 3);
        ctx.fillStyle = u.resetting ? '#ff6454' : '#ffe680';
        ctx.fillRect(left, top + h + 2, (w * u.patience) / 100, 3);
      }
      if (isEpic || this.hover === u.id) {
        this.text(
          `${u.idLabel}  ·  ${u.hp} / ${u.max}`,
          x,
          top - 6,
          isEpic ? 12 : 11,
          isEpic ? '#ffe694' : gold,
        );
      }
    }

    if (this.player && !friendly && u.kind === 'minion') {
      const damage = this.game.lastHitDamage(this.player, u);
      const window = Math.min(w, (w * damage) / u.max);
      if ((w * u.hp) / u.max <= window) {
        ctx.fillStyle = gold;
        ctx.fillRect(left, top, (w * u.hp) / u.max, h);
      }
      ctx.fillStyle = '#fff0ac';
      ctx.fillRect(left + window - 1, top - 1, 1, h + 2);
      if (this.hover === u.id)
        this.text(troops[u.troop].name + '  ·  ' + u.troopGold + 'g', x, top - 7, 12, gold);
    }

    if (hero) {
      ctx.fillStyle = '#ffffff4a';
      ctx.fillRect(left, top, (w * u.hp) / u.max, 1);
      if (hasRes) {
        const res = heroes[u.hero].resource;
        ctx.fillStyle = res === 'energy' ? '#3a2d08' : '#092b44';
        ctx.fillRect(left, top + h + 1, w, 2);
        ctx.fillStyle = res === 'energy' ? '#ffd94a' : '#40aaff';
        ctx.fillRect(left, top + h + 1, (w * u.mana) / Math.max(1, u.resourceMax), 2);
      }
      // Classic LoL 100-HP & 1000-HP tick notches on champion HP bar
      for (let i = 100; i < u.max; i += 100) {
        ctx.fillStyle = i % 1000 === 0 ? '#030c14cc' : '#09203266';
        ctx.fillRect(left + (i * w) / u.max, top, i % 1000 === 0 ? 1.5 : 1, h);
      }
      const totalShield = u.totalShield;
      if (totalShield > 0) {
        ctx.fillStyle = '#f5f5cf';
        ctx.fillRect(left, top - 3, Math.min(w, (w * totalShield) / u.max), 2);
      }

      ctx.fillStyle = '#081b24';
      ctx.fillRect(left - 17, top - 4, 17, 17);
      this.text(String(u.level), left - 9, top + 8, 10, gold);

      const statusText = u.stasis
        ? 'Stasis'
        : u.unstoppable
          ? 'Unstoppable'
          : u.stun
            ? 'Stunned'
            : u.charm
              ? 'Charmed'
              : u.root
                ? 'Rooted'
                : u.silence
                  ? 'Silenced'
                  : u.recall
                    ? 'Recalling'
                    : u.invis
                      ? 'Invisible'
                      : u.name;
      this.text(
        statusText,
        x,
        top - 6,
        Math.round(12 * size),
        u.stun || u.charm || u.root || u.silence ? '#ff9f84' : mine ? '#fcf6c9' : '#ffffff',
      );

      if (mine) {
        if (u.winding !== -1 || u.casting) {
          const span = Math.max(1, u.releaseAt - u.attackAt);
          const fraction = Math.min(1, (now - u.attackAt) / span);
          ctx.fillStyle = '#041421';
          ctx.fillRect(left - 1, top + h + 5, w + 2, 4);
          ctx.fillStyle = u.casting ? '#a0edff' : gold;
          ctx.fillRect(left, top + h + 6, w * fraction, 2);
        }
        const y0 = top - 29 + Math.sin(this.time * 4) * 2;
        ctx.fillStyle = gold;
        ctx.beginPath();
        ctx.moveTo(x - 6, y0 - 5);
        ctx.lineTo(x + 6, y0 - 5);
        ctx.lineTo(x, y0 + 1);
        ctx.fill();
      }
    } else if (this.player && !friendly && u.structure && this.game.locked(u)) {
      this.text('Invulnerable', x, y - 6, 11, gold);
    }
  }

  private preview() {
    const p = this.player;
    if (!p?.alive) return;
    const target = this.seen.has(this.hover) ? this.game.get(this.hover) : undefined;
    if (target) {
      this.ring(target, target.radius / 100 + 0.34, '#ff664c', '#ff352123', 2.4);
      if (target.kind === 'tower')
        this.ring(
          target,
          (target.range + target.radius + p.radius) / 100,
          '#ff8068cc',
          '#fc3e350c',
        );
    }
    if (this.range) this.ring(p, (p.effectiveRange + p.radius) / 100, ally + 'bb', ally + '12');
    if (this.aim < 0) return;
    const s = heroes[p.hero].skills[this.aim],
      ctx = this.ctx,
      from = this.project(p);
    const shape = p.aimShape(this.aim, this.game.tick);
    const tint = p.canCast(this.aim, this.game.tick) ? '#80fff1' : '#ff7760';
    if (shape === 'self' && p.isRecastReady(this.aim, this.game.tick)) return;
    const hawk = p.hero === 'fee' && this.aim === 2;
    const rawRange =
      p.hero === 'connie' && (this.aim === 2 || this.aim === 3)
        ? p.effectiveRange
        : p.hero === 'bolton' && this.aim === 0 && p.qChargeAt >= 0
          ? p.boltonQRange(this.game.tick)
          : s.range;
    const maxR = rawRange >= 9000 ? 2200 : rawRange;
    const dashR = p.hero === 'masamune' && this.aim === 3 ? MASAMUNE_R2_RANGE : maxR;
    const leifE = p.hero === 'leif' && this.aim === 2;
    const to =
      shape === 'dash'
        ? leifE
          ? towards(p, this.cursor, dashR, true)
          : clearTrees(
              towards(p, this.cursor, dashR, p.hero === 'masamune' && this.aim === 3),
              p.team,
            )
        : hawk
          ? this.cursor
          : towards(p, this.cursor, maxR, shape === 'line' || shape === 'cone');
    if (shape === 'target' || shape === 'circle') this.ring(p, maxR / 100, tint + 'a8');
    if (hawk) {
      const end = this.project(to);
      this.line(from.x, from.y, end.x, end.y, 1.5, tint);
    }
    guide(ctx, from, this.scale, p, to, hawk ? 'circle' : shape, s.radius, tint, p, this.time);
  }

  private telegraph(u: Unit, now: number) {
    if (!u.casting) return;
    const { index, a, b, targetId } = u.casting;
    const skill = heroes[u.hero].skills[index];
    const castMs = u.casting.castMs ?? skill.castMs;
    const t = sat((now - u.attackAt) / Math.max(1, Math.round(castMs / STEP)));
    const color = u.team !== this.team ? '#ff806a' : '#94f9ff';
    const target = this.seen.has(targetId) ? this.game.get(targetId) : undefined;
    const to = target ?? b;
    const hawk = u.hero === 'fee' && index === 2;
    const leifE = u.hero === 'leif' && index === 2;
    const end =
      skill.shape === 'line' && !hawk
        ? towards(a, to, Math.min(1450, u.casting.range ?? skill.range))
        : leifE
          ? towards(a, to, skill.range, true)
          : to;
    this.ctx.globalAlpha = u === this.player ? 1 : u.team === this.team ? 0.54 : 0.86;
    guide(
      this.ctx,
      this.project(a),
      this.scale,
      a,
      end,
      hawk ? 'circle' : skill.shape,
      skill.radius,
      color,
      u,
      this.time,
      t,
    );
    this.ctx.globalAlpha = 1;
    if (u.hero === 'lancelot' && index === 3) judgment(this.magic, world(to), 6 * (1 - t ** 4), t);
  }

  private inView = (p: Vec, r: number) =>
    Math.abs(p.x - this.center.x / 100) < innerWidth / (2 * this.scale) + r &&
    Math.abs(p.z - this.center.z / 100) < this.zoom * 0.625 + r;

  private spells(now: number) {
    const f = this.magic;
    const g = this.game;
    const p = this.player;
    const marked = p && g.get(p.markTarget);
    if (p && marked?.alive && p.markUntil > g.tick && this.seen.has(marked.id))
      mark(f, marked, now / HZ);
    for (const m of g.missiles) {
      if (!this.inView(world(m.head), 8)) continue;
      if (p && m.team !== this.team && !g.hasVision(this.team, m.head)) continue;
      projectile(f, m, now, now - g.tick, m.team !== this.team);
    }
    for (const e of this.effects) {
      const t = phase(e, now);
      if (t >= 1) continue;
      const moving = e.kind === 'attack' && this.seen.has(e.to) ? g.get(e.to) : undefined;
      const target = world(moving ?? e.b);
      if (!this.inView(target, 10) && !this.inView(world(e.a), 6)) continue;
      impact(f, e, t, now, target);
    }
    if (this.click && this.pulse < 0.53) {
      const t = this.pulse / 0.53,
        pos = world(this.click),
        r = 1.07 - 0.87 * t;
      f.ink.band(pos, r, 0.085, mint, 1 - t);
      f.pool(pos, r * 1.38, mint, 0.44 * (1 - t));
      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2;
        const point = { x: pos.x + Math.cos(angle) * r, y: 0.16, z: pos.z + Math.sin(angle) * r };
        f.star(point, 0.28, mint, 1 - t);
      }
    }
    f.finish(now / HZ);
  }

  private combatText(now: number) {
    const ctx = this.ctx;
    const places: { x: number; y: number }[] = [];
    const pixel = clamp(this.scale / 34, 1.24, 0.86);
    const reduced = this.reducedMotion.matches;
    for (const e of this.effects) {
      const t = phase(e, now);
      if (t >= 1) continue;
      const mine = e.to === this.player?.id;
      const damage = e.kind === 'hit';
      if (damage && !mine && e.from !== this.player?.id) continue;
      const heal = e.kind === 'heal' && e.value > 0;
      if (!damage && !heal && e.kind !== 'gold' && e.kind !== 'plate') continue;
      const b = this.project(e.b, 1);
      if (b.x < -60 || b.y < -10 || b.x > innerWidth + 60 || b.y > innerHeight + 115) continue;
      const tint = heal
        ? '#8bffba'
        : !damage
          ? gold
          : e.dmgType === 'true'
            ? '#ffffff'
            : e.dmgType === 'magic'
              ? '#dfb4ff'
              : mine
                ? '#ff907d'
                : '#ffd072';
      const value = heal
        ? '+' + e.value
        : e.kind === 'gold'
          ? '+' + e.value + 'g'
          : e.kind === 'plate'
            ? 'Plate Broken!'
            : String(e.value) + (e.crit ? '!' : '');
      const emphasis = e.crit || e.value > 190;
      const pop = reduced ? 0 : (emphasis ? 0.34 : 0.19) * (1 - sat(t * 3.9)) ** 2;
      const size = (e.crit ? 21 : emphasis ? 18 : damage ? 14 : 15) * pixel * (1 + pop);
      const drift = reduced ? 0 : Math.sin(t * Math.PI * 0.67);
      const x = b.x + (mine ? -1 : 1) * (damage ? 33 + drift * 19 : 0) * pixel;
      let y = b.y - pixel * (17 + (reduced ? 0 : t * 29 + drift * 7));
      for (const box of places)
        if (Math.abs(box.x - x) < 42 * pixel && Math.abs(box.y - y) < size + 1)
          y = box.y - size - 1;
      places.push({ x, y });
      places.sort((a, b) => b.y - a.y);
      ctx.globalAlpha = sat((1 - t) * 3.1);
      this.text(value, x, y, Math.round(size), tint, emphasis);
    }
    ctx.globalAlpha = 1;
  }

  draw(dt: number, fraction = 0, subject?: Point) {
    const now = this.game.tick + Math.min(1, fraction);
    this.time += dt;
    this.pulse += dt;
    this.worldMap.update(this.time);
    const p = this.player;
    const targetPoint = p ?? subject;
    if (this.follow && targetPoint) {
      const a =
        Math.abs(targetPoint.x - this.center.x) + Math.abs(targetPoint.z - this.center.z) > 1700
          ? 1
          : 1 - Math.exp(-12 * dt);
      this.center.x += (targetPoint.x - this.center.x) * a;
      this.center.z += (targetPoint.z - this.center.z) * a;
    }
    const gap = this.targetZoom - this.zoom;
    if (gap !== 0 && dt > 0) {
      this.zoom =
        this.reducedMotion.matches || Math.abs(gap) < 0.01
          ? this.targetZoom
          : this.zoom + gap * (1 - Math.exp(-19 * dt));
    }
    if (this.prevZoom !== this.zoom) {
      this.prevZoom = this.zoom;
      this.scale = innerHeight / this.zoom;
      this.camera.left = -innerWidth / (2 * this.scale);
      this.camera.right = -this.camera.left;
      this.camera.top = this.zoom / 2;
      this.camera.bottom = -this.camera.top;
      this.camera.updateProjectionMatrix();
      const extent = Math.ceil(Math.hypot(this.camera.right, this.zoom / 1.6) + 5);
      const shadow = this.sun.shadow.camera;
      shadow.left = shadow.bottom = -extent;
      shadow.right = shadow.top = extent;
      shadow.updateProjectionMatrix();
    }
    const x = this.center.x / 100,
      z = this.center.z / 100;
    this.camera.position.set(x, 80, z + 60);
    this.camera.lookAt(x, 0, z);
    const target = this.sun.target.position.set(x, 0, z);
    // Keep the light anchored to its own texel grid when following a unit.
    const texel = (2 * this.sun.shadow.camera.right) / this.sun.shadow.mapSize.x;
    for (const axis of [this.lightRight, this.lightUp]) {
      const distance = axis.dot(target);
      target.addScaledVector(axis, Math.round(distance / texel) * texel - distance);
    }
    this.sun.position.copy(target).addScaledVector(this.lightDirection, 100);
    const ctx = this.ctx;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    this.magic.begin(this.reducedMotion.matches);
    fields(this.magic, this.game, p, now, this.inView);

    for (const u of this.game.units) {
      const v = this.visuals.get(u.id)!,
        m = v.root;
      m.visible = v.shadow.visible = false;
      if (!v.shown) continue;
      if (u.casting) this.telegraph(u, now);
      const { x: sx, y: sy } = this.project(u);
      const margin = (u.structure || u.kind === 'monster' ? 10 : 5) * this.scale;
      if (sx < -margin || sy < -margin || sx > innerWidth + margin || sy > innerHeight + margin) {
        m.position.set(u.x / 100, 0, u.z / 100);
        v.shadow.position.set(m.position.x, 0.04, m.position.z);
        continue;
      }
      m.visible = true;
      v.shadow.visible = u.alive;
      if (u.structure) {
        const gem = m.getObjectByName('gem')!,
          orbit = m.getObjectByName('orbit')!;
        gem.rotation.y = this.time * 0.76;
        gem.position.y = orbit.position.y + 0.14 * Math.sin(this.time * 2 + u.id);
        orbit.rotation.set(0.44, this.time * 0.54, 0.16, 'YXZ');
        const loc = this.project(u, gem.position.y * m.scale.y);
        if (
          p &&
          u.kind === 'tower' &&
          p.team !== u.team &&
          Math.hypot(p.x - u.x, p.z - u.z) < u.range + u.radius + 320
        ) {
          const danger = u.targeting(p);
          this.ring(
            u,
            (u.range + u.radius + p.radius) / 100,
            danger ? '#ff5149' : enemy + '99',
            danger ? '#ff3d3222' : enemy + '0c',
            danger ? 2.7 : 1.6,
          );
          if (danger) {
            towerLock(this.magic, world(u, gem.position.y * m.scale.y), world(p), now);
          }
        }
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.35;
        this.halo(
          loc.x,
          loc.y,
          this.scale * m.scale.y * 1.26,
          teamColors[u.team === this.team ? 0 : 1],
        );
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      } else {
        const a = 1 - Math.exp(-25 * dt);
        m.position.x += (u.x / 100 - m.position.x) * a;
        m.position.z += (u.z / 100 - m.position.z) * a;
        if (u.eSpinTicks > 0) {
          m.rotation.y += dt * 22; // Garen Judgment rapid spin!
        } else if (u.dx || u.dz) {
          const delta = Math.atan2(u.dx, u.dz) - m.rotation.y;
          m.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-17 * dt));
        }
        const acting = now < u.recoverAt;
        const before = now < u.releaseAt;
        const phase = before
          ? (now - u.attackAt) / Math.max(1, u.releaseAt - u.attackAt)
          : (now - u.releaseAt) / Math.max(1, u.recoverAt - u.releaseAt);
        m.position.y = 0;
        if (v.actor) {
          v.actor.illuminate(u, now, this.reducedMotion.matches);
          v.trail?.draw(this.magic, m.position, now);
          if (!u.alive) v.actor.play('die', 1.25);
          else if (u.stasis > 0) v.actor.mixer.update(0);
          else if (acting && (before || !v.moving)) {
            const contact = heroes[u.hero].contact;
            v.actor.strike(
              before ? phase * contact : contact + phase * (1 - contact),
              v.attack !== u.attackAt,
            );
          } else if (v.moving) v.actor.move(u.moveSpeed);
          else v.actor.play('idle');
          if (u.stasis === 0) v.actor.mixer.update(dt);
          v.attack = u.attackAt;
          if (u.alive)
            enchant(
              this.magic,
              u,
              { x: m.position.x, y: 0.12, z: m.position.z },
              now,
              m.rotation.y,
            );
        } else {
          if (v.moving) v.step += (dt * u.moveSpeed) / (u.troop === 'siege' ? 47 : 29);
          const windup = acting && before ? Math.sin(Math.PI * phase) : 0;
          const hit = acting ? (before ? Math.max(0, phase * 5 - 4) : (1 - phase) ** 2) : 0;
          pose(m, u, v.step, v.moving, this.time, windup, hit);
        }
      }
      v.shadow.position.set(m.position.x - 0.09, 0.065, m.position.z + 0.04);
    }

    this.spells(now);
    this.renderer.render(this.scene, this.camera);
    if (p && p.hp < p.max * 0.42) {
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
    this.combatText(now);
    for (const u of this.game.units) if (u.kind !== 'hero') this.label(u, now);
    this.labelRows.length = 0;
    const labels = this.game.heroes.filter((u) => u.alive && this.visuals.get(u.id)!.root.visible);
    const depth = (u: Unit) => {
      const v = this.visuals.get(u.id)!;
      return v.root.position.z - v.bar!.lift * 0.008;
    };
    labels.sort((a, b) => depth(b) - depth(a));
    for (const u of labels) this.label(u, now, dt);
    this.chart.draw(
      this.mini,
      this.game,
      p,
      this.seen,
      this.mist,
      this.center,
      (innerWidth / this.scale) * 50,
      this.zoom * 62.5,
    );
  }
}
