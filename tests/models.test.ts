import { expect, it } from 'vitest';
import * as T from 'three';
import { campDefs, DRAKE_CYCLE, monsters, type MonsterKind } from '../src/game/jungle';
import { bases, fountains, groves, LIMIT } from '../src/game/map';
import { troops, type Troop } from '../src/game/units';
import { monster } from '../src/render/wildlife';
import { minion } from '../src/render/troops';
import { building, inhibitor } from '../src/render/structures';
import { landmarks } from '../src/render/landmarks';
import { Scenery } from '../src/render/forest';
import { nearSite, sites, standards, woodland } from '../src/render/woodland';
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
  for (const g of groves) {
    const stand = inside.filter((t) => distance(t, g) <= g.r / 100);
    expect(stand.length).toBeGreaterThan(1);
    for (const t of stand) {
      const tip = { x: t.x, z: t.z - t.height * 0.75 };
      expect(distance(tip, g)).toBeLessThan(g.r / 100 + 1);
    }
  }
  expect(inside.every((t) => groves.some((g) => distance(t, g) < g.r / 100))).toBe(true);
  for (const t of trees) {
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
