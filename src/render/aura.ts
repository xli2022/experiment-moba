import * as T from 'three';
import { fountains, groves } from '../game/map';
import { campDefs } from '../game/jungle';

function falloff() {
  const size = 64,
    pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const r = Math.hypot((i % size) - 31.5, Math.floor(i / size) - 31.5) / 32;
    pixels.fill(255, i * 4, i * 4 + 3);
    pixels[i * 4 + 3] = Math.round(255 * Math.max(0, 1 - r) ** 2.4);
  }
  const map = new T.DataTexture(pixels, size, size);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const halo = falloff();
const materials = new Map<string, T.SpriteMaterial>();
export function aura(color: string, diameter: number, opacity = 0.65) {
  const key = color + opacity;
  let material = materials.get(key);
  if (!material) {
    material = new T.SpriteMaterial({
      color,
      map: halo,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      opacity,
      toneMapped: false,
    });
    materials.set(key, material);
  }
  const sprite = new T.Sprite(material);
  sprite.scale.setScalar(diameter);
  return sprite;
}

// A single point cloud for rising sparks and drifting forest pollen.
// Fog, pause and camera zoom affect the motes just like the terrain.
export function motes(mist: T.Texture, seconds: T.IUniform<number>, span: number) {
  const positions: number[] = [],
    colors: number[] = [];
  function cluster(x: number, z: number, radius: number, count: number, tint: string) {
    const color = new T.Color(tint);
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996 + x * 0.47,
        d = Math.sqrt((i + 0.5) / count) * radius;
      positions.push(x + Math.sin(a) * d, 0.31, z + Math.cos(a) * d);
      colors.push(color.r, color.g, color.b);
    }
  }
  for (const f of fountains) cluster(f.x / 100, f.z / 100, 5.1, 42, '#aefbff');
  for (const g of groves) cluster(g.x / 100, g.z / 100, g.r / 100 + 1.5, 44, '#ffde67');
  for (const c of campDefs) {
    if (c.epic) cluster(c.x / 100, c.z / 100, 4.7, 50, c.type === 'dragon' ? '#ffb24c' : '#e883ff');
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const material = new T.ShaderMaterial({
    vertexColors: true,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { mist: { value: mist }, seconds, span: { value: span } },
    vertexShader: `
      varying vec4 tint;
      uniform sampler2D mist;
      uniform float seconds, span;
      void main(){
        float seed=position.x*0.84+position.z*2.13;
        float age=fract(seed+seconds*(0.16+0.049*sin(seed)));
        vec3 p=position+vec3(0.24*sin(seed+seconds),age*2.81,0.27*cos(seed+seconds*0.51));
        float visible=1.0-texture2D(mist,0.5+p.xz*vec2(1.0,-1.0)/span).a;
        float pulse=0.5-0.5*cos(age*6.28318);
        tint=vec4(color,visible*pulse*0.73);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
        gl_PointSize=clamp((35.0+39.0*pulse)*projectionMatrix[1][1],2.0,12.0);
      }
    `,
    fragmentShader: `
      varying vec4 tint;
      void main(){
        float dist=length(gl_PointCoord-0.5);
        float glow=1.0-smoothstep(0.0,0.5,dist);
        gl_FragColor=vec4(tint.rgb,tint.a*glow*glow);
        #include <colorspace_fragment>
      }
    `,
  });
  return new T.Points(geometry, material);
}
