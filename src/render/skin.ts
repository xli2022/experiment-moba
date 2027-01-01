import { Box3, Sphere, Triangle, Vector3, type TypedArray } from 'three';
import { Octree } from 'three/addons/math/Octree.js';

type Surface = { position: TypedArray; index: TypedArray };
export type Skin = { joints: TypedArray; weights: TypedArray };
export type FitRequest = { body: Surface & Skin; parts: Surface[] };

// Rejoin UV seams and find connected pieces. A skirt can touch the legs
// underneath it in the bind pose, but needs its own bones when it moves.
function islands({ position, index }: Surface) {
  const seen = new Map<string, number>();
  const parent = new Uint32Array(position.length / 3);
  for (let i = 0; i < parent.length; i++) {
    const key = position.subarray(i * 3, i * 3 + 3).join(',');
    if (!seen.has(key)) seen.set(key, i);
    parent[i] = seen.get(key)!;
  }
  function find(i: number): number {
    return parent[i] === i ? i : (parent[i] = find(parent[i]));
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = find(index[i]);
    parent[find(index[i + 1])] = a;
    parent[find(index[i + 2])] = a;
  }
  return parent.map(find);
}

type Face = Triangle & { offset: number; island: number };

function nearest(vertex: Vector3, faces: Face[]) {
  const point = new Vector3();
  let best = Infinity;
  let match = faces[0];
  for (const face of faces) {
    face.closestPointToPoint(vertex, point);
    const distance = point.distanceToSquared(vertex);
    if (distance < best) {
      best = distance;
      match = face;
    }
  }
  return match;
}

// A majority vote keeps each connected piece on the same layer of the rig.
// Where the exports split parts differently, fall back to the local surface.
function matchSurface(part: Surface, tree: Octree, pieces: Map<number, Face[]>) {
  const target = islands(part);
  const votes = new Map<number, Map<number, number>>();
  const matches: Face[] = [];
  const search = new Sphere();
  const candidates: Face[] = [];
  for (let i = 0; i < target.length; i++) {
    search.center.fromArray(part.position, 3 * i);
    candidates.length = 0;
    for (search.radius = 0.005; !candidates.length; search.radius *= 2) {
      if (search.radius > 0.4) throw new Error('Lobby mesh does not match the rig');
      tree.getSphereTriangles(search, candidates);
    }
    const face = nearest(search.center, candidates);
    matches.push(face);
    const id = target[i];
    if (!votes.has(id)) votes.set(id, new Map());
    const counts = votes.get(id)!;
    counts.set(face.island, (counts.get(face.island) ?? 0) + 1);
  }

  const majority = new Map<number, number>();
  for (const [id, counts] of votes) {
    const [winner, count] = [...counts].sort((a, b) => b[1] - a[1])[0];
    const total = [...counts.values()].reduce((a, b) => a + b);
    if (count > total / 2) majority.set(id, winner);
  }
  const projected = new Vector3();
  const islandMaxDist = new Map<number, number>();
  const reprojected = new Map<number, { face: Face; dist: number }>();
  for (let i = 0; i < target.length; i++) {
    const id = target[i];
    const island = majority.get(id);
    if (island === undefined || island === matches[i].island) continue;
    const vertex = search.center.fromArray(part.position, 3 * i);
    const face = nearest(vertex, pieces.get(island)!);
    const dist = face.closestPointToPoint(vertex, projected).distanceTo(vertex);
    reprojected.set(i, { face, dist });
    if (dist > (islandMaxDist.get(id) ?? 0)) islandMaxDist.set(id, dist);
  }
  for (const [i, { face, dist }] of reprojected) {
    // Fee's upper arm, for example, is joined to her torso only in the
    // detailed export and extends far past 0.08m. When an entire connected
    // island stays within 0.08m of its winning layer, keep the whole piece
    // on that layer so inner skirt linings cannot tear onto a nearby leg.
    const limit = (islandMaxDist.get(target[i]) ?? 0) < 0.08 ? 0.08 : 0.05;
    if (dist < limit) matches[i] = face;
  }
  return matches;
}

