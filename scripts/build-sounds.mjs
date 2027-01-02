// Run with node scripts/build-sounds.mjs from the project root (requires ffmpeg).
// The recorded transients live in a single lossless mono source. Bake all layers
// offline so a ten-hero fight needs just one buffer source per sound.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const rate = 44100,
  tau = 2 * Math.PI;
function pcm(path) {
  const data = execFileSync(
    ffmpeg,
    ['-v', 'error', '-i', path, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'],
    { maxBuffer: 32 << 20 },
  );
  return new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4);
}
const source = pcm('assets/audio/foley.flac');
const frames = (s) => Math.round(rate * s);
const cuts = {
  snap: [0.018, 0.39],
  flight: [2.313, 0.837],
  cry: [3.146, 1.46],
  glass: [6.4, 1.28],
  breath: [9.57, 0.63],
  sweep: [10.18, 0.89],
  weight: [11.09, 1.46],
  drip: [14.32, 1.12],
  bubble: [15.96, 0.86],
  glimmer: [16.87, 1.92],
  flutter: [18.72, 1.14],
  blades: [22.438, 1.01],
  latch: [25.827, 0.58],
  clang: [27.273, 0.9],
  grind: [28.15, 0.85],
  debris: [28.9, 1.23],
};
const samples = {};
for (const [name, [start, seconds]] of Object.entries(cuts)) {
  const clip = source.slice(frames(start), frames(start + seconds));
  let peak = 0;
  for (const v of clip) peak = Math.max(peak, Math.abs(v));
  samples[name] = clip.map((v) => v / peak);
}
let seed = 32971;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const tracks = [],
  manifest = {},
  variations = {};
let trackLength = 0,
  mix;
const smooth = (u) => Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, u))) ** 2;
function layer(delay, duration, volume, attack, fn) {
  const from = frames(delay),
    n = frames(duration);
  for (let i = 0; i < n && from + i < mix.length; i++) {
    const t = i / rate;
    mix[from + i] +=
      volume *
      smooth(t / attack) *
      smooth((duration - t) / Math.min(0.046, duration * 0.4)) *
      fn(t, i / n);
  }
}
// Band-limit recordings before speeding them up. Otherwise high overtones
// on the glass and blades fold back down into the audible range.
const filtered = new Map();
function recording(key, pitch) {
  const step = Math.ceil(pitch * 8);
  if (step <= 8) return samples[key];
  const id = key + step;
  if (!filtered.has(id)) {
    const s = samples[key];
    const cutoff = 7.3 / step;
    const taps = Array.from({ length: 25 }, (_, i) => {
      const x = (i - 12) * Math.PI;
      return x === 0 ? cutoff : (Math.sin(cutoff * x) / x) * (0.5 + 0.5 * Math.cos(x / 12));
    });
    const result = new Float32Array(s.length);
    for (let i = 12; i < s.length - 12; i++) {
      let sum = 0;
      for (let j = 0; j < taps.length; j++) sum += s[i + j - 12] * taps[j];
      result[i] = sum;
    }
    filtered.set(id, result);
  }
  return filtered.get(id);
}

// Play an excerpt at a fixed speed with interpolation and a softened cut.
function sample(key, at = 0, vol = 1, pitch = 1, len = 2, skip = 0) {
  const s = recording(key, pitch),
    offset = frames(skip);
  layer(at, Math.min(len, (s.length - offset - 2) / (pitch * rate)), vol, 0.002, (t) => {
    const p = t * rate * pitch + offset,
      i = Math.floor(p);
    return s[i] + (p - i) * (s[i + 1] - s[i]);
  });
}
// Swept damped resonators for body, magic and the ring of tempered steel.
function tone(at, len, start, end, vol, attack = 0.004, decay = 4) {
  let phase = 0;
  layer(at, len, vol, attack, (t, u) => {
    phase += (tau * start * (end / start) ** u) / rate;
    return Math.sin(phase) * Math.exp(-u * decay);
  });
}
function ring(at, hz, len, vol, ratios = [1, 2.013, 3.94, 5.36]) {
  ratios.forEach((r, i) =>
    tone(at, len / (1 + i * 0.37), hz * r, hz * r * 0.986, vol / (1 + i * 0.78)),
  );
}
function air(at, len, start, end, vol, attack = 0.08, width = 0.33) {
  let low = 0,
    band = 0;
  layer(at, len, vol, attack, (t, u) => {
    const f = 2 * Math.sin((Math.PI * start * (end / start) ** u) / rate);
    low += f * band;
    band += f * (random() * 2 - 1 - low - width * band);
    return band * Math.sqrt(width / f) * (1 - u) ** 1.5;
  });
}
function thump(at = 0, vol = 0.6, body = 125) {
  tone(at, 0.33, body, 44, vol, 0.004, 5);
  air(at, 0.18, 350, 90, vol * 0.7, 0.005);
}
function crystals(at, count, len, vol) {
  for (let i = 0; i < count; i++) {
    const t = at + random() ** 1.6 * len;
    const hz = 850 + random() * 2650;
    tone(
      t,
      0.061 + 0.23 * random(),
      hz,
      hz * (0.88 + 0.24 * random()),
      vol * (0.22 + 0.78 * random()),
      0.001,
    );
    air(t, 0.056, 4600, 1120, vol * 0.64, 0.001);
  }
}
// A plucked string with energy lost on each trip around the delay.
function pluck(at, hz, len, vol, damping = 0.975) {
  const wire = Float32Array.from({ length: Math.round(rate / hz) }, () => 2 * random() - 1);
  let i = 0;
  layer(at, len, vol, 0.001, () => {
    const y = wire[i];
    const next = (i + 1) % wire.length;
    wire[i] = (y + wire[next]) * 0.5 * damping;
    i = next;
    return y;
  });
}

// Irregular short bursts keep fire, sparks and rubble from sounding like
// a steady hiss. Limit the high end of each burst before it decays.
function scatter(at, count, span, hz, vol, len = 0.062) {
  for (let i = 0; i < count; i++) {
    const t = random();
    const f = hz * (0.54 + 0.8 * random());
    air(at + span * t * t, len * (0.34 + random()), f, f * 0.22, vol * (1 - t * 0.7), 0.001, 0.68);
  }
}

