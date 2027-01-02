import * as T from 'three';
import type { Point } from '../game/map';
import { detail } from './pattern';

export type Vec = { x: number; y: number; z: number };
export const tau = 2 * Math.PI;
export const sat = (n: number) => Math.min(1, Math.max(0, n));
export const out = (t: number) => 1 - (1 - t) ** 3;
export const world = (p: Point, y = 0.09): Vec => ({ x: p.x / 100, y, z: p.z / 100 });
export const offset = (p: Vec, x: number, y: number, z: number): Vec => ({
  x: p.x + x,
  y: p.y + y,
  z: p.z + z,
});
export const up = (p: Vec, y: number) => offset(p, 0, y, 0);
// Move toward the lens without changing the projected position. Use this for
// sparks on a model's visible surface, leaving depth testing on for scenery.
export const front = (p: Vec, depth: number) => offset(p, 0, depth * 0.8, depth * 0.6);
export const along = (p: Vec, angle: number, distance: number, side = 0, lift = 0) => {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return offset(p, distance * c - side * s, lift, distance * s + side * c);
};
export const lerp = (a: Vec, b: Vec, t: number) =>
  offset(a, (b.x - a.x) * t, (b.y - a.y) * t, (b.z - a.z) * t);

// Two reusable meshes share the scene depth buffer. Pigment gives the effects
// a silhouette on sunny ground. Light adds the soft emission on dark surfaces.
// A vertex contains world position, display RGB, opacity, local UV and brush.
const stride = 10;
const vertexShader = `
  attribute vec4 ink;
  attribute float brush;
  varying vec4 tint;
  varying vec2 point;
  varying float mode;
  void main() {
    tint = ink;
    point = uv;
    mode = brush;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
  }
`;
const fragmentShader = `
  uniform sampler2D grain;
  uniform float seconds;
  varying vec4 tint;
  varying vec2 point;
  varying float mode;
  void main() {
    float opacity = tint.a;
    vec3 rgb = tint.rgb;
    if (mode > 4.5 && mode < 6.5) {
      // Coordinates run along the whole strip, including its bends. Advect
      // the noise from the source to the tip and fray the cooler edges.
      float t = point.x;
      float v = point.y;
      vec2 uv = vec2(t*0.54 - seconds*0.56, v*0.16);
      vec2 n = texture2D(grain, uv).rg - 0.5;
      float fine = texture2D(grain,uv*1.9 + n*0.29 + vec2(0.,seconds*0.11)).g - 0.5;
      float edge = 1.0 - smoothstep(0.7,1.0,abs(v));
      if (mode < 5.5) {
        float d = abs(v + n.x*0.36 + fine*0.11);
        float core = 1.0 - smoothstep(0.0,0.23,d);
        float mist = max(0.,1.-d*1.24+n.y*0.6);
        opacity *= edge * (core*0.72 + mist*mist*0.76);
        rgb = mix(rgb,vec3(1.0),core*0.86);
      } else {
        float heat = 1.0 - 0.82*t - 0.68*abs(v + n.x*0.64)
                   + (n.y*0.72 + fine*0.66)*(0.45+t);
        opacity *= edge*smoothstep(0.02,0.26,heat)*(1.-smoothstep(0.71,1.,t));
        rgb = mix(vec3(0.73,0.09,0.04),rgb,smoothstep(0.11,0.38,heat));
        rgb = mix(rgb,vec3(1.,0.9,0.32),smoothstep(0.37,0.7,heat));
        rgb = mix(rgb,vec3(1.,1.,0.94),smoothstep(0.61,0.96,heat));
      }
    } else if (mode > 0.5) {
      float r = length(point);
      if (r > 1.0) discard;
      float a = 1.0 - r;
      if (mode < 1.5) {
        opacity *= a*a;
      } else if (mode < 2.5) {
        vec2 p = abs(point);
        float ray = pow(max(0.0, 1.0 - 8.0*min(p.x,p.y)), 3.0);
        opacity *= a*(0.38*a*a + ray);
        rgb = mix(rgb,vec3(1.0),0.8*ray);
      } else if (mode < 3.5) {
        vec2 uv = point*0.42 + vec2(seconds*0.04,-seconds*0.053);
        vec2 flow = texture2D(grain,uv*0.61).rg;
        float n = texture2D(grain,uv + 0.45*flow).r;
        opacity *= smoothstep(0.0,0.42,a+n*0.44-0.25)*(0.37+0.82*n);
        rgb *= 0.48+0.96*n;
      } else if (mode < 4.5) {
        // Rim and reflected sky on a translucent ward.
        float rim = pow(r, 8.0);
        float shine = pow(max(0.0,1.0-length(point-vec2(-0.46,0.64))),9.0);
        float ripple = texture2D(grain,point*0.32+vec2(0.,-seconds*0.16)).g;
        float glint = 1.-smoothstep(0.0,0.036,abs(r-0.86-ripple*0.1));
        opacity *= 0.04 + (0.25 + ripple*0.54)*rim + 0.33*pow(r,48.0) + shine + glint*0.36;
        rgb = mix(rgb,vec3(1.),min(1.,0.7*pow(r,32.)+shine+glint*0.52));
      } else {
        // A soft pressure wave with broken highlights along its outer lip.
        vec2 n = texture2D(grain, point*0.47 + vec2(seconds*0.09,0.)).rg;
        float d = 0.84 - r + (n.x - 0.5)*0.09;
        float lip = 1. - smoothstep(0.,max(0.023,fwidth(r)*1.4),abs(d));
        float wake = smoothstep(-0.09,0.01,d)*(1.-smoothstep(0.,0.31,d));
        opacity *= (lip*0.77 + wake*0.41) * smoothstep(0.16,0.65,n.y);
        rgb = mix(rgb,vec3(1.),lip*0.8);
      }
    }
    #ifdef SPELL_LIGHT
      // Screen blending keeps overlapping trails saturated on bright terrain.
      gl_FragColor = vec4(rgb * opacity, opacity);
    #else
      gl_FragColor = vec4(rgb, opacity);
    #endif
  }
`;

