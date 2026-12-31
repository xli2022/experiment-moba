// Run with node scripts/build-sounds.mjs from the project root (requires ffmpeg).
// The recorded transients live in a single lossless mono source. Bake all layers
// offline so a ten-hero fight needs just one buffer source per sound.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const rate = 44100,
  tau = 2 * Math.PI;
function pcm(path) {
  const data = execFileSync(
    'ffmpeg',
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
  manifest = {};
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
// Play an excerpt at a fixed speed with interpolation and a softened cut.
function sample(key, at = 0, vol = 1, pitch = 1, len = 2, skip = 0) {
  const s = samples[key],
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
function add(name, duration, build) {
  mix = new Float32Array(frames(duration));
  build();
  // Short early reflections, DC rejection and smooth joins. Balance by loudest
  // 50 ms window, with a separate peak ceiling for very short transients.
  let prev = 0,
    dc = 0,
    energy = 0,
    maxEnergy = 0,
    peak = 0;
  const window = frames(0.05);
  for (let i = 0; i < mix.length; i++) {
    const v = mix[i];
    dc = 0.995 * dc + v - prev;
    prev = v;
    const wet =
      0.116 * (mix[i - 1041] || 0) -
      0.084 * (mix[i - 1694] || 0) +
      0.069 * (mix[i - 3037] || 0) +
      0.045 * (mix[i - 5092] || 0);
    const y = Math.tanh((dc + wet) * 1.45) * smooth((mix.length - i) / frames(0.046));
    mix[i] = y;
    peak = Math.max(peak, Math.abs(y));
    energy += y * y - (mix[i - window] || 0) ** 2;
    maxEnergy = Math.max(maxEnergy, energy);
  }
  if (!Number.isFinite(energy) || !peak) throw Error(name);
  const gain = Math.min(0.83 / peak, 0.23 / Math.sqrt(maxEnergy / window));
  const final = mix.map((v) => v * gain);
  const silence = new Float32Array(frames(0.065));
  manifest[name] = [trackLength + silence.length, mix.length];
  tracks.push(Buffer.from(silence.buffer), Buffer.from(final.buffer));
  trackLength += silence.length + mix.length;
}

// Fee. A stretched string, individual feather passes and a trailing ice wake.
function bow(vol = 1) {
  sample('snap', 0, vol, 1.18);
  ring(0.024, 268, 0.24, 0.13 * vol, [1, 2.06, 3.8]);
  air(0.022, 0.27, 2400, 720, 0.2 * vol, 0.043);
}
add('focus', 0.75, () => {
  sample('latch', 0, 0.52, 1.32);
  tone(0.024, 0.45, 294, 1050, 0.13, 0.12, 1.9);
  ring(0.152, 1205, 0.56, 0.17);
  air(0, 0.52, 560, 4200, 0.13, 0.095);
});
add('volley', 0.8, () => {
  bow(0.66);
  sample('flight', 0.017, 0.65, 1.48);
  for (let i = 0; i < 8; i++) {
    const t = 0.036 + i * 0.027;
    air(t, 0.31, 2100 + i * 290, 490, 0.15, 0.042, 0.2);
    tone(t, 0.185, 1070 + i * 84, 570, 0.056, 0.023);
  }
});
add('hawk', 1.48, () => {
  sample('cry', 0.035, 0.8, 1.04);
  for (let i = 0; i < 3; i++) air(0.22 * i, 0.34, 880, 124, 0.36 - i * 0.07, 0.064);
});
add('arrow', 1.28, () => {
  bow();
  thump(0.03, 0.53, 182);
  sample('glass', 0.03, 0.92, 0.81);
  air(0.03, 0.94, 2100, 180, 0.33, 0.08);
  tone(0.012, 0.76, 920, 173, 0.18, 0.055);
  crystals(0.16, 17, 0.75, 0.08);
});
// Lancelot. Dense brass overtones, metal on stone and a repeated spin pulse.
add('draw', 0.74, () => {
  sample('latch', 0, 0.92, 0.94);
  ring(0.19, 663, 0.49, 0.18, [1, 2.3, 3.61]);
  air(0.02, 0.37, 640, 3900, 0.16);
});
add('guard', 0.95, () => {
  sample('clang', 0, 0.92, 0.81);
  ring(0.07, 328, 0.81, 0.28, [1, 1.42, 2.82, 4.63]);
  thump(0.035, 0.38);
});
add('whirl', 0.53, () => {
  sample('sweep', 0, 0.98, 1.9);
  air(0.02, 0.4, 1640, 220, 0.36, 0.06);
});
add('justice', 1.62, () => {
  sample('weight', 0, 1, 0.91);
  sample('clang', 0.017, 0.61, 1.44);
  thump(0.034, 0.9, 166);
  ring(0.049, 271, 1.42, 0.34, [1, 1.49, 2.84, 4.9, 6.12]);
  sample('debris', 0.097, 0.34, 0.86);
  air(0.02, 1.09, 650, 83, 0.45, 0.07);
});
// Azura. The release arcs upwards. The separate flower opens at actual contact.
add('note', 0.61, () => {
  sample('drip', 0, 0.88, 1.15);
  tone(0.02, 0.44, 510, 1420, 0.18, 0.06, 2.8);
  air(0.02, 0.49, 750, 3500, 0.09);
});
add('lotus', 1.13, () => {
  sample('bubble', 0, 0.77, 1.3);
  sample('glimmer', 0.045, 0.24, 1.32);
  for (const f of [486, 491, 729, 973]) tone(0.02, 0.94, f * 0.68, f, 0.107, 0.11, 2.4);
  air(0, 0.82, 340, 1740, 0.11);
});
add('beat', 0.9, () => {
  sample('bubble', 0, 0.71, 0.79);
  thump(0, 0.62, 224);
  ring(0.025, 186, 0.8, 0.26);
  ring(0.191, 186, 0.59, 0.15);
  air(0.02, 0.66, 1950, 330, 0.18);
});
add('encore', 1.58, () => {
  sample('flutter', 0, 0.42, 0.83);
  sample('glimmer', 0.09, 0.22, 1.11);
  for (const f of [313, 470, 626, 942]) {
    tone(0, 0.22, f * 0.62, f, 0.14, 0.06, 0.29);
    tone(0.183, 1.32, f, f * 0.992, 0.12, 0.082, 3);
  }
  air(0, 1.29, 1384, 193, 0.29, 0.18);
  ring(0.35, 1252, 1.05, 0.093);
});
// Masamune. Five staggered attacks, smoke pressure and a spinning steel edge.
add('knives', 0.55, () => {
  for (let i = 0; i < 5; i++) {
    const t = i * 0.029;
    sample('blades', t, 0.44, 1.23 + i * 0.066, 0.141, 0.071);
    air(t, 0.21, 4300, 288, 0.17, 0.012);
  }
  thump(0.092, 0.28, 229);
});
add('shroud', 1.41, () => {
  sample('bubble', 0, 0.62, 0.74);
  sample('breath', 0.04, 0.32, 0.63);
  air(0, 1.3, 2400, 135, 0.33, 0.07, 0.61);
  air(0.32, 0.85, 620, 100, 0.26, 0.27);
});
add('star', 0.73, () => {
  sample('blades', 0, 0.83, 1.37);
  for (let i = 0; i < 5; i++) {
    tone(0.082 * i, 0.11, 1900 - 123 * i, 864, 0.086, 0.009);
    air(0.082 * i, 0.14, 2900, 820, 0.16, 0.021);
  }
});
add('dash', 0.67, () => {
  air(0, 0.41, 3280, 164, 0.49, 0.058);
  sample('latch', 0.014, 0.8, 1.82);
  tone(0.08, 0.37, 253, 59, 0.23);
  sample('sweep', 0.12, 0.54, 1.94);
});
// Efrigid. Sharp initial fractures give way to granular crackles and low rumbles.
add('shard', 0.69, () => {
  sample('glass', 0, 0.63, 1.61);
  sample('snap', 0, 0.67, 1.28);
  crystals(0.04, 12, 0.32, 0.14);
  air(0, 0.38, 880, 3020, 0.23, 0.041);
});
add('ring', 1.06, () => {
  sample('grind', 0, 0.74, 1.71, 1, 0.07);
  air(0.04, 0.72, 260, 2880, 0.31, 0.12);
  crystals(0.012, 38, 0.73, 0.17);
  ring(0.06, 831, 0.97, 0.13);
});
add('claw', 1.18, () => {
  sample('grind', 0, 0.87, 1.1);
  sample('debris', 0.129, 0.54, 1.26);
  for (let i = 0; i < 5; i++) air(0.152 * i, 0.26, 277, 1452, 0.24, 0.022);
  crystals(0.07, 22, 0.81, 0.09);
});
add('tomb', 1.75, () => {
  thump(0.01, 1, 206);
  sample('grind', 0, 0.85, 0.71, 0.99, 0.15);
  sample('weight', 0.032, 0.68, 1.21);
  air(0.04, 1.67, 395, 2100, 0.34, 0.13);
  crystals(0.029, 55, 1.12, 0.22);
  sample('debris', 0.45, 0.49, 0.96);
  ring(0.19, 628, 1.42, 0.17);
});

add('flower', 0.86, () => {
  sample('drip', 0, 0.47, 0.81);
  ring(0.031, 692, 0.81, 0.25);
  ring(0.103, 1038, 0.68, 0.13);
  air(0, 0.5, 460, 1470, 0.17, 0.036);
});
add('return', 0.57, () => {
  air(0, 0.46, 315, 3100, 0.41, 0.12);
  sample('sweep', 0, 0.76, 1.73);
});
add('execute', 0.72, () => {
  sample('blades', 0, 0.8, 1.66);
  sample('clang', 0.07, 0.88, 1.59);
  thump(0.08, 0.67);
  air(0.16, 0.46, 2400, 340, 0.25);
});
add('blink', 0.65, () => {
  sample('bubble', 0, 0.66, 1.8);
  crystals(0, 22, 0.34, 0.15);
  tone(0, 0.41, 925, 221, 0.16);
});
add('charge', 0.44, () => {
  air(0, 0.44, 230, 1870, 0.21, 0.38);
  tone(0, 0.44, 173, 591, 0.24, 0.34, 0.26);
  sample('breath', 0, 0.52, 1.4);
});
add('freeze', 0.39, () => {
  air(0, 0.39, 340, 2260, 0.28, 0.24);
  crystals(0.06, 9, 0.23, 0.084);
});
add('rise', 0.49, () => {
  air(0, 0.49, 620, 1760, 0.11, 0.42);
  for (const f of [312, 468, 624]) tone(0, 0.49, f * 0.46, f, 0.11, 0.4, 0.31);
});
add('bow', 0.33, () => bow());
add('flurry', 0.42, () => {
  bow(0.85);
  sample('flight', 0.013, 0.64, 1.92);
});
add('steel', 0.45, () => {
  air(0, 0.3, 1770, 149, 0.4, 0.05);
  sample('clang', 0.04, 0.6, 1.88);
});
add('slice', 0.31, () => {
  air(0, 0.26, 3210, 310, 0.32, 0.03);
  sample('blades', 0, 0.6, 1.8, 0.25);
});
add('spark', 0.41, () => {
  sample('drip', 0, 0.7, 1.54);
  tone(0.02, 0.32, 790, 440, 0.12);
});
add('icicle', 0.39, () => {
  sample('glass', 0, 0.7, 1.29);
  crystals(0.01, 5, 0.13, 0.14);
});
add('spin', 0.31, () => {
  air(0, 0.29, 1440, 152, 0.47, 0.054);
  tone(0.01, 0.21, 416, 90, 0.083);
  sample('sweep', 0, 0.48, 2.2, 0.25, 0.015);
});
add('hit', 0.26, () => {
  sample('snap', 0, 0.43, 0.92);
  thump(0.011, 0.39, 239);
});
add('critical', 0.44, () => {
  sample('snap', 0, 0.68, 0.73);
  sample('weight', 0, 0.47, 1.72);
  thump(0.016, 0.47);
});
add('hurt', 0.29, () => {
  sample('weight', 0, 0.65, 1.93);
  thump(0.004, 0.52, 190);
});
add('iceBreak', 0.58, () => {
  sample('snap', 0, 0.43, 0.84);
  sample('debris', 0.03, 0.28, 1.91);
  crystals(0, 18, 0.31, 0.11);
});
add('tower', 0.62, () => {
  sample('bubble', 0, 0.75, 0.86);
  air(0.03, 0.49, 1860, 191, 0.32, 0.07);
  tone(0.01, 0.47, 382, 97, 0.21);
});
add('alarm', 0.52, () => {
  for (const t of [0, 0.2]) ring(t, 586, 0.28, 0.32, [1, 1.045, 1.89]);
});
add('smite', 1.14, () => {
  sample('snap', 0, 0.87, 0.74);
  sample('weight', 0, 0.8, 1.27);
  thump(0, 0.92);
  for (let i = 0; i < 7; i++) air(0.05 * i, 0.07, 3970, 170, 0.37, 0.002);
});
add('sunder', 1.79, () => {
  sample('weight', 0, 0.91, 0.74);
  sample('grind', 0.14, 0.75, 0.84);
  sample('debris', 0.51, 0.55, 0.92);
  air(0, 1.7, 368, 54, 0.41);
});
add('recall', 0.92, () => {
  air(0, 0.88, 311, 1528, 0.14, 0.23);
  tone(0, 0.91, 291, 645, 0.13, 0.14, 2);
  ring(0.08, 872, 0.7, 0.06);
});
add('arrive', 1.04, () => {
  sample('flutter', 0, 0.49, 1.47);
  ring(0.024, 578, 0.88, 0.13);
  tone(0, 0.53, 876, 243, 0.21, 0.024);
});
add('summon', 1.14, () => {
  sample('glimmer', 0, 0.29, 1.42);
  ring(0.056, 474, 0.95, 0.28);
  air(0, 0.87, 130, 1270, 0.16);
});
add('restore', 0.51, () => {
  sample('drip', 0, 0.61, 1.32);
  tone(0.03, 0.4, 577, 864, 0.12, 0.024);
});
add('death', 1.63, () => {
  sample('weight', 0, 0.83, 0.72);
  air(0, 1.56, 1102, 59, 0.36, 0.36);
  tone(0.035, 1.45, 164, 44, 0.4, 0.02, 2.7);
});
add('kill', 0.98, () => {
  sample('clang', 0, 0.73, 1.39);
  thump(0.009, 0.68);
  ring(0.059, 391, 0.83, 0.22, [1, 1.51, 3.48]);
});
add('level', 0.82, () => {
  tone(0.01, 0.23, 307, 935, 0.13, 0.031, 1.6);
  ring(0.175, 934, 0.64, 0.16);
  sample('glass', 0.12, 0.76, 1.24);
});
add('buy', 0.54, () => {
  sample('latch', 0, 0.49, 1.44);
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
  sample('glimmer', 0, 0.29, 1.31);
  thump(0.061, 0.42);
  for (const f of [294, 441, 588, 881]) ring(0.06, f, 1.51, 0.19);
});
add('defeat', 1.66, () => {
  sample('grind', 0, 0.91, 0.72);
  sample('weight', 0.08, 0.77, 0.79);
  tone(0.03, 1.43, 182, 60, 0.44, 0.01, 2);
});

const file = 'assets/audio/battle.mp3';
execFileSync(
  'ffmpeg',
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
const table = Object.entries(manifest)
  .map(([id, [start, len]]) => '  ' + id + ': [' + start + ', ' + len + '],')
  .join('\n');
writeFileSync(
  'src/ui/soundBank.ts',
  '// Generated by scripts/build-sounds.mjs. Start and duration in source samples.\nexport const sampleRate = ' +
    rate +
    ';\nexport const regions = {\n' +
    table +
    '\n} as const;\n',
);
console.log(Object.keys(manifest).length, 'effects,', trackLength / rate, 'seconds');