// Short outdoor reflections. Diffuse and darken the return to leave the
// direct attack up front. Everything is printed into the mono bank.
function finish() {
  const wall = [733, 1201, 1873, 2459].map((n) => new Float32Array(n));
  const decay = [0.43, 0.36, 0.29, 0.21];
  let prev = 0,
    dc = 0,
    dull = 0,
    reflected = 0;
  for (let i = 0; i < mix.length; i++) {
    dc = 0.995 * dc + mix[i] - prev;
    prev = mix[i];
    dull += 0.46 * (dc - dull);
    const direct = 0.62 * dull + 0.38 * dc;
    let wet = 0;
    for (let j = 0; j < wall.length; j++) {
      const delay = wall[j];
      const p = i % delay.length;
      const echo = delay[p];
      delay[p] = direct + decay[j] * (echo - reflected * 0.4);
      wet += j === 1 ? -echo : echo;
    }
    reflected += 0.24 * (wet - reflected);
    const body = direct + 0.09 * reflected;
    mix[i] =
      Math.tanh(body * 1.16) * smooth(i / frames(0.002)) * smooth((mix.length - i) / frames(0.048));
  }
}

function add(name, duration, build) {
  mix = new Float32Array(frames(duration));
  build();
  finish();
  // Balance by the loudest 50 ms. Give more weight to bright attacks and
  // keep room for overlapping transients and MP3 intersample peaks.
  let low = 0,
    energy = 0,
    maxEnergy = 0,
    peak = 0;
  const window = frames(0.05);
  const history = new Float64Array(window);
  for (let i = 0; i < mix.length; i++) {
    const y = mix[i];
    peak = Math.max(peak, Math.abs(y));
    low += 0.19 * (y - low);
    const power = (y + 0.55 * (y - low)) ** 2;
    energy += power - history[i % window];
    history[i % window] = power;
    maxEnergy = Math.max(maxEnergy, energy);
  }
  if (!Number.isFinite(energy) || !peak) throw Error(name);
  const gain = Math.min(0.76 / peak, 0.205 / Math.sqrt(maxEnergy / window));
  // Leave the codec's leading pre-echo inside the clip so seeking to a
  // sharp attack always starts on silence, even after browser resampling.
  const lead = frames(0.006);
  const final = new Float32Array(mix.length + lead);
  for (let i = 0; i < mix.length; i++) final[i + lead] = mix[i] * gain;
  const silence = new Float32Array(frames(0.065));
  const region = [trackLength + silence.length, final.length];
  if (manifest[name]) (variations[name] ??= []).push(region);
  else manifest[name] = region;
  tracks.push(Buffer.from(silence.buffer), Buffer.from(final.buffer));
  trackLength += silence.length + final.length;
}

function varied(name, duration, build) {
  for (const color of [0, -1, 1]) add(name, duration, () => build(color));
}