// Vertical axis of the orthographic battlefield camera.
const cameraY = 0.6,
  cameraZ = -0.8;

class Brush {
  readonly mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private readonly buffer: T.InterleavedBuffer;
  private readonly data: Float32Array;
  private used = 0;

  constructor(additive: boolean) {
    // Whole triangles only. The bound also limits uploads in a crowded fight.
    this.data = new Float32Array((additive ? 24576 : 65532) * stride);
    this.buffer = new T.InterleavedBuffer(this.data, stride).setUsage(T.DynamicDrawUsage);
    const geometry = new T.BufferGeometry();
    for (const [key, count, start] of [
      ['position', 3, 0],
      ['ink', 4, 3],
      ['uv', 2, 7],
      ['brush', 1, 9],
    ] as const) {
      geometry.setAttribute(key, new T.InterleavedBufferAttribute(this.buffer, count, start));
    }
    geometry.setDrawRange(0, 0);
    const material = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { grain: { value: detail }, seconds: { value: 0 } },
      defines: additive ? { SPELL_LIGHT: 1 } : {},
      blending: additive ? T.CustomBlending : T.NormalBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcColorFactor,
      blendSrcAlpha: T.OneFactor,
      blendDstAlpha: T.OneMinusSrcAlphaFactor,
      side: T.DoubleSide,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    });
    material.forceSinglePass = true;
    this.mesh = new T.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
    this.mesh.name = additive ? 'Spell light' : 'Spell shapes';
  }
  begin() {
    this.used = 0;
  }
  finish(seconds: number) {
    this.mesh.visible = this.used > 0;
    this.mesh.geometry.setDrawRange(0, this.used / stride);
    this.mesh.material.uniforms.seconds.value = seconds;
    if (this.used) {
      this.buffer.clearUpdateRanges();
      this.buffer.addUpdateRange(0, this.used);
      this.buffer.needsUpdate = true;
    }
  }
  private vertex(p: Vec, c: number, a: number, x = 0, y = 0, mode = 0) {
    if (this.used >= this.data.length) return;
    const d = this.data;
    let i = this.used;
    d[i++] = p.x;
    d[i++] = p.y;
    d[i++] = p.z;
    d[i++] = (c >> 16) / 255;
    d[i++] = ((c >> 8) & 255) / 255;
    d[i++] = (c & 255) / 255;
    d[i++] = sat(a);
    d[i++] = x;
    d[i++] = y;
    d[i++] = mode;
    this.used = i;
  }
  tri(a: Vec, b: Vec, c: Vec, color: number, alpha = 1, end = alpha) {
    this.vertex(a, color, alpha);
    this.vertex(b, color, alpha);
    this.vertex(c, color, end);
  }
  quad(a: Vec, b: Vec, c: Vec, d: Vec, color: number, alpha: number, end = alpha, tint = color) {
    this.vertex(a, color, alpha);
    this.vertex(b, color, alpha);
    this.vertex(c, tint, end);
    this.vertex(a, color, alpha);
    this.vertex(c, tint, end);
    this.vertex(d, tint, end);
  }
  // Camera-facing flare or a pool of light lying flat on the ground.
  sprite(
    p: Vec,
    r: number,
    c: number,
    alpha: number,
    mode = 1,
    flat = false,
    angle = 0,
    stretch = 1,
  ) {
    if (alpha <= 0.001 || r <= 0) return;
    const co = Math.cos(angle) * r,
      si = Math.sin(angle) * r;
    const corner = (x: number, y: number) => {
      const u = x * co - y * si * stretch,
        v = x * si + y * co * stretch;
      return offset(p, u, flat ? 0 : cameraY * v, flat ? -v : cameraZ * v);
    };
    const a = corner(-1, -1),
      b = corner(1, -1),
      d = corner(-1, 1),
      e = corner(1, 1);
    this.vertex(a, c, alpha, -1, -1, mode);
    this.vertex(b, c, alpha, 1, -1, mode);
    this.vertex(e, c, alpha, 1, 1, mode);
    this.vertex(a, c, alpha, -1, -1, mode);
    this.vertex(e, c, alpha, 1, 1, mode);
    this.vertex(d, c, alpha, -1, 1, mode);
  }
  // A tapered ribbon facing the battlefield camera.
  line(
    a: Vec,
    b: Vec,
    w: number,
    c: number,
    alpha = 1,
    endWidth = w,
    endAlpha = alpha,
    endColor = c,
  ) {
    const dx = b.x - a.x,
      dy = cameraY * (b.y - a.y) + cameraZ * (b.z - a.z);
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.0001) return;
    const x = -dy / (2 * len),
      y = dx / (2 * len);
    const edge = (p: Vec, n: number) => offset(p, x * n, y * n * cameraY, y * n * cameraZ);
    this.quad(
      edge(a, w),
      edge(a, -w),
      edge(b, -endWidth),
      edge(b, endWidth),
      c,
      alpha,
      endAlpha,
      endColor,
    );
  }
  // Camera-facing strip. Share the normal at each join so a bending ribbon
  // has neither pinholes nor doubled brightness where segments meet.
  stream(points: Vec[], start: number, end: number, c: number, alpha: number, fire = false) {
    if (alpha <= 0 || points.length < 2) return;
    const last = points.length - 1;
    const mode = fire ? 6 : 5;
    let left = points[0],
      right = points[0],
      previousAlpha = alpha;
    let nx = 0,
      ny = 0;
    for (let i = 0; i <= last; i++) {
      const p = points[i],
        a = points[Math.max(i - 1, 0)],
        b = points[Math.min(i + 1, last)];
      const dx = b.x - a.x;
      const dy = cameraY * (b.y - a.y) + cameraZ * (b.z - a.z);
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 0.0001) {
        nx = -dy / len;
        ny = dx / len;
      }
      const t = i / last;
      const w = (start + (end - start) * t) * 0.5;
      const x = nx * w,
        y = ny * w * cameraY,
        z = ny * w * cameraZ;
      const l = offset(p, x, y, z),
        r = offset(p, -x, -y, -z);
      const opacity = fire ? alpha : alpha * (1 - t * t);
      if (i) {
        const prev = (i - 1) / last;
        this.vertex(left, c, previousAlpha, prev, 1, mode);
        this.vertex(right, c, previousAlpha, prev, -1, mode);
        this.vertex(r, c, opacity, t, -1, mode);
        this.vertex(left, c, previousAlpha, prev, 1, mode);
        this.vertex(r, c, opacity, t, -1, mode);
        this.vertex(l, c, opacity, t, 1, mode);
      }
      left = l;
      right = r;
      previousAlpha = opacity;
    }
  }
  // A band with independent inner and outer opacity. Partial arcs are useful
  // for cutting trails, the recall clock, and gradual ripples on the ground.
  band(
    p: Vec,
    r: number,
    width: number,
    c: number,
    alpha: number,
    inside = alpha,
    start = 0,
    sweep = tau,
    segments = 0,
  ) {
    if (r <= 0 || width <= 0 || (alpha <= 0 && inside <= 0)) return;
    const n = segments || Math.max(4, Math.ceil(Math.abs(sweep) * Math.min(20, 6 + 2 * r)));
    const inner = Math.max(0, r - width);
    let a = along(p, start, r),
      b = along(p, start, inner);
    for (let i = 1; i <= n; i++) {
      const angle = start + (sweep * i) / n;
      const d = along(p, angle, r),
        e = along(p, angle, inner);
      this.quad(a, d, e, b, c, alpha, inside);
      a = d;
      b = e;
    }
  }
}

