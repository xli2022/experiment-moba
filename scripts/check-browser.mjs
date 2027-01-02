import { chromium, webkit } from 'playwright-core';
import { preview, runnerImport } from 'vite';
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { checkMobile } from './check-mobile.mjs';

const { regions, sampleRate, variations } = (await runnerImport(resolve('src/ui/soundBank.ts')))
  .module;
const { voiceRegions, voiceRate } = (await runnerImport(resolve('src/ui/voiceBank.ts'))).module;
const { original, plays, analyst } = (await runnerImport(resolve('src/ui/commentaryBank.ts')))
  .module;
const { live } = (await runnerImport(resolve('src/ui/liveBank.ts'))).module;
const { lines } = (await runnerImport(resolve('src/ui/heroVoice.ts'))).module;

// A local Nostr test relay handles only signaling. Game traffic still uses the
// browser's actual RTCPeerConnection and Trystero data channels.
async function signaling(context, subs, limited) {
  await context.routeWebSocket(/^wss:\/\//, (socket) => {
    // The third player can only reach one backup relay. Lose its first
    // message too, so discovery has to retry without another Join click.
    if (limited && new URL(socket.url()).hostname !== 'nos.lol') return;
    let dropFirst = limited;
    const filters = new Map();
    subs.set(socket, filters);
    socket.onClose(() => subs.delete(socket));
    socket.onMessage((data) => {
      const [type, arg, ...rules] = JSON.parse(data);
      if (type === 'REQ') {
        filters.set(arg, rules);
        socket.send(JSON.stringify(['EOSE', arg]));
      } else if (type === 'CLOSE') filters.delete(arg);
      else if (type === 'EVENT') {
        if (JSON.parse(arg.content).candidate) errors.push('Received an unbundled ICE candidate');
        socket.send(JSON.stringify(['OK', arg.id, true, '']));
        if (dropFirst) {
          dropFirst = false;
          return;
        }
        for (const [target, all] of subs) {
          if (target.url() !== socket.url()) continue;
          for (const [id, rs] of all) {
            if (
              rs.some(
                (rule) =>
                  rule.kinds.includes(arg.kind) &&
                  arg.tags.some(([k, v]) => rule['#' + k]?.includes(v)),
              )
            )
              target.send(JSON.stringify(['EVENT', id, arg]));
          }
        }
      }
    });
  });
}
const server = await preview({ preview: { host: '127.0.0.1', port: 5189, open: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: 'chrome' }),
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
});
const errors = [];
const snap = async (page, name) =>
  page.screenshot({ path: '.checks/' + name + '.jpg', quality: 90 });