// Fee. A stretched string, individual feather passes and a trailing ice wake.
function bow(vol = 1, color = 0) {
  sample('snap', 0, 0.54 * vol, 1.03 + color * 0.09, 0.17);
  pluck(0.012, 174 + color * 13, 0.29, 0.81 * vol, 0.934);
  ring(0.024, 264 + color * 23, 0.24, 0.09 * vol, [1, 2.06, 3.8]);
  air(0.022, 0.27, 2850 + color * 350, 550, 0.24 * vol, 0.043);
  sample('flutter', 0.059, 0.26 * vol, 1.94, 0.19, 0.044 + color * 0.026);
}
add('focus', 0.75, () => {
  sample('latch', 0, 0.72, 1.2);
  pluck(0.033, 234, 0.31, 0.34);
  pluck(0.128, 352, 0.35, 0.28);
  tone(0.024, 0.41, 294, 837, 0.08, 0.12, 1.9);
  ring(0.152, 908, 0.56, 0.105);
  crystals(0.2, 8, 0.29, 0.06);
  air(0, 0.52, 560, 4200, 0.13, 0.095);
});
add('volley', 0.8, () => {
  bow(0.66);
  sample('flight', 0.017, 0.48, 1.48);
  air(0.016, 0.56, 960, 105, 0.32, 0.08);
  for (let i = 0; i < 8; i++) {
    const t = 0.036 + i * 0.027;
    air(t, 0.31, 2100 + i * 290, 490, 0.15, 0.042, 0.2);
    tone(t, 0.185, 1070 + i * 84, 570, 0.056, 0.023);
  }
});
add('hawk', 1.48, () => {
  sample('cry', 0.035, 0.57, 0.98);
  sample('flutter', 0, 0.59, 1.67);
  sample('breath', 0.19, 0.37, 0.73);
  for (let i = 0; i < 3; i++) air(0.22 * i, 0.34, 880, 124, 0.36 - i * 0.07, 0.064);
});
add('arrow', 1.28, () => {
  bow();
  thump(0.03, 0.53, 182);
  sample('glass', 0.03, 0.92, 0.81);
  air(0.03, 0.94, 2100, 180, 0.33, 0.08);
  tone(0.012, 0.76, 920, 173, 0.18, 0.055);
  crystals(0.16, 17, 0.75, 0.08);
  sample('grind', 0.052, 0.19, 0.83);
  pluck(0.045, 91, 0.52, 0.57, 0.95);
});
// Lancelot. Dense brass overtones, metal on stone and a repeated spin pulse.
add('draw', 0.74, () => {
  sample('blades', 0.02, 0.38, 0.86, 0.35);
  thump(0.15, 0.22, 243);
  sample('latch', 0, 0.92, 0.94);
  ring(0.19, 663, 0.49, 0.18, [1, 2.3, 3.61]);
  air(0.02, 0.37, 640, 3900, 0.16);
});
add('guard', 0.95, () => {
  sample('latch', 0.026, 0.34, 1.34);
  sample('clang', 0, 0.92, 0.81);
  ring(0.07, 328, 0.81, 0.28, [1, 1.42, 2.82, 4.63]);
  thump(0.035, 0.38);
});
add('whirl', 0.53, () => {
  sample('blades', 0.024, 0.39, 0.93, 0.37);
  pluck(0.11, 121, 0.27, 0.22, 0.945);
  sample('sweep', 0, 0.98, 1.9);
  air(0.02, 0.4, 1640, 220, 0.36, 0.06);
});
add('justice', 1.62, () => {
  scatter(0.07, 19, 0.6, 3200, 0.12);
  sample('weight', 0, 1, 0.91);
  sample('clang', 0.017, 0.61, 1.44);
  thump(0.034, 0.9, 166);
  ring(0.049, 271, 1.42, 0.34, [1, 1.49, 2.84, 4.9, 6.12]);
  sample('debris', 0.097, 0.34, 0.86);
  air(0.02, 1.09, 650, 83, 0.45, 0.07);
});
// Azura. The release arcs upwards. The separate flower opens at actual contact.
add('note', 0.61, () => {
  sample('drip', 0, 0.65, 1.08);
  pluck(0.014, 433, 0.52, 0.44, 0.987);
  sample('flutter', 0.028, 0.36, 1.4, 0.5);
  tone(0.02, 0.44, 510, 1220, 0.095, 0.06, 2.8);
  air(0.02, 0.49, 750, 3500, 0.09);
});
add('lotus', 1.13, () => {
  sample('bubble', 0, 0.77, 1.3);
  sample('glimmer', 0.045, 0.24, 1.32);
  sample('flutter', 0.004, 0.42, 1.08);
  for (const f of [486, 491, 729, 973]) tone(0.02, 0.94, f * 0.91, f, 0.063, 0.11, 2.4);
  air(0, 0.82, 340, 1740, 0.11);
});
add('beat', 0.9, () => {
  sample('flutter', 0.036, 0.44, 1.63);
  pluck(0.189, 158, 0.43, 0.24, 0.962);
  sample('bubble', 0, 0.71, 0.79);
  thump(0, 0.62, 224);
  ring(0.025, 186, 0.8, 0.26);
  ring(0.191, 186, 0.59, 0.15);
  air(0.02, 0.66, 1950, 330, 0.18);
});
add('encore', 1.58, () => {
  sample('sweep', 0.024, 0.37, 1.05);
  thump(0.184, 0.32, 178);
  sample('flutter', 0, 0.42, 0.83);
  sample('glimmer', 0.09, 0.22, 1.11);
  for (const f of [313, 470, 626, 942]) {
    tone(0, 0.22, f * 0.88, f, 0.093, 0.06, 0.29);
    tone(0.183, 1.32, f, f * 0.992, 0.096, 0.082, 3);
  }
  air(0, 1.29, 1384, 193, 0.29, 0.18);
  ring(0.35, 1252, 1.05, 0.093);
});
// Masamune. Five staggered attacks, smoke pressure and a spinning steel edge.
add('knives', 0.55, () => {
  sample('latch', 0.01, 0.35, 1.56, 0.22);
  for (let i = 0; i < 5; i++) {
    const t = i * 0.029;
    sample('blades', t, 0.44, 1.23 + i * 0.066, 0.141, 0.071);
    air(t, 0.21, 4300, 288, 0.17, 0.012);
  }
  thump(0.092, 0.28, 229);
});
add('shroud', 1.41, () => {
  thump(0.026, 0.34, 132);
  sample('flutter', 0.081, 0.48, 0.74);
  sample('bubble', 0, 0.62, 0.74);
  sample('breath', 0.04, 0.32, 0.63);
  air(0, 1.3, 2400, 135, 0.33, 0.07, 0.61);
  air(0.32, 0.85, 620, 100, 0.26, 0.27);
});
add('star', 0.73, () => {
  sample('snap', 0.003, 0.42, 1.44, 0.15);
  ring(0.035, 734, 0.51, 0.09, [1, 1.39, 2.75]);
  sample('blades', 0, 0.83, 1.37);
  for (let i = 0; i < 5; i++) {
    tone(0.082 * i, 0.11, 1900 - 123 * i, 864, 0.086, 0.009);
    air(0.082 * i, 0.14, 2900, 820, 0.16, 0.021);
  }
});
add('dash', 0.67, () => {
  sample('flutter', 0.097, 0.57, 1.91);
  air(0, 0.41, 3280, 164, 0.49, 0.058);
  sample('latch', 0.014, 0.8, 1.82);
  tone(0.08, 0.37, 253, 59, 0.23);
  sample('sweep', 0.12, 0.54, 1.94);
});
// Efrigid. Sharp initial fractures give way to granular crackles and low rumbles.
add('shard', 0.69, () => {
  sample('grind', 0.018, 0.34, 1.73, 0.41);
  thump(0.013, 0.25, 228);
  sample('glass', 0, 0.63, 1.61);
  sample('snap', 0, 0.67, 1.28);
  crystals(0.04, 12, 0.32, 0.14);
  air(0, 0.38, 880, 3020, 0.23, 0.041);
});
add('ring', 1.06, () => {
  thump(0.04, 0.45, 162);
  sample('snap', 0.014, 0.44, 0.75);
  sample('grind', 0, 0.74, 1.71, 1, 0.07);
  air(0.04, 0.72, 260, 2880, 0.31, 0.12);
  crystals(0.012, 38, 0.73, 0.17);
  ring(0.06, 831, 0.97, 0.13);
});
add('claw', 1.18, () => {
  sample('glass', 0.015, 0.4, 1.3, 0.52);
  air(0.055, 1, 882, 103, 0.33, 0.105);
  sample('grind', 0, 0.87, 1.1);
  sample('debris', 0.129, 0.54, 1.26);
  for (let i = 0; i < 5; i++) air(0.152 * i, 0.26, 277, 1452, 0.24, 0.022);
  crystals(0.07, 22, 0.81, 0.09);
});
add('tomb', 1.75, () => {
  sample('snap', 0.025, 0.66, 0.63);
  sample('glass', 0.09, 0.45, 0.68);
  thump(0.01, 1, 206);
  sample('grind', 0, 0.85, 0.71, 0.99, 0.15);
  sample('weight', 0.032, 0.68, 1.21);
  air(0.04, 1.67, 395, 2100, 0.34, 0.13);
  crystals(0.029, 48, 1.12, 0.16);
  sample('debris', 0.45, 0.49, 0.96);
  ring(0.19, 628, 1.42, 0.17);
});

