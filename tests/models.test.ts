import { expect, it } from 'vitest';
import * as T from 'three';
import { campDefs, DRAKE_CYCLE, monsters, type MonsterKind } from '../src/game/jungle';
import {
  bases,
  findPath,
  fountains,
  inWall,
  LIMIT,
  nexusTurrets,
  pt,
  riverBank,
  routePoint,
  wallBlocks,
  walls,
} from '../src/game/map';
import { troops, type Troop } from '../src/game/units';
import { monster } from '../src/render/wildlife';
import { minion } from '../src/render/troops';
import { building, inhibitor } from '../src/render/structures';
import { landmarks } from '../src/render/landmarks';
import { Scenery } from '../src/render/forest';
import {
  baseCourtyardPolygon,
  inBaseCourtyard,
  nearSite,
  rockBluffs,
  sites,
  standards,
  woodland,
} from '../src/render/woodland';
import { randomSource } from '../src/render/pattern';

function checkGeometry(root: T.Object3D) {
  let count = 0;
  root.traverse((part) => {
    if (!(part instanceof T.Mesh)) return;
    const { position, normal, color, finish } = part.geometry.attributes;
    expect(position.count).toBeGreaterThan(0);
    expect(position.count % 3).toBe(0);
    for (const attribute of [position, normal, color, finish]) {
      expect(attribute.count).toBe(position.count);
      expect(attribute.array.every(Number.isFinite)).toBe(true);
    }
    count++;
  });
  expect(count).toBeGreaterThan(0);
}

it('builds every troop, camp and elemental variant with complete geometry and paint data', () => {
  for (const team of [0, 1]) {
    for (const kind of Object.keys(troops) as Troop[]) checkGeometry(minion(team, kind));
  }
  for (const kind of Object.keys(monsters) as MonsterKind[]) checkGeometry(monster(kind));
  for (const element of DRAKE_CYCLE) checkGeometry(monster('drake', element));
});

it('gives every building its own moving crystal and orbit while sharing geometry across clones', () => {
  for (const team of [0, 1]) {
    const templates = [
      inhibitor(team),
      building(team, true),
      ...[1, 2, 3, 4].map((tier) => building(team, false, tier)),
    ];
    for (const template of templates) {
      checkGeometry(template);
      const clone = template.clone();
      for (const name of ['gem', 'orbit']) {
        const part = clone.getObjectByName(name) as T.Mesh;
        const original = template.getObjectByName(name) as T.Mesh;
        expect(part.geometry).toBe(original.geometry);
        const start = original.position.y;
        part.position.y++;
        expect(original.position.y).toBe(start);
      }
    }
  }
});

it('keeps neutral landmarks fixed when team colors switch sides', () => {
  const { land, factions } = landmarks();
  checkGeometry(land);
  const camps = campDefs
    .filter((c) => c.type !== 'scuttle')
    .map((c) => new T.Vector3(c.x / 100, 0, c.z / 100));
  for (const angle of [0, Math.PI]) {
    factions.rotation.y = angle;
    const locations = land.children
      .filter((obj) => obj !== factions)
      .map((obj) => obj.getWorldPosition(new T.Vector3()));
    expect(locations).toEqual(expect.arrayContaining(camps));
  }
});

it('batches nearby trees but culls a distant stand separately', () => {
  const batch = new Scenery(randomSource(5));
  for (const x of [2, 3, 75]) batch.place('fir', '#ffffff', x, 1, 5, 0);
  const root = batch.build(new T.MeshLambertMaterial());
  const camera = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
  camera.position.set(0, 15, 8);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const frustum = new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  const visible = root.children.filter((obj) => frustum.intersectsObject(obj));
  expect(visible).toHaveLength(1);
  expect((visible[0] as T.InstancedMesh).count).toBe(2);
});

it('regrows the same forest inside blocked ground and keeps objectives and paved bases clear', () => {
  const trees = woodland();
  expect(trees).toEqual(woodland());
  expect(trees.some((t) => t.species === 'oak')).toBe(true);
  expect(trees.every((t) => !nearSite(t.x, t.z, t.crown, t.height))).toBe(true);
  const inside = trees.filter((t) => Math.max(Math.abs(t.x), Math.abs(t.z)) <= LIMIT / 100);
  const distance = (t: { x: number; z: number }, p: { x: number; z: number }) =>
    Math.hypot(t.x - p.x / 100, t.z - p.z / 100);
  const cliffs = walls.filter((w) => w.kind === 'cliff');
  const wallDist = (t: { x: number; z: number }, w: (typeof cliffs)[number]) => {
    let best = Infinity;
    for (let i = 1; i < w.pts.length; i++) {
      const ax = w.pts[i - 1].x / 100,
        az = w.pts[i - 1].z / 100;
      const bx = w.pts[i].x / 100,
        bz = w.pts[i].z / 100;
      const dx = bx - ax,
        dz = bz - az;
      const len2 = dx * dx + dz * dz;
      const u = len2 ? Math.max(0, Math.min(1, ((t.x - ax) * dx + (t.z - az) * dz) / len2)) : 0;
      best = Math.min(best, Math.hypot(t.x - (ax + u * dx), t.z - (az + u * dz)));
    }
    return best;
  };
  for (const w of cliffs) {
    const stand = inside.filter((t) => wallDist(t, w) <= w.r / 100);
    const len = w.pts
      .slice(1)
      .reduce((acc, p, i) => acc + Math.hypot(p.x - w.pts[i].x, p.z - w.pts[i].z) / 100, 0);
    expect(stand.length, w.id).toBeGreaterThanOrEqual(Math.max(4, Math.floor(len * 0.75)));
    for (const t of stand) {
      const tip = { x: t.x, z: t.z - t.height * 0.75 };
      expect(wallDist(tip, w)).toBeLessThan(w.r / 100 + 1);
    }
    // No jungle cliff wall may protrude into the river channel.
    for (const p of w.pts) {
      const px = p.x / 100,
        pz = p.z / 100;
      if (Math.abs(pz) <= 50) {
        const perp = Math.abs(px - riverBank(pz)) * Math.SQRT1_2;
        expect(perp - w.r / 100, `${w.id} near river`).toBeGreaterThanOrEqual(5.0);
      }
    }
  }
  expect(inside.every((t) => inWall({ x: t.x * 100, z: t.z * 100 }))).toBe(true);
  const bluffs = rockBluffs();
  const stonework = walls.filter((w) => w.kind === 'rampart' || w.kind === 'alcove');
  for (const t of trees) {
    for (const c of bluffs) {
      expect(Math.hypot(t.x - c.x, t.z - c.z)).toBeGreaterThanOrEqual(c.radius + t.canopy);
    }
    for (const w of stonework) {
      expect(wallDist(t, w)).toBeGreaterThanOrEqual((w.r / 100) * 1.1 + t.canopy);
    }
  }
  for (const t of trees) {
    expect(inBaseCourtyard(t.x, t.z)).toBe(false);
    expect(bases.every((b) => distance(t, b) > 15.8)).toBe(true);
    expect(fountains.every((f) => distance(t, f) > 6.3)).toBe(true);
    expect(
      campDefs.every(
        (c) =>
          c.type === 'scuttle' || distance(t, c) >= (c.epic ? 5.2 : c.buff ? 3.2 : 2.52) + t.crown,
      ),
    ).toBe(true);
  }
});