async function observation(page) {
  // Verify what the observer actually sent to Web Audio, including the
  // caption, playback bounds and cancellation of the playing source.
  await page.evaluate(
    (banks) => {
      window.lines = [];
      window.checks = [];
      window.turns = [];
      const checked = new Set();
      const decode = BaseAudioContext.prototype.decodeAudioData;
      BaseAudioContext.prototype.decodeAudioData = async function (data) {
        const buffer = await decode.call(this, data);
        const bank = banks.find(
          (rows) => Math.abs(buffer.duration - rows.at(-1)[0] - rows.at(-1)[1]) < 0.2,
        );
        if (bank) {
          const pcm = buffer.getChannelData(0);
          const rate = buffer.sampleRate;
          for (const [t, d, text] of bank) {
            if (
              t + d > buffer.duration ||
              !pcm.subarray(t * rate, (t + d) * rate).some((v) => Math.abs(v) > 0.03)
            )
              window.checks.push(text);
          }
          checked.add(bank);
          window.checked = checked.size;
        }
        return buffer;
      };
      const start = AudioBufferSourceNode.prototype.start;
      const stop = AudioBufferSourceNode.prototype.stop;
      const tracks = new WeakSet();
      AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
        const bank = banks.find(
          (rows) => Math.abs(this.buffer.duration - rows.at(-1)[0] - rows.at(-1)[1]) < 0.2,
        );
        if (bank) {
          const take = bank.find(([t, d]) => t === offset && d === duration);
          if (!take) throw Error('Invalid commentary region');
          window.turns.push({
            start: this.context.currentTime,
            duration,
            track: banks.indexOf(bank),
            text: take[2],
          });
          tracks.add(this);
          window.lines.push(take[2]);
        }
        return start.apply(this, arguments);
      };
      AudioBufferSourceNode.prototype.stop = function () {
        if (tracks.has(this)) window.lines.push(null);
        return stop.apply(this, arguments);
      };
      window.restoreAudio = () => {
        BaseAudioContext.prototype.decodeAudioData = decode;
        AudioBufferSourceNode.prototype.start = start;
        AudioBufferSourceNode.prototype.stop = stop;
      };
    },
    [
      ...[original, plays, analyst].map((bank) => Object.values(bank)),
      Object.values(live).map(([start, length, , text]) => [start, length, text]),
    ],
  );
  await page.click('[data-do=observe]');
  await page.waitForSelector('#caption');
  const opening = await page.textContent('#caption');
  const lines = () => page.evaluate(() => window.lines);
  await page.waitForFunction(() => window.lines.length > 0);
  assert.deepEqual(await lines(), [opening]);
  await page.click('[data-do=narration]');
  assert.equal((await lines()).at(-1), null);
  await page.click('[data-do=narration]');
  assert.equal(await page.locator('#arena .hud, #arena [data-skill]').count(), 0);
  for (const key of ['p', 'b', 'q', 'Shift+w', '1', 'ArrowRight']) await page.keyboard.press(key);
  assert(await page.locator('#modal').isHidden());
  await page.keyboard.down('Tab');
  assert.equal(await page.locator('#board .stat:not(.heading) small:text-is("AI")').count(), 10);
  assert.equal(await page.locator('#board .mine').count(), 0);
  const matchup = async () => {
    const names = await page
      .locator('#board .stat > span:first-child > img')
      .evaluateAll((portraits) => portraits.map((p) => p.alt));
    assert.equal(names.length, 10);
    assert.equal(new Set(names).size, 10);
    return [names.slice(0, 5).sort().join(','), names.slice(5).sort().join(',')].sort();
  };
  const firstMatchup = await matchup();
  const headings = await page.locator('#board .heading strong').allTextContents();
  assert.deepEqual(
    headings.map((text) => text.split(' · ')[0]),
    ['Blue', 'Red'],
  );
  await page.keyboard.up('Tab');
  await page.locator('#mini').click({ button: 'right' });
  await page.waitForSelector('#camera[aria-pressed=false]');
  await page.keyboard.press('Space');
  await page.waitForSelector('#camera[aria-pressed=true]');
  await page.mouse.move(600, 300);
  await page.mouse.down();
  await page.mouse.move(675, 385);
  await page.mouse.up();
  await page.waitForSelector('#camera[aria-pressed=false]');
  await page.click('#camera');
  await page.waitForSelector('#camera[aria-pressed=true]');
  await page.waitForFunction(
    () =>
      window.checked === 4 &&
      window.turns.some((t) => t.track === 2) &&
      document.querySelector('.callHeading strong').textContent === 'Bottom lane' &&
      window.lines.at(-1) === document.querySelector('#caption').textContent,
    null,
    { timeout: 40000 },
  );
  const { checks, turns } = await page.evaluate(() => ({
    checks: window.checks,
    turns: window.turns,
  }));
  assert.deepEqual(checks, []);
  const analystTurn = turns.findLastIndex((turn) => turn.track === 2);
  const handoff =
    turns[analystTurn + 1].start - turns[analystTurn].start - turns[analystTurn].duration;
  assert(handoff >= -0.05 && handoff < 1.25, 'Commentary handoff ' + handoff);
  assert.equal((await lines()).at(-1), await page.textContent('#caption'));
  assert.match(await page.textContent('#callDetail'), /Blue .* and /);
  await snap(page, 'observation');
  await page.click('#arena [data-do=sound]');
  assert.equal((await lines()).at(-1), null);
  assert(await page.locator('[data-do=narration]').isDisabled());
  await page.click('#arena [data-do=sound]');
  await page.setViewportSize({ width: 390, height: 844 });
  await snap(page, 'observation-mobile');
  const map = await page.locator('#mini').boundingBox();
  const panel = await page.locator('#commentary').boundingBox();
  assert(
    map && panel && map.y + map.height <= panel.y && panel.x >= 0 && panel.x + panel.width <= 390,
  );
  const gap = await page.evaluate(() => {
    document.querySelector('.callHeading strong').textContent = 'First blood revisited';
    document.querySelector('.callHeading small').textContent = 'Captions only';
    document.querySelector('#caption').textContent =
      'Blue’s Masamune, 12 kills, 4 deaths, 15 assists. Remember the start? More deaths than kills. Now it’s the other way around.';
    document.querySelector('#callDetail').textContent =
      'Blue’s Masamune · 12/4/15 K/D/A · first blood at 02:05';
    return (
      document.querySelector('#commentary').getBoundingClientRect().top -
      document.querySelector('#mini').getBoundingClientRect().bottom
    );
  });
  assert(gap > 0, 'Long commentary overlaps the minimap');
  await page.keyboard.press('Escape');
  const paused = await page.textContent('#time');
  await page.waitForTimeout(1150);
  assert.equal(await page.textContent('#time'), paused);
  await page.click('#modal [data-do=controls]');
  await page.waitForSelector('#dialogTitle:text-is("Observation")');
  await page.keyboard.press('Escape');
  await page.click('[data-do=leave]');
  await page.click('[data-do=exit]');

  // With no browser voice, a missing analyst bank must not mute the host.
  const missingAnalyst = '**/commentary-analyst*.mp3';
  await page.route(missingAnalyst, (route) => route.abort());
  await page.evaluate(() => {
    window.lines = [];
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined });
  });
  await page.click('[data-do=observe]');
  await page.waitForFunction(() => window.lines.filter(Boolean).length >= 2);
  assert(await page.locator('[data-do=narration]').isEnabled());
  assert.equal((await lines()).at(-1), await page.textContent('#caption'));
  await page.keyboard.down('Tab');
  assert.notDeepEqual(await matchup(), firstMatchup);
  await page.keyboard.up('Tab');
  await page.keyboard.press('Escape');
  await page.click('[data-do=leave]');
  await page.click('[data-do=exit]');
  await page.unroute(missingAnalyst);

  await page.evaluate(() => {
    window.restoreAudio();
    window.lines = [];
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [],
        speak: (line) => window.lines.push(line.text),
        cancel: () => window.lines.push(null),
      },
    });
  });
  await page.evaluate(() => {
    const decoder = window.OfflineAudioContext;
    window.restoreDecoder = () => (window.OfflineAudioContext = decoder);
    window.OfflineAudioContext = class {
      constructor() {
        throw new DOMException('Sample rate unavailable', 'NotSupportedError');
      }
    };
  });
  await page.click('[data-do=observe]');
  await page.waitForFunction(() => window.lines.length > 0);
  assert.deepEqual(await lines(), [opening]);
  await page.keyboard.press('Escape');
  await page.click('[data-do=leave]');
  await page.click('[data-do=exit]');
  await page.evaluate(() => {
    window.restoreDecoder();
    window.lines = [];
  });
  const missing = '**/commentary*.mp3';
  await page.route(missing, (route) => route.abort());
  await page.click('[data-do=observe]');
  await page.waitForFunction(() => window.lines.length > 0);
  assert.deepEqual(await lines(), [opening]);
  await page.keyboard.press('Escape');
  assert.equal((await lines()).at(-1), null);
  await page.click('[data-do=leave]');
  await page.click('[data-do=exit]');
  await page.evaluate(() => Object.defineProperty(window, 'speechSynthesis', { value: undefined }));
  await page.click('[data-do=observe]');
  await page.waitForSelector('#caption');
  assert.equal(await page.textContent('#caption'), opening);
  await page.waitForSelector('[data-do=narration]:disabled');
  await page.unroute(missing);
  await page.keyboard.press('Escape');
  await page.click('[data-do=leave]');
  await page.click('[data-do=exit]');
  await page.setViewportSize({ width: 1366, height: 768 });
  console.log(
    'observation, live recordings, free camera, narration controls, speech and captions fallback passed',
  );
}