// Connie. The catch of a spring, an air-pressure crack and the much
// slower exhaust are separate layers, so small shots stay short.
function powder(at, size, vol) {
  sample('snap', at, 0.81 * vol, 1.11 / size, 0.19);
  sample('weight', at + 0.009, vol, 1.71 / size, 0.49 * size);
  air(at, 0.26 * size, 1550 / size, 113, 0.45 * vol, 0.003, 0.78);
  thump(at + 0.006, 0.71 * vol, 204 / size);
  scatter(at + 0.012, 9, 0.18 * size, 2410, 0.16 * vol);
}
add('rapidFire', 0.73, () => {
  for (let i = 0; i < 4; i++) {
    const t = i * (0.1 - 0.01 * i);
    sample('latch', t, 0.62, 1.35 + i * 0.19, 0.18, 0.092);
    pluck(t, 243 + i * 42, 0.125, 0.34, 0.913);
  }
  air(0.12, 0.59, 478, 3190, 0.22, 0.103);
  sample('clang', 0.21, 0.35, 1.83, 0.27);
});
add('rocket', 0.81, () => {
  powder(0, 0.92, 0.72);
  sample('breath', 0.02, 0.68, 0.95);
  air(0.014, 0.78, 321, 2370, 0.59, 0.081, 0.54);
  scatter(0.056, 28, 0.46, 3180, 0.1);
});
add('fuse', 0.64, () => {
  sample('latch', 0, 0.91, 1.52, 0.26, 0.096);
  ring(0.066, 512, 0.32, 0.19, [1, 1.57, 3.4]);
  scatter(0.086, 31, 0.49, 4100, 0.113, 0.044);
  air(0.059, 0.55, 2100, 4130, 0.18, 0.061, 0.72);
});
add('buster', 1.21, () => {
  sample('latch', 0, 0.7, 1.11, 0.3, 0.096);
  powder(0.039, 1.55, 1);
  air(0.07, 0.94, 1860, 82, 0.49, 0.07, 0.72);
  ring(0.048, 185, 0.93, 0.22, [1, 1.86, 3.41, 6.37]);
  sample('blades', 0.33, 0.35, 1.21);
});
add('detonate', 0.94, () => {
  powder(0, 1.23, 1);
  sample('debris', 0.12, 0.49, 1.43);
  scatter(0.021, 23, 0.47, 2700, 0.17);
  air(0.085, 0.81, 280, 57, 0.55, 0.05);
});
add('touchdown', 0.47, () => {
  sample('weight', 0, 0.99, 1.64, 0.39);
  thump(0.006, 0.72, 168);
  sample('grind', 0.017, 0.42, 1.9);
  scatter(0.047, 9, 0.27, 1620, 0.12);
});

// Leif. Fired stone, bellows and a low, rough-edged horn. The ram
// gets a separate return stroke only if the redirect connects.
function stone(at, size, vol) {
  sample('grind', at, vol * 0.87, 1.4 / size, 0.78 * size, 0.08);
  thump(at + 0.014, vol * 0.53, 163 / size);
  sample('debris', at + 0.056, vol * 0.56, 1.84 / size, 0.74 * size);
  scatter(at + 0.012, 21, 0.4 * size, 1540, vol * 0.19, 0.084);
}
add('fissure', 1.16, () => {
  sample('weight', 0, 0.81, 1.44);
  for (let i = 0; i < 4; i++) {
    thump(i * 0.107, 0.42 - i * 0.046, 142 + i * 38);
    scatter(i * 0.107, 9, 0.1, 1900, 0.13);
  }
  stone(0.405, 0.84, 0.73);
});
add('bellows', 0.93, () => {
  sample('breath', 0, 0.72, 0.73);
  for (let i = 0; i < 5; i++) air(i * 0.141, 0.39, 1050 - i * 135, 154, 0.34, 0.037, 0.82);
  scatter(0.095, 65, 0.72, 3570, 0.24, 0.044);
  air(0.012, 0.9, 319, 98, 0.47, 0.051, 0.72);
  sample('grind', 0.012, 0.39, 1.34, 0.64);
});
add('searingCharge', 0.55, () => {
  sample('grind', 0, 0.59, 1.56);
  sample('sweep', 0.015, 0.76, 1.84);
  air(0.018, 0.49, 231, 1400, 0.5, 0.09);
  ring(0.04, 178, 0.36, 0.18);
});
add('forgeHorn', 1.68, () => {
  sample('breath', 0, 0.56, 0.73);
  sample('grind', 0.38, 0.47, 0.72);
  air(0.07, 1.58, 199, 819, 0.37, 0.29);
  let phase = 0;
  layer(0.008, 1.57, 0.33, 0.082, (t, u) => {
    phase +=
      (tau / rate) *
      (122 - 26 * Math.exp(-t * 27) - 22 * u * u + 1.14 * Math.sin(18 * t) + (random() - 0.5) * 6);
    return (
      (1 - u * u) *
      Math.tanh(1.28 * Math.sin(phase) + 0.71 * Math.sin(2.01 * phase) + 0.38 * Math.sin(3 * phase))
    );
  });
  air(0.012, 1.46, 805, 419, 0.123, 0.133, 0.14);
  ring(0.042, 242, 1.36, 0.11, [1, 1.53, 2.07, 3.04]);
  for (let i = 0; i < 6; i++) thump(0.59 + 0.148 * i, 0.215 + i * 0.04, 185 - 9 * i);
});
add('ramCrash', 1.08, () => {
  stone(0.018, 1.07, 1);
  sample('clang', 0, 0.86, 0.9);
  ring(0.021, 224, 1.04, 0.28, [1, 1.5, 2.72, 4.21]);
  air(0.041, 0.8, 1900, 96, 0.29, 0.067);
});

// Yan. Tiny escapement clicks, paired resonances and a true reversed
// tail make the clock easy to locate among other casters.
function tick(at, hz, vol) {
  sample('latch', at, 0.51 * vol, 2.06, 0.089, 0.13);
  ring(at, hz, 0.112, 0.24 * vol, [1, 1.76, 3.07]);
  pluck(at, hz * 0.33, 0.11, 0.32 * vol, 0.88);
}
add('timeBomb', 0.83, () => {
  air(0, 0.41, 490, 2060, 0.27, 0.04);
  sample('flutter', 0, 0.39, 1.84);
  tick(0.013, 816, 0.94);
  tick(0.216, 632, 0.71);
  ring(0.21, 531, 0.58, 0.1, [1, 1.012, 2.38]);
});
add('rewind', 0.68, () => {
  sample('glimmer', 0, 0.54, 1.72);
  sample('sweep', 0.13, 0.54, 1.82);
  for (const t of [0.05, 0.13, 0.24, 0.38]) tick(t, 970 - t * 1035, 0.77);
  mix.reverse();
  tick(0.572, 683, 1);
});
add('warp', 0.91, () => {
  tick(0, 689, 1);
  sample('glimmer', 0.017, 0.34, 1.36);
  for (const f of [360, 372, 713]) tone(0.035, 0.71, f, f * 1.62, 0.101, 0.06, 3.31);
  air(0.03, 0.66, 1990, 319, 0.225, 0.06);
});
add('chronoshift', 1.46, () => {
  sample('glimmer', 0, 0.37, 1.21);
  sample('flutter', 0.16, 0.32, 0.92);
  for (const hz of [357, 361]) ring(0.04, hz, 1.42, 0.164, [1, 2.02, 2.91, 5.41]);
  tick(0.008, 780, 0.83);
  tick(0.308, 593, 0.7);
  tick(0.608, 780, 0.48);
  air(0.013, 1.2, 1230, 290, 0.22, 0.061);
});
add('timeBurst', 0.77, () => {
  tick(0, 1537, 1.11);
  sample('glass', 0.015, 0.49, 1.56);
  sample('weight', 0.018, 0.58, 1.75);
  ring(0.023, 292, 0.62, 0.21, [1, 2.86, 4.01]);
  thump(0.025, 0.59, 229);
  crystals(0.03, 8, 0.32, 0.11);
});

