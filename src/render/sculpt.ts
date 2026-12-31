import * as T from 'three';
import { detail } from './pattern';

// All surfaces on a rigid part share a draw call. Pigment is interpolated in
// linear light, with separate controls for polished edges and luminous inlays.
export type Point3 = [number, number, number];
export type Paint = string | { color: string; polish: number; emission: number };
export const metal = (color: string): Paint => ({ color, polish: 1, emission: 0 });
export const light = (color: string, emission = 1): Paint => ({ color, polish: 0.35, emission });
export const brass = metal('#d69444');
export const gilt = metal('#ffcf74');
export const steel = metal('#b4d4e2');
export const iron = metal('#445369');
export const teamColors = ['#42deff', '#ff5867'];
export const liveries = [
  { cloth: '#1664cd', velvet: '#142d6b', edge: '#40bcff', gem: '#19deff', spark: '#c4ffff' },
  { cloth: '#cb2044', velvet: '#651734', edge: '#ff6150', gem: '#ff344e', spark: '#fff2b6' },
];
export const tau = 2 * Math.PI;
export const polar = (a: number, r: number, y: number): Point3 => [
  Math.sin(a) * r,
  y,
  Math.cos(a) * r,
];

export const painted = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
painted.onBeforeCompile = (shader) => {
  shader.uniforms.pigment = { value: detail };
  shader.vertexShader =
    'attribute vec2 finish; varying vec2 vFinish; varying vec2 vBrush;\n' +
    shader.vertexShader.replace(
      '#include <color_vertex>',
      '#include <color_vertex>\nvFinish = finish; vBrush = position.xz * 0.36 + position.y * vec2(0.11,0.42);',
    );
  shader.fragmentShader =
    'uniform sampler2D pigment; varying vec2 vBrush; varying vec2 vFinish;\n' +
    shader.fragmentShader
      .replace(
        '#include <metalnessmap_fragment>',
        `
      vec3 textureGrain = texture2D(pigment,vBrush).rgb - 0.5;
      diffuseColor.rgb *= 0.98 + dot(textureGrain,vec3(0.37,0.15,0.083));
      roughnessFactor = mix(roughnessFactor, 0.36 + 0.18 * textureGrain.r, vFinish.x);
      float metalnessFactor = 0.43 * vFinish.x;
      totalEmissiveRadiance = diffuseColor.rgb * vFinish.y;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
      // A sky reflection on the upper bevel and a cool rim on grazing edges.
      float rim = 1.0 - saturate(normal.z);
      vec3 worldN = transformDirectionByInverseViewMatrix(normal, viewMatrix);
      float sky = smoothstep(-0.25, 0.62, worldN.y);
      outgoingLight += vec3(0.05,0.12,0.16) * rim * rim * (0.31+0.4*sky);
      outgoingLight += vFinish.x * (diffuseColor.rgb * (0.07 + 0.4 * sky)
        + vec3(0.55, 0.8, 1.0) * rim * rim * 0.32);
      #include <opaque_fragment>`,
      );
};

const pigments = new Map<string, T.Color>();
const sphere = new T.SphereGeometry(1, 9, 6).toNonIndexed();
const pebble = new T.IcosahedronGeometry(1);
const a = new T.Vector3(),
  b = new T.Vector3(),
  c = new T.Vector3();
const edge = new T.Vector3(),
  face = new T.Vector3(),
  n = new T.Vector3();
type Section = [x: number, y: number, z: number, radius: number, shade?: number];
type Ring = [height: number, radius: number, shade?: number];

export class Sculpt {
  private vertices: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private finish: number[] = [];

  private vertex(paint: Paint, p: T.Vector3, normal: T.Vector3, value: number) {
    const key = typeof paint === 'string' ? paint : paint.color;
    let color = pigments.get(key);
    if (!color) pigments.set(key, (color = new T.Color(key)));
    this.vertices.push(p.x, p.y, p.z);
    this.normals.push(normal.x, normal.y, normal.z);
    this.colors.push(color.r * value, color.g * value, color.b * value);
    if (typeof paint === 'string') this.finish.push(0, 0);
    else this.finish.push(paint.polish, paint.emission);
  }

  triangle(paint: Paint, p: Point3, q: Point3, r: Point3, l = 1, m = l, h = l) {
    a.fromArray(p);
    b.fromArray(q);
    c.fromArray(r);
    face.subVectors(b, a).cross(edge.subVectors(c, a));
    if (face.lengthSq() < 1e-15) return;
    face.normalize();
    this.vertex(paint, a, face, l);
    this.vertex(paint, b, face, m);
    this.vertex(paint, c, face, h);
  }

  // Rounded forms retain some facet definition. The lower half picks up
  // less sky light, even in places where a shadow map can't resolve a crease.
  oval(
    paint: Paint,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    coarse = false,
  ) {
    const points = (coarse ? pebble : sphere).getAttribute('position');
    for (let i = 0; i < points.count; i += 3) {
      a.fromBufferAttribute(points, i);
      b.fromBufferAttribute(points, i + 1);
      c.fromBufferAttribute(points, i + 2);
      face.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
      for (const v of [a, b, c]) {
        n.copy(v).lerp(face, coarse ? 0.88 : 0.32);
        n.set(n.x / rx, n.y / ry, n.z / rz).normalize();
        const value = 0.82 + 0.32 * v.y;
        v.set(x + v.x * rx, y + v.y * ry, z + v.z * rz);
        this.vertex(paint, v, n, value);
      }
    }
  }

