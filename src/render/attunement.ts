import * as T from 'three';
import type { HeroId } from '../game/heroes';
import { randomSource } from './pattern';

// A projected seal over the painted stone dais. Its foreshortening follows
// the gallery camera so the feet stay inside it on tall and wide screens.
const themes: Record<HeroId, [number, number]> = {
  fee: [0x69efbe, 0xffdc79],
  lancelot: [0x68cfff, 0xffc347],
  azura: [0xff91cf, 0xc79dff],
  masamune: [0xff6641, 0xffbb51],
  efrigid: [0x72dcff, 0xe0ffff],
  connie: [0x6af098, 0xffd268],
  leif: [0xff7838, 0xffd456],
  yan: [0xc378ff, 0xffd978],
  hogan: [0xff5838, 0x76d8ff],
  bolton: [0x38d8ff, 0xd8f8ff],
};
export function attunement() {
  const root = new T.Group();
  const uniforms = {
    primary: { value: new T.Color() },
    secondary: { value: new T.Color() },
    seconds: { value: 0 },
    pulse: { value: 0 },
    pixels: { value: 1 },
  };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms,
    vertexShader: `
      varying vec2 v;
      void main(){
        v=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 v;
      uniform float seconds,pulse;
      uniform vec3 primary,secondary;
      float line(float d,float w){
        float blur=max(fwidth(d),0.001);
        return 1.-smoothstep(w,w+blur,abs(d));
      }
      void main(){
        float r=length(v), a=atan(v.y,v.x);
        float phase=a*3.-seconds*1.45;
        float glow=pow(.5+.5*cos(phase),5.);
        float rim=line(r-.747,.003)+line(r-.792,.001)*.55;
        float ticks=pow(.5+.5*cos(a*48.),7.);
        float gems=abs(fract(a*1.90986+.5)-.5)*.34+abs(r-.77);
        float motif=line(gems-.03,.003);
        float soft=exp(-abs(r-.73)*15.);
        float alpha=soft*(.21+.33*pulse)+rim*(.32+.43*glow)
          +.51*motif+.48*ticks*line(r-.706,.007)
          +.55*pulse*line(r-(1.-pulse)*.94,.008)
          +.18*pulse*(1.-smoothstep(.2,.92,r));
        vec3 tint=mix(primary, secondary,clamp(motif+ticks*.39+glow*.82,0.,1.));
        gl_FragColor=vec4(tint+rim*glow*.56,min(1.,alpha));
        #include <colorspace_fragment>
      }`,
  });
  const seal = new T.Mesh(new T.PlaneGeometry(2.04, 2.04), material);
  seal.rotation.x = -Math.PI / 2 + 0.049;
  seal.position.y = 0.012;
  root.add(seal);

  const r = randomSource(4416);
  const seeds = new Float32Array(54 * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = r();
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(seeds, 3));
  const dust = new T.Points(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      toneMapped: false,
      vertexShader: `
      uniform float seconds,pixels,pulse;
      uniform vec3 primary,secondary;
      varying vec4 tint;
      void main(){
        float t=fract(position.y+seconds*(.14+.17*position.z));
        float angle=position.x*6.28318+seconds*.37+t;
        float radius=.41+.42*position.y+.082*sin(seconds*1.74+angle);
        float lift=t*(.41+position.z*1.28+.47*pulse);
        vec3 p=vec3(radius*cos(angle),lift,radius*sin(angle)*.76);
        float alpha=sin(t*3.14159)*(.24+.43*position.z+.33*pulse);
        tint=vec4(mix(primary,secondary,position.x),alpha);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=pixels*(.026+.065*position.z+.018*pulse);
      }`,
      fragmentShader: `
      varying vec4 tint;
      void main(){
        vec2 p=abs(gl_PointCoord*2.-1.);
        float shine=max(0.,1.-length(p));
        float crossRay=pow(max(0.,1.-min(p.x,p.y)*9.),3.)*shine;
        gl_FragColor=vec4(tint.rgb+vec3(crossRay),tint.a*(shine*shine*.58+crossRay));
        #include <colorspace_fragment>
      }`,
    }),
  );
  dust.frustumCulled = false;
  root.add(dust);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  return {
    root,
    select(id: HeroId) {
      const [a, b] = themes[id];
      uniforms.primary.value.setHex(a);
      uniforms.secondary.value.setHex(b);
    },
    update(age: number, pixels: number) {
      dust.visible = !reduced.matches;
      uniforms.pixels.value = pixels;
      uniforms.seconds.value = reduced.matches ? 0 : age;
      uniforms.pulse.value = reduced.matches ? 0 : Math.max(0, 1 - age / 0.9) ** 2;
    },
  };
}
