import * as T from 'three';
import { detail } from './pattern';
import { painted } from './sculpt';
export const MAP_SIZE = 216;

const groundDetail = /* glsl */ `
  vec2 p = (vMapUv - 0.5) * vec2(1., -1.) * arenaSize;
  vec3 grain = texture2D(detail, p * 0.132).rgb - 0.5;
  float patches = texture2D(detail, p * 0.039).r - 0.5;
  float grass = smoothstep(0.006, 0.11, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
  // The difference between adjacent samples gives each paver a lit lip
  // and a shaded edge without a second full-size normal map.
  vec2 lightStep=vec2(0.046,0.035)/arenaSize;
  float relief=texture2D(map,vMapUv+lightStep).g-texture2D(map,vMapUv-lightStep).g;
  diffuseColor.rgb *= 0.98 + grain.r * 0.46 + grain.b * 0.174 + patches * 0.58 + relief * 1.46;
  diffuseColor.rgb += grass * grain.g * vec3(0.085,0.122,0.04);
  diffuseColor.rgb += grass * smoothstep(0.47,0.688,grain.g+grain.r) * vec3(0.12,0.15,0.028);
  // Only the river and the shallow fountain pools carry moving highlights.
  float water = texture2D(waterMask, vMapUv).r;
  if (water > 0.002) {
    vec2 q = p * vec2(0.076,0.19);
    vec2 a = texture2D(detail, q + vec2(-0.026,0.015)*seconds).rg;
    vec2 b = texture2D(detail, q.yx * vec2(0.84,1.5) + a * 0.071
      + vec2(0.018,-0.03)*seconds).rg;
    float ripple = 1.0 - smoothstep(0.0,0.065,abs(a.r + b.g - 1.0));
    float spark = smoothstep(0.66,0.83,0.61*a.g+0.39*b.r);
    vec3 reflection = vec3(0.35,0.92,1.0) * (0.035*ripple + 0.15*(b.r-0.28) + 0.39*spark);
    diffuseColor.rgb += water * reflection;
  }
`;

// Project visibility in world space, even when the local player's terrain
// turns by 180 degrees. This also shades the canopy above the ground plane.
export function terrainMaterials(
  fog: T.Texture,
  atlas: T.Texture,
  mask: T.Texture,
  props: T.Group,
) {
  const clock = { value: 0 };

  const ground = new T.MeshLambertMaterial({ map: atlas, toneMapped: false });
  const scenery = new T.MeshLambertMaterial({ vertexColors: true, toneMapped: false });
  // Sample the same passing gust in both the color and shadow passes. The
  // wind direction stays in world space as individual plants rotate.
  const depth = new T.MeshDepthMaterial();
  function breeze(shader: T.WebGLProgramParametersWithUniforms) {
    shader.uniforms.seconds = clock;
    shader.vertexShader =
      'attribute float bend; uniform float seconds;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec2 root = instanceMatrix[3].xz;
        float gust = 0.77*sin(dot(root, vec2(0.35,0.24)) - seconds*1.48)
                   + 0.33*sin(dot(root, vec2(0.94,-0.39)) - seconds*2.56 + position.y);
        vec2 dir = vec2(1., 0.35);
        transformed.xz += bend * gust *
          vec2(dot(instanceMatrix[0].xz,dir), dot(instanceMatrix[2].xz,dir)) / instanceMatrix[1].y;
      `,
      );
  }
  depth.onBeforeCompile = breeze;
  // Landmark geometry uses the same finish attributes as the dynamic
  // models, plus the static scenery's visibility and directional shading.
  const masonry = painted.clone();
  masonry.onBeforeCompile = painted.onBeforeCompile;
  props.traverse((node) => {
    if (node instanceof T.Mesh) node.material = masonry;
  });
  for (const mat of [ground, scenery, masonry]) {
    const baseShader = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      baseShader.call(mat, shader, renderer);
      if (mat === scenery) breeze(shader);
      shader.uniforms.detail = { value: detail };
      shader.uniforms.mist = { value: fog };
      shader.uniforms.arenaSize = { value: MAP_SIZE };
      shader.vertexShader =
        'varying vec3 vLand; varying vec2 vScreen;\n' +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `
        #include <worldpos_vertex>
        vec4 local = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
        #endif
        vLand = (modelMatrix * local).xyz;
        vScreen = gl_Position.xy;
      `,
        );
      shader.fragmentShader =
        `
        varying vec3 vLand;
        varying vec2 vScreen;
        uniform sampler2D mist;
        uniform sampler2D detail;
        uniform float arenaSize;
      ` +
        shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `
        float fogAmount = texture2D(mist, 0.5 + vLand.xz * vec2(1.,-1.) / arenaSize).a;
        vec3 dusk = vec3(0.035,0.098,0.169);
        float perimeter = smoothstep(0.36,2.0,dot(vScreen,vScreen));
        gl_FragColor.rgb *= 1.0 - perimeter * vec3(0.175,0.125,0.072);
        gl_FragColor.rgb = mix(gl_FragColor.rgb,dusk, fogAmount * 0.59);
      `,
        );
      if (mat === ground) {
        shader.uniforms.waterMask = { value: mask };
        shader.uniforms.seconds = clock;
        shader.fragmentShader =
          'uniform sampler2D waterMask; uniform float seconds;\n' +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            '#include <map_fragment>\n' + groundDetail,
          );
      } else {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          vec3 fleck=texture2D(detail, (vLand.xz+vLand.y*vec2(0.43,0.91))*0.173).rgb-0.5;
          diffuseColor.rgb *= 0.946 + dot(fleck,vec3(0.51,0.235,0.118));
        `,
        );
      }
    };
  }
  return { ground, scenery, clock, depth };
}