export class Radiance {
  readonly ink = new Brush(false);
  readonly light = new Brush(true);
  readonly root = new T.Group();
  reducedMotion = false;
  constructor() {
    this.root.add(this.ink.mesh, this.light.mesh);
  }
  begin(reducedMotion = false) {
    this.reducedMotion = reducedMotion;
    this.ink.begin();
    this.light.begin();
  }
  finish(seconds: number) {
    const clock = this.reducedMotion ? 0 : seconds;
    this.ink.finish(clock);
    this.light.finish(clock);
  }
  star(p: Vec, r: number, c: number, alpha = 1, angle = 0) {
    this.light.sprite(p, r, c, alpha, 2, false, angle, 1.24);
    this.ink.sprite(p, r * 0.18, 0xfffdeb, alpha);
  }
  pool(p: Vec, r: number, c: number, alpha: number) {
    this.light.sprite(p, r, c, alpha, 1, true);
  }
  wave(p: Vec, r: number, c: number, alpha: number, rotation = 0) {
    this.ink.sprite(p, r / 0.84, c, alpha * (this.reducedMotion ? 0.36 : 1), 7, true, rotation);
  }
  flare(p: Vec, r: number, c: number, alpha: number, angle = 0) {
    if (alpha <= 0 || r <= 0) return;
    const a = alpha * (this.reducedMotion ? 0.32 : 1);
    this.light.sprite(p, r, c, 0.68 * a);
    this.light.sprite(p, r * 1.36, c, a, 1, false, angle, 0.13);
    this.light.sprite(p, r * 0.64, 0xfff7e3, a, 1, false, angle + Math.PI / 2, 0.1);
    this.star(p, r * 0.56, c, a, angle + 0.65);
  }
  // Faceted ice, metal and gems with a ridge that catches the key light.
  crystal(
    a: Vec,
    b: Vec,
    r: number,
    shadow: number,
    mid: number,
    highlight: number,
    alpha = 1,
    shoulder = 0.42,
  ) {
    const p = lerp(a, b, shoulder);
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.001 || r <= 0) return;
    const flat = Math.sqrt(dx * dx + dz * dz);
    const x = flat < 0.001 ? 1 : dz / flat,
      z = flat < 0.001 ? 0 : -dx / flat;
    const vx = (z * dy) / len,
      vy = (x * dz - z * dx) / len,
      vz = (-x * dy) / len;
    const rim = (angle: number) => {
      const u = r * Math.cos(angle),
        v = r * Math.sin(angle);
      return offset(p, u * x + v * vx, v * vy, u * z + v * vz);
    };
    let s = rim(0.33);
    for (let i = 1; i <= 5; i++) {
      const t = rim(0.33 + (tau * i) / 5);
      // Only submit the outward faces towards the orthographic camera.
      // With depth writes disabled, the back facets would paint over them.
      const facing = (tip: Vec) =>
        (t.x - s.x) * (cameraY * (tip.y - s.y) + cameraZ * (tip.z - s.z)) -
        (tip.x - s.x) * (cameraY * (t.y - s.y) + cameraZ * (t.z - s.z));
      const tone = i === 1 || i === 4 ? highlight : i === 2 || i === 5 ? mid : shadow;
      if (facing(b) > 0) this.ink.tri(s, t, b, tone, alpha, alpha * 0.96);
      if (facing(a) < 0)
        this.ink.tri(s, t, a, i === 1 || i === 5 ? mid : shadow, alpha, alpha * 0.75);
      s = t;
    }
  }
}