// Hogan. Broad axe swings with a leather rasp and dense, lower metal.
add('undertow', 0.76, () => {
  sample('blades', 0, 0.62, 0.81);
  for (let i = 0; i < 4; i++) air(i * 0.143, 0.224, 1670 - i * 180, 166, 0.51 - i * 0.065, 0.025);
  ring(0.027, 356, 0.59, 0.17, [1, 1.47, 3.86]);
});
add('brace', 0.69, () => {
  sample('latch', 0, 0.72, 0.81, 0.39, 0.096);
  sample('snap', 0.041, 0.6, 0.64);
  sample('breath', 0.024, 0.65, 1.02);
  thump(0.038, 0.72, 196);
  thump(0.179, 0.44, 154);
  ring(0.057, 188, 0.55, 0.17, [1, 2.41, 3.92]);
});
add('cleave', 0.74, () => {
  sample('sweep', 0, 0.92, 1.94, 0.31, 0.091);
  sample('clang', 0.077, 0.8, 1.35);
  sample('snap', 0.068, 0.7, 0.78);
  thump(0.068, 0.94, 170);
  scatter(0.071, 14, 0.286, 1620, 0.22);
});
add('ragnarok', 1.34, () => {
  sample('snap', 0, 0.58, 0.72);
  sample('breath', 0, 0.88, 0.51);
  sample('grind', 0.053, 0.52, 0.65);
  air(0, 1.27, 228, 993, 0.55, 0.141, 0.61);
  for (let i = 0; i < 3; i++) {
    air(0.058 + i * 0.032, 1.09, 440 + i * 81, 78, 0.24, 0.17, 0.103);
    thump(0.018 + i * 0.258, 0.83 - 0.15 * i, 162);
  }
  scatter(0.057, 24, 0.64, 2370, 0.17);
});

// Bolton. A tight corona gives way to branched arcs and a rolling aftershock.
function arc(at, vol, len) {
  sample('snap', at, vol * 0.69, 1.63, 0.13);
  scatter(at, 24, len, 3910, vol * 0.22, 0.044);
  for (let i = 0; i < 7; i++)
    tone(at + random() * len * 0.8, 0.064, 2340 + random() * 1600, 340, vol * 0.059, 0.001);
}
add('pulseCharge', 0.89, () => {
  sample('breath', 0, 0.43, 0.84);
  for (const f of [144, 153, 288]) tone(0, 0.88, f, f * 3.2, 0.092, 0.18, 0.96);
  air(0, 0.86, 310, 3800, 0.34, 0.24);
  scatter(0.04, 29, 0.64, 2800, 0.094, 0.038);
});
add('eye', 0.53, () => {
  sample('sweep', 0.005, 0.42, 1.92);
  air(0, 0.5, 710, 3500, 0.41, 0.153);
  mix.reverse();
  arc(0.013, 0.5, 0.21);
});
add('orb', 0.69, () => {
  arc(0.022, 0.79, 0.44);
  sample('bubble', 0, 0.6, 1.48);
  tone(0.01, 0.48, 418, 109, 0.21);
  air(0, 0.64, 1690, 288, 0.32, 0.073);
});
add('artillery', 1.34, () => {
  arc(0.007, 0.68, 0.56);
  thump(0, 0.68, 146);
  sample('sweep', 0.02, 0.54, 0.94);
  air(0.044, 1.24, 343, 3780, 0.34, 0.171);
  for (const hz of [148, 157, 291, 452]) tone(0.074, 1.24, hz, hz * 1.32, 0.11, 0.19, 1.8);
});
add('pulseBeam', 0.58, () => {
  arc(0, 1, 0.33);
  air(0.015, 0.46, 3440, 144, 0.37, 0.012);
  tone(0.009, 0.35, 784, 102, 0.29, 0.006);
  thump(0.006, 0.49, 194);
});
varied('barrage', 0.44, (c) => {
  arc(0, 0.69, 0.17);
  air(0, 0.417, 494 + c * 65, 2829, 0.37, 0.07);
  sample('sweep', 0, 0.53, 2.02 + c * 0.17);
});
varied('lightning', 0.86, (c) => {
  arc(0, 1.25, 0.33);
  arc(0.069 + c * 0.02, 0.69, 0.19);
  thump(0.04, 0.74, 167 + c * 19);
  sample('weight', 0.026, 0.53, 1.24 + c * 0.15);
  tone(0.014, 0.165, 1908, 132, 0.26, 0.003);
  air(0.022, 0.81, 461, 58, 0.47, 0.039, 0.65);
  scatter(0.123, 12, 0.37, 631, 0.12, 0.14);
});