it('matches both base courtyard footprints to the ramparts, inhibitors, T3 turrets, and outer landmarks', () => {
  const bluePoly = baseCourtyardPolygon(0);
  const redPoly = baseCourtyardPolygon(1);
  expect(redPoly).toEqual(bluePoly.map(([x, z]) => [-x, -z]));
  for (const team of [0, 1]) {
    expect(inBaseCourtyard(bases[team].x / 100, bases[team].z / 100)).toBe(true);
    expect(inBaseCourtyard(fountains[team].x / 100, fountains[team].z / 100)).toBe(true);
    for (const nt of nexusTurrets[team]) {
      expect(inBaseCourtyard(nt.x / 100, nt.z / 100)).toBe(true);
    }
    for (const lane of [0, 1, 2]) {
      const inhib = routePoint(team, lane, 1);
      const t3 = routePoint(team, lane, 2);
      const t2 = routePoint(team, lane, 3);
      expect(inBaseCourtyard(inhib.x / 100, inhib.z / 100)).toBe(true);
      expect(inBaseCourtyard(t3.x / 100, t3.z / 100)).toBe(true);
      expect(inBaseCourtyard(t2.x / 100, t2.z / 100)).toBe(false);
    }
  }
  for (const s of sites) expect(inBaseCourtyard(s.x, s.z)).toBe(false);
  for (const flag of standards.flat()) expect(inBaseCourtyard(flag.x, flag.z)).toBe(false);
});

it('finds unobstructed paths from both bases into Top/Bot Alcoves, Epic Pits, and every jungle camp', () => {
  const targets = [
    pt(-6530, -6530), // Top Alcove pocket
    pt(6530, 6530), // Bot Alcove pocket
    pt(0, 0), // Mid river ford
    ...campDefs.map((c) => pt(c.x, c.z)),
  ];
  for (const team of [0, 1]) {
    const start = bases[team];
    for (const target of targets) {
      const path = findPath(start, target, team);
      expect(path.length).toBeGreaterThan(0);
      let prev = start;
      for (const step of path) {
        expect(wallBlocks(prev, step, team), `team ${team} -> ${target.x},${target.z}`).toBe(false);
        prev = step;
      }
    }
  }
});

it('keeps the entire village and both teams’ standards beyond the playable boundary', () => {
  const { land, factions, turnSails } = landmarks();
  const props = land.children.filter((obj) => sites.some((site) => site.kind === obj.name));
  const flags = factions.children.filter((obj) => obj.name === 'standard');
  expect(props).toHaveLength(sites.length);
  expect(flags).toHaveLength(standards.flat().length);
  for (const side of [0, 1]) {
    factions.rotation.y = side * Math.PI;
    turnSails(side * 2);
    land.updateMatrixWorld();
    for (const prop of [...props, ...flags]) {
      const { min, max } = new T.Box3().setFromObject(prop, true);
      // The camera projects the top of a southern model toward the battlefield.
      const nearest = Math.max(min.x, -max.x, min.z - 0.75 * max.y, -max.z);
      expect(nearest, `${prop.name} at ${prop.position.toArray()}`).toBeGreaterThan(LIMIT / 100);
    }
  }
});

it('turns each mill about its hub and holds its angle while the game clock is paused', () => {
  const { land, turnSails } = landmarks();
  const mills = land.children.filter((o) => o.name === 'mill');
  expect(mills.length).toBeGreaterThan(0);
  const rotors = mills.map((m) => m.getObjectByName('sails')!);
  const origins = rotors.map((r) => r.getWorldPosition(new T.Vector3()));
  turnSails(1);
  const angles = () => rotors.map((r) => r.rotation.z);
  const before = angles();
  turnSails(1);
  expect(angles()).toEqual(before);
  turnSails(2);
  rotors.forEach((r, i) => {
    expect(r.rotation.z).not.toBe(before[i]);
    expect(r.getWorldPosition(new T.Vector3())).toEqual(origins[i]);
  });
});