async function solo() {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const music = (duration, resumed = false) =>
    page.waitForFunction(
      ({ duration, resumed }) => {
        if (!duration) return window.loops.size === 0;
        const [loop] = window.loops;
        return (
          window.loops.size === 1 &&
          Math.abs(loop.duration - duration) < 0.1 &&
          (resumed ? loop.offset > 0 : loop.offset === 0)
        );
      },
      { duration, resumed },
    );
  const hear = (hero, event) =>
    page.waitForFunction(
      (offsets) => offsets.some((offset) => window.clips.includes(offset)),
      lines[hero][event].map(([start]) => start / voiceRate),
    );
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(16000);
  try {
    await page.addInitScript(() => {
      // Every detailed body has a mesh with over 10,000 triangles. None of
      // the animated fallbacks do. Wait for an actual draw before the snapshot.
      const gl = WebGL2RenderingContext.prototype;
      const draw = gl.drawElements;
      gl.drawElements = function (mode, count) {
        if (mode === this.TRIANGLES && count > 30000) {
          const selection = document.querySelector('#selection');
          if (selection && !selection.hidden) window.detailedHero = selection.dataset.current;
        }
        return draw.apply(this, arguments);
      };
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Site storage disabled', 'SecurityError');
        },
      });
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const intro = document.querySelector('#intro video');
      return intro?.videoWidth > 0 && !intro.paused && intro.currentTime > 0.25;
    });
    // Inspect the decoded production banks without playing spells in the lobby.
    await page.evaluate(() => {
      const start = AudioBufferSourceNode.prototype.start;
      window.clips = [];
      window.loops = new Set();
      AudioBufferSourceNode.prototype.start = function (when, offset) {
        if (this.loop) {
          const loop = { duration: this.buffer.duration, offset };
          window.loops.add(loop);
          this.addEventListener('ended', () => window.loops.delete(loop));
        } else {
          window.bank = this.buffer;
          window.clips.push(offset);
        }
        return start.apply(this, arguments);
      };
      window.stopListening = () => {
        AudioBufferSourceNode.prototype.start = start;
        delete window.bank;
      };
    });
    await snap(page, 'intro');
    assert.equal(await page.locator('#introSound').count(), 0, 'intro has no mute button');
    await page.click('#intro');
    await page.waitForSelector('#intro', { state: 'detached' });
    await page.waitForSelector('#loader', { state: 'hidden' });
    assert.equal(await page.title(), 'Pridefall');
    await music(55.57);
    await page.click('[data-do=sound]');
    await music(0);
    await page.click('[data-hero=lancelot]');
    assert.deepEqual(await page.evaluate(() => window.clips), [], 'mute blocks selection sound');
    await page.click('[data-do=sound]');
    await page.waitForFunction(() => window.clips.length > 0);
    await music(55.57, true);
    const releases = [...Object.values(regions), ...Object.values(variations).flat()];
    const audible = (clips, rate) =>
      page.evaluate(
        ({ releases, sampleRate }) => {
          const samples = window.bank.getChannelData(0);
          const scale = window.bank.sampleRate / sampleRate;
          return releases.filter(([start, length]) =>
            samples
              .subarray(Math.round(start * scale), Math.round((start + length) * scale))
              .some((v) => Math.abs(v) > 0.03),
          ).length;
        },
        { releases: clips, sampleRate: rate },
      );
    assert.equal(await audible(releases, sampleRate), releases.length);
    await page.keyboard.press('ArrowRight');
    await hear('azura', 'select');
    const voices = Object.values(voiceRegions).flatMap(Object.values);
    assert.equal(await audible(voices, voiceRate), voices.length);
    await page.evaluate(() => {
      window.clips = [];
    });
    for (const key of 'qwer') await page.keyboard.press(key);
    assert.deepEqual(await page.evaluate(() => window.clips), []);
    assert(await page.locator('#tip').isHidden());
    await page.click('[data-do=rooms]');
    await page.click('#tabs');
    await page.fill('#player', 'Ranger');
    await page.click('#create');
    await page.waitForSelector('#start');
    await page.keyboard.press('Escape');
    await page.click('[data-do=rooms]');
    assert.equal(await page.inputValue('#player'), 'Ranger');
    await page.keyboard.press('Escape');
    console.log('startup, sound and local lobby without site storage passed');
    const checkRoster = async () => {
      const positions = await page.locator('footer [data-hero]').evaluateAll((buttons) =>
        buttons.map((button) => {
          const { x, y, width, height } = button.getBoundingClientRect();
          return { x: x + width / 2, y: y + height / 2 };
        }),
      );
      const { width, height } = page.viewportSize();
      assert.equal(positions.length, 10);
      if (width < 600) {
        const rows = [positions.slice(0, 5), positions.slice(5, 10)];
        assert(rows[1][0].y > rows[0][0].y + 20);
        for (const row of rows) {
          assert(
            row.every(
              (p, i) =>
                p.y > height * 0.72 &&
                Math.abs(p.y - row[0].y) < 1 &&
                (i === 0 || p.x > row[i - 1].x),
            ),
          );
        }
      } else {
        assert(
          positions.every(
            (p, i) =>
              p.y > height * 0.78 &&
              Math.abs(p.y - positions[0].y) < 1 &&
              (i === 0 || p.x > positions[i - 1].x),
          ),
        );
      }
      assert.equal(await page.locator('footer .actions button').count(), 2);
      assert(
        await page
          .locator('header nav')
          .evaluate((nav) => nav.getBoundingClientRect().right <= innerWidth),
      );
    };
    await checkRoster();
    const portraits = await page
      .locator('[data-hero] img')
      .evaluateAll((images) => images.map((img) => img.src));
    assert.equal(new Set(portraits).size, 10);
    assert(portraits.every((url) => url.endsWith('.webp') && !url.startsWith('data:')));
    const skills = new Set();
    for (const name of [
      'Lancelot',
      'Azura',
      'Masamune',
      'Efrigid',
      'Connie',
      'Leif',
      'Yan',
      'Hogan',
      'Bolton',
      'Fee',
    ]) {
      const id = name.toLowerCase();
      await page.click('[data-hero=' + id + ']');
      await hear(id, 'select');
      assert.equal(await page.locator('h1').textContent(), name);
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.portrait img')].every((img) => img.naturalWidth > 0),
      );
      const buttons = await page.locator('#heroInfo .ability').evaluateAll((items) =>
        items.map((b) => {
          window.clips = [];
          b.focus();
          b.click();
          const tip = document.querySelector('#tip');
          const title =
            tip.checkVisibility({ visibilityProperty: true }) &&
            tip.querySelector('strong')?.textContent;
          b.blur();
          return { label: b.getAttribute('aria-label'), title, clips: window.clips };
        }),
      );
      for (const { label, title, clips } of buttons) {
        assert.equal(title, label.split(' · ')[1]);
        assert.deepEqual(clips, [], 'unexpected lobby sound for ' + label);
        skills.add(label);
      }
      const passiveTip = await page.locator('#heroInfo .heroTrait').evaluate((b) => {
        b.focus();
        const text = document.querySelector('#tip')?.textContent ?? '';
        b.blur();
        return text;
      });
      assert(
        !/\b(Ashe|Garen|Seraphine|Akali|Lissandra|Tristana|Ornn|Zilean|Olaf|Xerath|LoL)\b/i.test(
          passiveTip,
        ),
        'passive tip mentions a League hero: ' + passiveTip,
      );
      await page.waitForFunction((hero) => window.detailedHero === hero, id);
      await snap(page, id === 'fee' ? 'select' : id);
    }
    assert.equal(skills.size, 40);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('[data-hero=masamune]');
    await page.waitForFunction(() => window.detailedHero === 'masamune');
    await snap(page, 'mobile');
    await checkRoster();
    for (const button of await page.locator('[data-hero]').all()) {
      const rect = await button.boundingBox();
      assert(rect && rect.x >= 0 && rect.x + rect.width <= 390);
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.click('[data-hero=fee]');
    await page.waitForFunction(() => window.detailedHero === 'fee');
    console.log(
      'ten detailed heroes, portraits, forty silent skill descriptions and mobile selector passed',
    );
    await page.click('[data-do=play]');
    await page.waitForSelector('.hud');
    await music(59.99);
    assert.equal(await page.locator('#objective strong').textContent(), 'Pridefall Kingdom');
    await snap(page, 'start');
    const team = await page
      .locator('.teamBar img, .identity img')
      .evaluateAll((imgs) => imgs.map((img) => img.src));
    assert.equal(new Set(team).size, 5);
    assert(team.every((src) => portraits.includes(src)));
    await page.keyboard.press('p');
    await page.waitForSelector('.store');
    await music(0);
    assert.equal(await page.locator('.shopTabs button').count(), 6);
    await page.keyboard.press('Tab');
    assert(await page.locator('.store .close:focus').count());
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    assert(await page.locator('.shopTabs [data-tab=starter].active:focus').count());
    await page.click('[data-tab=recommended]');
    assert(
      !/\b(Ashe|Garen|Seraphine|Akali|Lissandra|Tristana|Ornn|Zilean|Olaf|Xerath|LoL)\b/i.test(
        (await page.locator('.catalog').textContent()) ?? '',
      ),
      'shop recommended shelf mentions a League hero',
    );
    const beforeTrade = await page.locator('#time').textContent();
    await page.click('[data-trade=buy]');
    await page.waitForSelector('[data-slot="0"]');
    assert.equal(await page.locator('#time').textContent(), beforeTrade);
    await page.locator('[data-item="0"]').first().click();
    assert.equal(
      (await page.locator('.inspection').innerText()).match(/Consume to restore/g)?.length,
      1,
    );
    await page.locator('[data-tab="boots"]').click();
    await page.locator('[data-item="31"]').first().click();
    assert.match(await page.locator('.inspection').textContent(), /Berserker's Greaves/);
    await snap(page, 'shop');
    await page.setViewportSize({ width: 390, height: 844 });
    await snap(page, 'shop-mobile');
    assert(await page.locator('.store').evaluate((e) => e.scrollWidth <= e.clientWidth));
    const hud = await page.locator('.hud').boundingBox();
    const mini = await page.locator('#mini').boundingBox();
    assert(hud && hud.x >= 0 && hud.x + hud.width <= 390 && hud.y + hud.height <= 844);
    assert(mini && mini.y + mini.height <= hud.y);
    await page.setViewportSize({ width: 1024, height: 768 });
    const bag = await page.locator('#equipped').boundingBox();
    const tabletMap = await page.locator('#mini').boundingBox();
    assert(bag && tabletMap && bag.x + bag.width <= tabletMap.x);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.click('[data-slot="0"]');
    await page.click('[data-trade=sell]');
    await page.waitForSelector('[data-slot="0"]', { state: 'detached' });
    await page.keyboard.press('Escape');
    await music(59.99, true);
    await page.click('[data-learn="1"]');
    await page.waitForSelector('.ranks .filled');
    assert.equal(await page.locator('[data-learn]:visible').count(), 0);
    console.log('shop, LoL items, selling and skill ranks passed');
    await page.keyboard.press('a');
    await page.waitForSelector('#status:has-text("Click to attack-move")');
    await page.mouse.click(890, 300);
    await page.keyboard.press('s');
    await page.waitForSelector('#status:has-text("Holding fire")');
    const map = await page.locator('#mini').boundingBox();
    assert(map);
    await page.mouse.click(map.x + map.width * 0.5, map.y + map.height * 0.5, { button: 'right' });
    await hear('fee', 'move');
    const elapsed = await page.locator('#time').textContent();
    await page.waitForFunction((start) => {
      const seconds = (clock) => clock.split(':').reduce((n, v) => n * 60 + Number(v), 0);
      // Leave the four-second gap between movement and the next spoken line.
      return seconds(document.querySelector('#time').textContent) >= seconds(start) + 5;
    }, elapsed);
    await page.mouse.move(1080, 116);
    await page.keyboard.down('w');
    await snap(page, 'match');
    await page.evaluate(() => {
      window.clips = [];
    });
    await page.keyboard.up('w');
    await page.waitForSelector('.hud [data-skill="1"].unavailable span:not(:empty)');
    assert(await page.locator('.hud [data-skill="1"].cooling').isVisible());
    await page.waitForFunction(
      (offset) => window.clips.includes(offset),
      regions.volley[0] / sampleRate,
    );
    await hear('fee', 'cast');
    await page.keyboard.press('p');
    await page.waitForSelector('.store');
    await page.waitForSelector('[data-do=shopRecall]');
    const now = await page.locator('#time').textContent();
    await page.waitForTimeout(1200);
    assert.equal(await page.locator('#time').textContent(), now, 'solo shop pauses simulation');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      window.detailedHero = undefined;
    });
    await page.click('[data-do=leave]');
    await page.click('[data-do=exit]');
    await music(55.57);
    await page.evaluate(() => window.stopListening());
    console.log('World 1 loops, pause, mute, hero voice bank and local movement passed');
    assert.equal(
      await page.locator('#intro').count(),
      0,
      'returning to selection does not replay intro',
    );
    await page.waitForFunction(() => window.detailedHero === 'fee');
    await observation(page);
    await page.click('[data-hero=lancelot]');
    await page.click('[data-do=play]');
    await page.waitForSelector('.hud');
    assert.equal(await page.locator('#hpText').textContent(), '690 / 690');
    await page.keyboard.press('Shift+w');
    await page.waitForSelector('.skillSlot:nth-child(2) .ranks .filled');
    console.log('solo movement, attack-move, holding, aiming, casting, pause and rematch passed');
  } finally {
    await page.close();
  }
}
async function multiplayer(mode) {
  const names = ['Ranger', 'Knight', 'Scout'];
  const heroes = ['efrigid', 'azura', 'fee'];
  const contexts = await Promise.all(
    Array.from({ length: mode === 'online' ? names.length : 1 }, () =>
      browser.newContext({ viewport: { width: 1070, height: 676 } }),
    ),
  );
  const subs = new Map();
  await Promise.all(contexts.map((context, i) => signaling(context, subs, i === 2)));
  const pages = await Promise.all(names.map((_, i) => (contexts[i] ?? contexts[0]).newPage()));
  const [host, guest, third] = pages;
  try {
    await Promise.all(
      pages.map(async (page, i) => {
        page.setDefaultTimeout(23000);
        page.on('pageerror', (e) => {
          console.error(e);
          errors.push(e.message);
        });
        page.on('console', (m) => {
          if (m.type() === 'error') console.log('console', m.text().slice(0, 190));
        });
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        if (i) await page.keyboard.press('Escape');
        else await page.click('#skipIntro');
        await page.waitForSelector('#intro', { state: 'detached' });
        await page.waitForSelector('#loader', { state: 'hidden' });
        await page.click('[data-hero=' + heroes[i] + ']');
        await page.click('[data-do=rooms]');
        await page.click('#' + mode);
        await page.fill('#player', names[i]);
      }),
    );
    await host.click('#create');
    const code = (await host.locator('#copy').textContent()).trim();
    console.log(mode, 'created');
    const join = async (page) => {
      await page.fill('#code', code);
      await page.click('#join');
      await page.waitForSelector('#swap, #notice:not([hidden])', { timeout: 42000 });
      assert(await page.locator('#swap').count(), await page.locator('#notice').textContent());
    };
    await join(guest);
    await host.waitForSelector('.seat:has-text("Knight")');
    await join(third);
    await Promise.all(
      pages.map((page) => page.waitForSelector('.room:has-text("3 / 10 players")')),
    );
    console.log(mode, 'all three players joined');
    assert.deepEqual(await host.locator('.teams h3').allTextContents(), ['Blue', 'Red']);
    await guest.click('#swap');
    await host.waitForSelector('.teams section:first-child .seat:has-text("Knight")');
    assert.equal(await host.locator('.seat img').count(), 10);
    for (const section of await host.locator('.teams section').all()) {
      const srcs = await section
        .locator('img')
        .evaluateAll((images) => images.map((img) => img.src));
      assert.equal(new Set(srcs).size, 5);
    }
    await snap(host, 'room');
    await guest.click('#swap');
    await host.waitForSelector('.teams section:last-child .seat:has-text("Knight")');
    await host.click('#start');
    await Promise.all(pages.map((page) => page.waitForSelector('.hud')));
    await host.keyboard.press('p');
    await host.click('[data-trade=buy]');
    await host.waitForSelector('[data-slot="0"]');
    await host.keyboard.press('p');
    await host.mouse.move(875, 180);
    await host.keyboard.press('q');
    await guest.keyboard.press('w');
    await third.mouse.move(875, 180);
    await third.keyboard.press('e');
    await Promise.all(
      pages.map((page, i) => page.waitForSelector('[data-skill="' + i + '"].unavailable')),
    );
    await Promise.all(
      pages.map((page) =>
        page.waitForFunction(() => document.querySelector('#time')?.textContent >= '00:04'),
      ),
    );
    for (const page of pages) {
      await page.keyboard.down('Tab');
      const rows = await page.locator('#board .stat:not(.heading)').count();
      assert.equal(rows, 10);
      assert.equal(await page.locator('#board .stat img').count(), 10);
      const titles = await page
        .locator('#board .stat img')
        .evaluateAll((imgs) => imgs.map((img) => img.title));
      assert(
        titles.every(
          (t) =>
            !/\b(Ashe|Garen|Seraphine|Akali|Lissandra|Tristana|Ornn|Zilean|Olaf|Xerath|LoL)\b/i.test(
              t,
            ),
        ),
        'scoreboard portrait title mentions a League hero: ' + titles.join(', '),
      );
      await page.waitForSelector('.stat:has-text("Ranger") .loadout .itemArt');
      if (page === guest) await snap(page, 'scores');
      await page.keyboard.up('Tab');
    }
    console.log(mode, 'three clients advanced past a checksum, inputs accepted');
    await guest.keyboard.press('Escape');
    await guest.click('[data-do=leave]');
    await guest.click('[data-do=exit]');
    await guest.waitForSelector('#choices');
    for (const page of [host, third]) {
      await page.keyboard.down('Tab');
      await page.waitForSelector('.stat:has-text("Knight") small');
      await page.keyboard.up('Tab');
    }
    console.log(mode, 'guest replaced by AI');
    await host.keyboard.press('Escape');
    await host.click('[data-do=leave]');
    await host.click('[data-do=exit]');
  } catch (e) {
    await Promise.all(pages.map((p, i) => snap(p, mode + '-failed-' + i)));
    throw e;
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
}
try {
  await mkdir('.checks', { recursive: true });
  await solo();
  await checkMobile(browser, url);
  if (process.env.TEST_WEBKIT === '1') {
    const safari = await webkit.launch();
    try {
      await checkMobile(safari, url);
    } finally {
      await safari.close();
    }
  }
  for (const mode of ['tabs', 'online']) await multiplayer(mode);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