add('flower', 0.86, () => {
  sample('flutter', 0.014, 0.54, 1.49);
  pluck(0.056, 339, 0.51, 0.21);
  sample('drip', 0, 0.47, 0.81);
  ring(0.031, 692, 0.81, 0.25);
  ring(0.103, 1038, 0.68, 0.13);
  air(0, 0.5, 460, 1470, 0.17, 0.036);
});
add('return', 0.57, () => {
  sample('blades', 0.03, 0.43, 1.92);
  air(0, 0.46, 315, 3100, 0.41, 0.12);
  sample('sweep', 0, 0.76, 1.73);
});
add('execute', 0.72, () => {
  scatter(0.07, 14, 0.29, 3260, 0.18);
  sample('blades', 0, 0.8, 1.66);
  sample('clang', 0.07, 0.88, 1.59);
  thump(0.08, 0.67);
  air(0.16, 0.46, 2400, 340, 0.25);
});
add('blink', 0.65, () => {
  sample('flutter', 0.002, 0.48, 1.89);
  sample('bubble', 0, 0.66, 1.8);
  crystals(0, 22, 0.34, 0.15);
  tone(0, 0.41, 925, 221, 0.16);
});
add('charge', 0.44, () => {
  sample('latch', 0, 0.28, 1.17, 0.32, 0.096);
  air(0, 0.44, 230, 1870, 0.21, 0.38);
  tone(0, 0.44, 173, 591, 0.24, 0.34, 0.26);
  sample('breath', 0, 0.52, 1.4);
});
add('freeze', 0.39, () => {
  sample('glass', 0, 0.23, 1.54, 0.29);
  air(0, 0.39, 340, 2260, 0.28, 0.24);
  crystals(0.06, 9, 0.23, 0.084);
});
add('rise', 0.49, () => {
  sample('flutter', 0, 0.36, 1.92);
  air(0, 0.49, 620, 1760, 0.11, 0.42);
  for (const f of [312, 468, 624]) tone(0, 0.49, f * 0.46, f, 0.11, 0.4, 0.31);
});
// Repeated attacks and contacts get three different strikes. Alter the
// material, onset and layer timing independently of run-time pitch.
varied('bow', 0.36, (c) => bow(1, c));
varied('flurry', 0.42, (c) => {
  bow(0.85, c);
  sample('flight', 0.018, 0.43, 1.87 + c * 0.16);
  pluck(0.052 + c * 0.011, 246, 0.23, 0.35, 0.935);
});
varied('steel', 0.45, (c) => {
  air(0, 0.3, 1680 + c * 207, 149, 0.43, 0.047);
  sample('clang', 0.04 + c * 0.011, 0.55, 1.65 - c * 0.14);
  ring(0.049, 343 + c * 17, 0.34, 0.11, [1, 1.7, 3.93]);
});
varied('slice', 0.32, (c) => {
  air(0, 0.26, 3010 + c * 427, 310, 0.35, 0.03);
  sample('blades', 0.014, 0.72, 1.69 + c * 0.16, 0.25, 0.082 + c * 0.07);
  pluck(0.021, 266 + c * 37, 0.14, 0.18, 0.9);
});
varied('spark', 0.41, (c) => {
  sample('drip', 0, 0.31, 1.29 + c * 0.12);
  pluck(0.007, 425 + c * 18, 0.32, 0.46, 0.966);
  air(0, 0.34, 824, 2547 - c * 370, 0.14, 0.042);
  sample('glimmer', 0.033, 0.17, 1.63, 0.32, 0.3 + c * 0.16);
});
varied('icicle', 0.39, (c) => {
  sample('glass', 0, 0.29, 1.08 + c * 0.13, 0.31, 0.05 + c * 0.04);
  sample('grind', 0, 0.29, 1.67, 0.18, 0.135 + c * 0.055);
  crystals(0.01, 5, 0.16, 0.089);
  ring(0.023, 839 + c * 82, 0.26, 0.077, [1, 1.77, 2.84]);
  air(0.012, 0.29, 1830 + c * 280, 477, 0.2, 0.031 + c * 0.011);
});
varied('cannon', 0.39, (c) => {
  powder(0, 0.7 + c * 0.062, 0.83);
  sample('latch', 0.059 + c * 0.012, 0.41, 1.76, 0.24, 0.07);
  ring(0.011, 241 + c * 31, 0.24, 0.12, [1, 2.21, 3.32]);
});
varied('hammer', 0.43, (c) => {
  sample('weight', 0.009, 0.73, 1.62 + c * 0.12);
  sample('clang', 0.023, 0.52, 1.15 + c * 0.11);
  ring(0.019, 171 + c * 12, 0.39, 0.27, [1, 1.52, 2.92, 5.6]);
  scatter(0.022, 8, 0.145, 1625, 0.11);
});
varied('pendulum', 0.36, (c) => {
  tick(0, 736 + c * 49, 0.8);
  sample('flutter', 0.012, 0.35, 1.92, 0.31, 0.098 - c * 0.08);
  air(0.019, 0.28, 2420, 466, 0.21, 0.026);
  ring(0.024, 362 + c * 11, 0.33, 0.083, [1, 1.02, 2.71]);
});
varied('chop', 0.35, (c) => {
  sample('sweep', 0, 0.71, 1.82 + c * 0.14, 0.33, 0.096);
  air(0.008, 0.29, 962 + c * 140, 113, 0.36, 0.04);
  sample('snap', 0.05 - c * 0.015, 0.52, 0.76 + c * 0.1, 0.17);
  ring(0.04, 237, 0.23, 0.12, [1, 2.54, 4.67]);
});
varied('bolt', 0.34, (c) => {
  arc(0, 0.68, 0.153 + c * 0.032);
  air(0.019, 0.26, 1780 + c * 245, 389, 0.21, 0.021);
  tone(0.002, 0.235, 637 + c * 104, 144, 0.14, 0.014);
  sample('snap', 0.052 + c * 0.021, 0.21, 1.36 + c * 0.18, 0.09);
});
varied('spin', 0.31, (c) => {
  air(0, 0.29, 1440 + c * 235, 152, 0.47, 0.054);
  tone(0.01, 0.21, 377 + c * 44, 90, 0.083);
  sample('sweep', 0, 0.48, 2.07 + c * 0.16, 0.25, 0.042 + c * 0.037);
});
varied('hit', 0.23, (c) => {
  sample('snap', 0, 0.39, 0.86 + c * 0.11);
  sample('grind', 0.012, 0.37, 1.76, 0.12, 0.16 + c * 0.07);
  tone(0.005, 0.16, 224 + c * 31, 92, 0.23, 0.002, 5);
  air(0, 0.13, 720, 121, 0.18, 0.003, 0.63);
});
varied('pierce', 0.26, (c) => {
  sample('snap', 0, 0.53, 1.16 + c * 0.17);
  pluck(0.004, 152 + c * 16, 0.14, 0.34, 0.87);
  air(0.002, 0.133, 1940 + 270 * c, 218, 0.22, 0.002, 0.65);
  sample('flutter', 0.038, 0.4, 1.7, 0.18, 0.1 + c * 0.04);
});
varied('critical', 0.46, (c) => {
  sample('snap', 0, 0.75, 0.73 + c * 0.07);
  sample('weight', 0.013, 0.63, 1.62 + c * 0.12);
  sample('clang', 0.018, 0.62, 1.81 + c * 0.11, 0.24);
  ring(0.018, 439 + c * 21, 0.34, 0.24, [1, 1.51, 3.41]);
  scatter(0.013, 12, 0.21, 2490, 0.18);
  thump(0.014, 0.69, 171);
});
varied('hurt', 0.3, (c) => {
  sample('weight', 0, 0.64, 1.74 + c * 0.15);
  air(0, 0.167, 912, 167, 0.29, 0.003, 0.61);
  thump(0.004, 0.57, 156 + c * 21);
});
varied('iceBreak', 0.46, (c) => {
  sample('snap', 0, 0.47, 0.89 + c * 0.11);
  sample('debris', 0.03, 0.36, 1.72 - c * 0.11);
  crystals(0, 13, 0.24, 0.095);
  thump(0.008, 0.34, 265);
});
varied('magicHit', 0.34, (c) => {
  sample('bubble', 0, 0.6, 1.51 + c * 0.18);
  scatter(0.012, 11, 0.15, 3280, 0.18);
  ring(0.01, 376 + c * 34, 0.28, 0.113, [1, 1.62, 3.2]);
  air(0.008, 0.25, 1350, 246, 0.28, 0.018);
});
varied('stoneHit', 0.39, (c) => {
  stone(0, 0.58 + c * 0.07, 0.77);
  sample('snap', 0.007, 0.47, 0.75 + c * 0.036);
});
varied('tower', 0.62, (c) => {
  sample('latch', 0, 0.62, 0.85 + c * 0.08);
  sample('bubble', 0, 0.55, 0.83 + c * 0.081);
  thump(0.02, 0.37, 186 + c * 23);
  air(0.03, 0.49, 1860, 191, 0.32, 0.07);
  tone(0.01, 0.47, 382 + c * 54, 97, 0.17);
});
// Nearby skirmishes, monsters, and events with specific gameplay meaning.
varied('clash', 0.236, (c) => {
  sample('blades', 0.009, 0.68, 1.24 + c * 0.17, 0.21, 0.13 + c * 0.11);
  sample('snap', 0.016, 0.46, 0.87, 0.145);
  air(0, 0.19, 1322, 157 + c * 34, 0.3, 0.018);
});
varied('dart', 0.28, (c) => {
  pluck(0, 286 + c * 36, 0.16, 0.37, 0.9);
  sample('flight', 0, 0.41, 1.62, 0.18, 0.24 + c * 0.15);
  air(0.008, 0.25, 2172 + c * 251, 512, 0.22, 0.022);
});
varied('maul', 0.41, (c) => {
  sample('breath', 0, 0.84, 1.56 + c * 0.18);
  sample('grind', 0.061, 0.67, 1.32, 0.23, 0.13 + 0.07 * c);
  air(0.012, 0.34, 838 + 91 * c, 86, 0.4, 0.052);
  thump(0.06, 0.38, 198 + c * 31);
});
varied('dragonFire', 0.88, (c) => {
  sample('breath', 0, 0.84, 0.81 + c * 0.086);
  sample('grind', 0.008, 0.42, 1.14);
  air(0.027, 0.81, 883 + 92 * c, 101, 0.62, 0.064, 0.78);
  scatter(0.087, 38, 0.45, 2460, 0.16);
  thump(0.024, 0.51, 149);
});
varied('acid', 0.65, (c) => {
  sample('bubble', 0, 0.9, 0.59 + c * 0.04);
  sample('breath', 0.012, 0.67, 1.05);
  air(0.02, 0.58, 672, 1730, 0.34, 0.058, 0.71);
  for (let i = 0; i < 6; i++) sample('drip', random() * 0.34, 0.19, 0.51 + random() * 0.52, 0.18);
});
add('plate', 0.71, () => {
  stone(0.014, 0.67, 0.79);
  sample('clang', 0, 0.72, 1.2);
  ring(0.076, 335, 0.57, 0.23, [1, 1.69, 2.82]);
});
add('stasis', 0.88, () => {
  sample('glass', 0, 0.51, 0.82);
  tick(0.03, 492, 0.84);
  ring(0.023, 522, 0.83, 0.19, [1, 1.018, 2.4, 3.61]);
  air(0.019, 0.66, 2140, 246, 0.28, 0.06);
});
add('revive', 1.23, () => {
  // A heartbeat under the last tick of Yan's clock.
  thump(0.012, 0.55, 157);
  thump(0.185, 0.39, 191);
  tick(0.006, 713, 0.7);
  sample('breath', 0.09, 0.26, 0.82);
  air(0.021, 0.9, 310, 2190, 0.26, 0.31, 0.68);
  tone(0.092, 0.52, 227, 866, 0.12, 0.161, 2.1);
  ring(0.187, 435, 1.04, 0.22, [1, 1.5, 2.013]);
  ring(0.238, 870, 0.9, 0.086, [1, 1.005, 2.013]);
});
varied('coin', 0.29, (c) => {
  sample('latch', 0, 0.56, 1.83, 0.147, 0.09);
  sample('clang', 0.038, 0.3, 2.09 + c * 0.11, 0.17);
  for (const t of [0.012, 0.063 + c * 0.007])
    ring(t, (t < 0.03 ? 1040 : 1510) + 46 * c, 0.228, 0.11, [1, 1.624, 2.98]);
});
add('fallen', 0.93, () => {
  sample('weight', 0, 0.83, 1.03);
  sample('blades', 0.049, 0.45, 1.23);
  air(0.032, 0.83, 1333, 105, 0.36, 0.101);
  ring(0.025, 233, 0.84, 0.21, [1, 1.51, 2.2, 3.36]);
});
add('dragon', 1.6, () => {
  thump(0.005, 0.72, 182);
  sample('weight', 0, 0.78, 0.83);
  sample('cry', 0.064, 0.32, 0.37, 1.34);
  sample('breath', 0.018, 0.71, 0.46);
  air(0.025, 1.45, 510, 82, 0.53, 0.15, 0.21);
  ring(0.097, 296, 1.41, 0.23, [1, 1.49, 2.01]);
});
add('void', 1.49, () => {
  stone(0.023, 1.36, 0.79);
  sample('bubble', 0, 0.69, 0.47);
  sample('glimmer', 0.065, 0.22, 0.83);
  for (const hz of [144, 152, 288, 436]) tone(0.037, 1.42, hz, hz * 0.87, 0.16, 0.06, 2.1);
  ring(0.032, 233, 1.35, 0.19, [1, 1.54, 2.19]);
});