  // Parallel-transported rings follow a bent spine. Flatten the second axis
  // for a blade or a feather. Zero radii end in a sharp point.
  tube(paint: Paint, path: Section[], sides = 7, flat = 1, twist = 0) {
    const axis = new T.Vector3(),
      u = new T.Vector3(),
      v = new T.Vector3();
    let prev: Point3[] = [];
    for (let i = 0; i < path.length; i++) {
      const [x, y, z, r, value = 1] = path[i];
      const low = path[Math.max(0, i - 1)],
        high = path[Math.min(path.length - 1, i + 1)];
      axis.set(high[0] - low[0], high[1] - low[1], high[2] - low[2]).normalize();
      if (i === 0) {
        if (Math.abs(axis.x) > 0.92) u.set(0, 0, 1);
        else u.set(1, 0, 0);
      }
      v.crossVectors(axis, u).normalize();
      u.crossVectors(v, axis);
      const ring: Point3[] = [];
      for (let j = 0; j < sides; j++) {
        const angle = twist + (tau * j) / sides;
        const d = Math.cos(angle) * r,
          e = Math.sin(angle) * r * flat;
        ring.push([x + d * u.x + e * v.x, y + d * u.y + e * v.y, z + d * u.z + e * v.z]);
      }
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        if (i > 0) {
          const shade = low[4] ?? 1;
          if (low[3]) this.triangle(paint, prev[j], prev[k], ring[j], shade, shade, value);
          if (r) this.triangle(paint, prev[k], ring[k], ring[j], shade, value, value);
        }
        if (r && i === 0) this.triangle(paint, [x, y, z], ring[k], ring[j], value);
        if (r && i === path.length - 1) this.triangle(paint, [x, y, z], ring[j], ring[k], value);
      }
      prev = ring;
    }
  }

  column(paint: Paint, x: number, z: number, profile: Ring[], sides = 12, flat = 1, twist = 0) {
    this.tube(
      paint,
      profile.map(([y, r, s]) => [x, y, z, r, s]),
      sides,
      flat,
      twist,
    );
  }

  rod(paint: Paint, start: Point3, end: Point3, r: number, tip = r, sides = 7) {
    this.tube(
      paint,
      [
        [...start, r, 0.69],
        [...end, tip, 1.13],
      ],
      sides,
    );
  }

  facet(paint: Paint, start: Point3, end: Point3, r: number, flat = 1, waist = 0.46, sides = 5) {
    const [x, y, z] = start;
    this.tube(
      paint,
      [
        [...start, 0, 0.36],
        [x + (end[0] - x) * waist, y + (end[1] - y) * waist, z + (end[2] - z) * waist, r, 0.86],
        [...end, 0, 1.64],
      ],
      sides,
      flat,
    );
  }

  // A closed, creased plate between two edges, useful for wings and leaves.
  leaf(paint: Paint, base: Point3, left: Point3, tip: Point3, right: Point3, ridge: Point3) {
    this.triangle(paint, base, left, ridge, 0.42, 0.91, 1.14);
    this.triangle(paint, left, tip, ridge, 0.91, 1.38, 1.14);
    this.triangle(paint, tip, right, ridge, 1.38, 0.7, 1.14);
    this.triangle(paint, right, base, ridge, 0.7, 0.42, 1.14);
    this.triangle(paint, base, right, tip, 0.5, 0.69, 0.97);
    this.triangle(paint, tip, left, base, 0.97, 0.69, 0.5);
  }

  // Annular masonry, with a narrow chamfer to catch the sun.
  arc(
    paint: Paint,
    inner: number,
    outer: number,
    y: number,
    h: number,
    start = 0,
    span = tau,
    steps = 32,
  ) {
    const bevel = Math.min((outer - inner) * 0.22, h * 0.35);
    const section = (angle: number) => [
      polar(angle, outer, y),
      polar(angle, outer, y + h - bevel),
      polar(angle, outer - bevel, y + h),
      polar(angle, inner + bevel, y + h),
      polar(angle, inner, y + h - bevel),
      polar(angle, inner, y),
    ];
    const tones = [0.4, 0.9, 1.28, 1, 0.68, 0.3];
    let prev = section(start);
    for (let i = 1; i <= steps; i++) {
      const next = section(start + (span * i) / steps);
      for (let j = 0; j < 5; j++) {
        this.triangle(paint, prev[j], next[j], prev[j + 1], tones[j], tones[j], tones[j + 1]);
        this.triangle(
          paint,
          prev[j + 1],
          next[j],
          next[j + 1],
          tones[j + 1],
          tones[j],
          tones[j + 1],
        );
      }
      if (span < tau)
        for (let j = 1; j < 5; j++) {
          if (i === 1) this.triangle(paint, prev[0], prev[j], prev[j + 1], 0.57);
          if (i === steps) this.triangle(paint, next[0], next[j + 1], next[j], 0.57);
        }
      prev = next;
    }
  }

  mesh(name = '', pivot: Point3 = [0, 0, 0]) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    geo.setAttribute('finish', new T.Float32BufferAttribute(this.finish, 2));
    geo.translate(-pivot[0], -pivot[1], -pivot[2]);
    const mesh = new T.Mesh(geo, painted);
    mesh.name = name;
    mesh.position.fromArray(pivot);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