// Merge fragmented multi-bone sub-strips (such as detached skirt hems) back
// into a much larger nearby rig island that already carries all of their bones.
// Single-bone rigid accessories and separate full garments stay independent so
// armor plates or cloaks never merge into unrelated body layers.
function rigLayers(body: Surface & Skin, raw: Uint32Array) {
  const { position, joints, weights } = body;
  const bones = new Map<number, Set<number>>();
  const boxes = new Map<number, Box3>();
  const counts = new Map<number, number>();
  const vertex = new Vector3();
  for (let i = 0; i < raw.length; i++) {
    const id = raw[i];
    counts.set(id, (counts.get(id) ?? 0) + 1);
    let set = bones.get(id);
    if (!set) {
      set = new Set();
      bones.set(id, set);
      boxes.set(id, new Box3());
    }
    boxes.get(id)!.expandByPoint(vertex.fromArray(position, 3 * i));
    for (let k = 0; k < 4; k++) {
      if (weights[4 * i + k] >= 0.05) set.add(joints[4 * i + k]);
    }
  }
  const order = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!);
  const parent = new Map(order.map((id) => [id, id]));
  const root = (id: number): number => (parent.get(id) === id ? id : root(parent.get(id)!));
  const padded = new Box3();
  for (let i = order.length - 1; i >= 0; i--) {
    const small = order[i];
    const smallBones = bones.get(small)!;
    if (smallBones.size < 2) continue;
    const smallCount = counts.get(small)!;
    const smallBox = boxes.get(small)!;
    let match: number | undefined;
    let bestBones = Infinity;
    for (let j = 0; j < i; j++) {
      const big = order[j];
      if (smallCount * 4 > counts.get(big)!) continue;
      const bigBones = bones.get(big)!;
      if (smallBones.size > bigBones.size || bigBones.size >= bestBones) continue;
      let subset = true;
      for (const bone of smallBones) {
        if (!bigBones.has(bone)) {
          subset = false;
          break;
        }
      }
      if (!subset) continue;
      padded.copy(boxes.get(big)!).expandByScalar(0.02);
      if (padded.intersectsBox(smallBox)) {
        match = big;
        bestBones = bigBones.size;
      }
    }
    if (match !== undefined) parent.set(small, match);
  }
  return raw.map(root);
}

// Both exports use the same bind pose. Interpolate the rig's weights at the
// projected point, keeping the four strongest influences per detailed vertex.
export function fitLobbyModel({ body, parts }: FitRequest): Skin[] {
  const { position, index } = body;
  const source = rigLayers(body, islands(body));
  const tree = new Octree();
  const pieces = new Map<number, Face[]>();
  for (let i = 0; i < index.length; i += 3) {
    const island = source[index[i]];
    const face = Object.assign(new Triangle(), { offset: i, island });
    face.a.fromArray(position, 3 * index[i]);
    face.b.fromArray(position, 3 * index[i + 1]);
    face.c.fromArray(position, 3 * index[i + 2]);
    if (!face.getArea()) continue;
    if (!pieces.has(island)) pieces.set(island, []);
    pieces.get(island)!.push(face);
    tree.addTriangle(face);
  }
  tree.build();

  const vertex = new Vector3();
  const point = new Vector3();
  const bary = new Vector3();
  const influences = new Map<number, number>();
  return parts.map((part) => {
    const faces = matchSurface(part, tree, pieces);
    const joints = new Uint16Array(faces.length * 4);
    const weights = new Float32Array(faces.length * 4);
    for (let i = 0; i < faces.length; i++) {
      const face = faces[i];
      face.closestPointToPoint(vertex.fromArray(part.position, i * 3), point);
      face.getBarycoord(point, bary);
      influences.clear();
      for (let c = 0; c < 3; c++) {
        const base = 4 * index[face.offset + c];
        for (let k = base; k < base + 4; k++) {
          const w = bary.getComponent(c) * body.weights[k];
          if (w <= 0) continue;
          const bone = body.joints[k];
          influences.set(bone, (influences.get(bone) ?? 0) + w);
        }
      }
      const top = [...influences].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = top.reduce((sum, [, w]) => sum + w, 0);
      for (const [k, [bone, weight]] of top.entries()) {
        joints[4 * i + k] = bone;
        weights[4 * i + k] = weight / total;
      }
    }
    return { joints, weights };
  });
}