// A shackle tightening and catching shut on immobilization.
add('bind', 0.44, () => {
  sample('latch', 0, 0.94, 1.65, 0.18, 0.092);
  sample('grind', 0.012, 0.64, 1.34, 0.14, 0.08);
  sample('clang', 0.099, 0.65, 1.56, 0.29);
  for (const t of [0.01, 0.053, 0.105]) {
    ring(t, 890 - t * 4600, 0.22, 0.11 + t, [1, 1.67, 2.74, 3.94]);
  }
  tone(0.105, 0.29, 217, 147, 0.29);
});
add('alarm', 0.52, () => {
  for (const t of [0, 0.2]) {
    sample('latch', t, 0.36, 1.32, 0.21, 0.07);
    ring(t, 586, 0.28, 0.26, [1, 1.045, 1.89]);
    tone(t, 0.19, 306, 254, 0.135);
  }
});
add('smite', 1.14, () => {
  ring(0.031, 281, 0.95, 0.19, [1, 2.27, 3.58]);
  sample('snap', 0, 0.87, 0.74);
  sample('weight', 0, 0.8, 1.27);
  thump(0, 0.92);
  for (let i = 0; i < 7; i++) air(0.05 * i, 0.07, 3970, 170, 0.37, 0.002);
});
add('sunder', 1.79, () => {
  scatter(0.011, 31, 1.35, 2320, 0.19, 0.137);
  thump(0.41, 0.4, 122);
  sample('weight', 0, 0.91, 0.74);
  sample('grind', 0.14, 0.75, 0.84);
  sample('debris', 0.51, 0.55, 0.92);
  air(0, 1.7, 368, 54, 0.41);
});
add('recall', 0.92, () => {
  sample('glimmer', 0, 0.13, 1.12, 0.88, 0.61);
  pluck(0.012, 318, 0.62, 0.22, 0.976);
  air(0, 0.88, 311, 1528, 0.17, 0.23, 0.51);
  tone(0, 0.91, 393, 604, 0.143, 0.14, 2);
  ring(0.036, 639, 0.76, 0.103, [1, 1.011, 2.018]);
});
add('arrive', 1.04, () => {
  thump(0.022, 0.24, 201);
  crystals(0.017, 8, 0.38, 0.058);
  sample('flutter', 0, 0.27, 1.47);
  ring(0.024, 639, 0.88, 0.16, [1, 1.011, 2.018]);
  tone(0, 0.53, 876, 318, 0.21, 0.024);
});
add('summon', 1.14, () => {
  sample('sweep', 0.015, 0.36, 0.82);
  pluck(0.03, 238, 0.67, 0.36, 0.97);
  sample('glimmer', 0.089, 0.22, 1.42);
  ring(0.056, 474, 0.95, 0.19, [1, 2.013, 3.04]);
  for (const hz of [119, 238, 352]) tone(0, 1.12, hz * 0.93, hz, 0.16, 0.094, 2.4);
  air(0, 0.87, 130, 1270, 0.16);
});
add('restore', 0.51, () => {
  sample('glimmer', 0.026, 0.24, 1.22, 0.45, 0.38);
  pluck(0.021, 428, 0.44, 0.37);
  sample('drip', 0, 0.61, 1.32);
  tone(0.03, 0.4, 577, 864, 0.12, 0.024);
});
add('death', 1.63, () => {
  sample('breath', 0.071, 0.49, 0.56);
  sample('debris', 0.045, 0.36, 1.07);
  sample('weight', 0, 0.83, 0.72);
  air(0, 1.56, 1102, 59, 0.36, 0.36);
  tone(0.035, 1.45, 164, 44, 0.4, 0.02, 2.7);
});
add('kill', 0.98, () => {
  sample('snap', 0, 0.57, 0.75);
  scatter(0.046, 9, 0.4, 2441, 0.1);
  sample('clang', 0, 0.73, 1.39);
  thump(0.009, 0.68);
  ring(0.059, 391, 0.83, 0.22, [1, 1.51, 3.48]);
});
add('level', 0.82, () => {
  pluck(0.008, 311, 0.38, 0.39);
  air(0.011, 0.44, 910, 3107, 0.2, 0.107, 0.63);
  ring(0.16, 467, 0.64, 0.13);
  tone(0.01, 0.23, 307, 935, 0.13, 0.031, 1.6);
  ring(0.175, 934, 0.64, 0.16);
  sample('glass', 0.12, 0.15, 1.32, 0.49, 0.41);
});
add('buy', 0.54, () => {
  pluck(0.039, 341, 0.31, 0.23, 0.948);
  sample('latch', 0, 0.49, 1.44, 0.24, 0.096);
  for (const t of [0.048, 0.098, 0.164])
    ring(t, 1320 + random() * 315, 0.32, 0.18, [1, 1.59, 2.82]);
});
add('click', 0.143, () => {
  sample('drip', 0, 0.61, 1.76, 0.135);
  tone(0.01, 0.105, 421, 217, 0.6, 0.002);
});
add('select', 0.42, () => {
  sample('snap', 0, 0.26, 0.7);
  ring(0.019, 416, 0.37, 0.32, [1, 1.51, 3]);
  air(0, 0.25, 321, 1452, 0.13, 0.042);
});
add('victory', 1.68, () => {
  sample('flutter', 0.051, 0.55, 0.83);
  sample('clang', 0.015, 0.34, 1.01);
  sample('glimmer', 0, 0.29, 1.31);
  thump(0.061, 0.42);
  for (const f of [294, 441, 588, 881]) ring(0.06, f, 1.51, 0.19);
});
add('defeat', 1.66, () => {
  sample('debris', 0.29, 0.47, 0.95);
  ring(0.073, 135, 1.29, 0.21, [1, 2.06, 3.33]);
  sample('grind', 0, 0.91, 0.72);
  sample('weight', 0.08, 0.77, 0.79);
  tone(0.03, 1.43, 182, 60, 0.44, 0.01, 2);
});

