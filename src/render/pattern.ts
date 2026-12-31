import * as T from 'three';

export function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Periodic value noise. The channels hold mottling, ripples and fine grain,
// shared by the whole map without increasing the resolution of its atlas.
function detailTexture(random: () => number) {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const values = Float32Array.from({ length: size * size }, random);
  function sample(x: number, y: number, period: number) {
    const grid = size / period;
    const i = Math.floor(x / grid),
      j = Math.floor(y / grid);
    const a = (i + 1) % period,
      b = (j + 1) % period;
    const u = x / grid - i,
      v = y / grid - j;
    return T.MathUtils.lerp(
      T.MathUtils.lerp(values[i + j * size], values[a + j * size], u),
      T.MathUtils.lerp(values[i + b * size], values[a + b * size], u),
      v,
    );
  }
  for (let i = 0; i < values.length; i++) {
    const x = i % size,
      y = Math.floor(i / size);
    data[4 * i] =
      255 *
      (0.42 * sample(x, y, 8) +
        0.32 * sample(x, y, 16) +
        0.17 * sample(x, y, 32) +
        0.09 * sample(x, y, 64));
    data[4 * i + 1] = 255 * (0.68 * sample(x, y, 16) + 0.32 * sample(x, y, 32));
    data[4 * i + 2] = 255 * values[i];
    data[4 * i + 3] = 255;
  }
  const t = new T.DataTexture(data, size, size);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.magFilter = T.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export const detail = detailTexture(randomSource(17237));