const file = 'assets/audio/battle.mp3';
execFileSync(
  ffmpeg,
  [
    '-v',
    'error',
    '-y',
    '-f',
    'f32le',
    '-ar',
    String(rate),
    '-ac',
    '1',
    '-i',
    '-',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '160k',
    file,
  ],
  { input: Buffer.concat(tracks) },
);
const decoded = pcm(file);
if (decoded.length !== trackLength) throw Error('Unexpected encoder delay');
for (const [name, region] of Object.entries(manifest)) {
  for (const [start, length] of [region, ...(variations[name] ?? [])]) {
    let peak = 0,
      edge = 0;
    for (let i = 0; i < length; i++) {
      const amplitude = Math.abs(decoded[start + i]);
      peak = Math.max(peak, amplitude);
      if (i < 10 || i >= length - 10) edge = Math.max(edge, amplitude);
    }
    if (!(peak > 0.1 && peak < 0.95 && edge < 0.005))
      throw Error(`${name} failed decode check (peak ${peak}, edge ${edge})`);
  }
}
const table = Object.entries(manifest)
  .map(([id, [start, len]]) => '  ' + id + ': [' + start + ', ' + len + '],')
  .join('\n');
writeFileSync(
  'src/ui/soundBank.ts',
  '// Generated by scripts/build-sounds.mjs. Start and duration in source samples.\nexport const sampleRate = ' +
    rate +
    ';\nexport const regions = {\n' +
    table +
    '\n} as const;\n\nexport const variations = {\n' +
    Object.entries(variations)
      .map(
        ([id, takes]) =>
          '  ' +
          id +
          ': [\n' +
          takes.map(([start, len]) => '    [' + start + ', ' + len + '],').join('\n') +
          '\n  ],',
      )
      .join('\n') +
    '\n} as const;\n',
);
console.log(
  Object.keys(manifest).length,
  'effects,',
  tracks.length / 2,
  'takes,',
  trackLength / rate,
  'seconds',
);
