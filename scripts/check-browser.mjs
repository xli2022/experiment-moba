import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';

// A local Nostr test relay handles only signaling. Game traffic still uses the
// browser's actual RTCPeerConnection and Trystero data channels.
async function signaling(context) {
  const subs = new Map();
  await context.routeWebSocket(/^wss:\/\//, (socket) => {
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
        socket.send(JSON.stringify(['OK', arg.id, true, '']));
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
  channel: 'chrome',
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
async function solo() {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(16000);
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const intro = document.querySelector('#intro video');
      return intro?.videoWidth > 0 && !intro.paused && intro.currentTime > 0.25;
    });
    await snap(page, 'intro');
    await page.click('#introSound');
    await page.waitForSelector('#intro', { state: 'detached' });
    await page.waitForSelector('#loader', { state: 'hidden' });
    assert.equal(await page.title(), 'Pridefall');
    const checkRoster = async () => {
      const positions = await page.locator('footer [data-hero]').evaluateAll((buttons) =>
        buttons.map((button) => {
          const { x, y, width, height } = button.getBoundingClientRect();
          return { x: x + width / 2, y: y + height / 2 };
        }),
      );
      assert.equal(positions.length, 5);
      assert(
        positions.every(
          (p, i) =>
            p.y > page.viewportSize().height * 0.78 &&
            Math.abs(p.y - positions[0].y) < 1 &&
            (i === 0 || p.x > positions[i - 1].x),
        ),
      );
      assert.equal(await page.locator('footer .actions button').count(), 2);
    };
    await checkRoster();
    const portraits = await page
      .locator('[data-hero] img')
      .evaluateAll((images) => images.map((img) => img.src));
    assert.equal(new Set(portraits).size, 5);
    assert(portraits.every((url) => url.endsWith('.webp') && !url.startsWith('data:')));
    const skills = new Set();
    for (const name of ['Lancelot', 'Azura', 'Masamune', 'Efrigid', 'Fee']) {
      const id = name.toLowerCase();
      await page.click('[data-hero=' + id + ']');
      assert.equal(await page.locator('h1').textContent(), name);
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.portrait img')].every((img) => img.naturalWidth > 0),
      );
      for (const label of await page
        .locator('#heroInfo .ability')
        .evaluateAll((items) => items.map((b) => b.getAttribute('aria-label'))))
        skills.add(label);
      await page.waitForTimeout(650);
      await snap(page, id === 'fee' ? 'select' : id);
    }
    assert.equal(skills.size, 20);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('[data-hero=masamune]');
    await page.waitForTimeout(550);
    await snap(page, 'mobile');
    await checkRoster();
    for (const button of await page.locator('[data-hero]').all()) {
      const rect = await button.boundingBox();
      assert(rect && rect.x >= 0 && rect.x + rect.width <= 390);
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.click('[data-hero=fee]');
    console.log('five painted portraits, twenty skills and mobile selector passed');
    await page.click('[data-do=play]');
    await page.waitForSelector('.hud');
    assert.equal(await page.locator('#objective strong').textContent(), 'Pridefall Kingdom');
    await snap(page, 'start');
    const team = await page
      .locator('.teamBar img, .identity img')
      .evaluateAll((imgs) => imgs.map((img) => img.src));
    assert.deepEqual(new Set(team), new Set(portraits));
    const map = await page.locator('#mini').boundingBox();
    assert(map);
    await page.mouse.click(map.x + map.width * 0.5, map.y + map.height * 0.5, { button: 'right' });
    await page.waitForFunction(() => document.querySelector('#time')?.textContent >= '00:06');
    await page.mouse.move(1080, 116);
    await page.keyboard.down('q');
    await snap(page, 'match');
    await page.keyboard.up('q');
    await page.waitForSelector('[data-skill="0"].unavailable');
    await page.keyboard.press('p');
    await page.waitForSelector('.store');
    const now = await page.locator('#time').textContent();
    await page.waitForTimeout(1200);
    assert.equal(await page.locator('#time').textContent(), now, 'solo shop pauses simulation');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.click('[data-do=leave]');
    await page.click('[data-do=exit]');
    assert.equal(
      await page.locator('#intro').count(),
      0,
      'returning to selection does not replay intro',
    );
    await page.click('[data-hero=lancelot]');
    await page.click('[data-do=play]');
    await page.waitForSelector('.hud');
    assert.equal(await page.locator('#hpText').textContent(), '1110 / 1110');
    console.log('solo movement, aiming, casting, pause and rematch passed');
  } finally {
    await page.close();
  }
}
async function multiplayer(mode) {
  const context = await browser.newContext({ viewport: { width: 1070, height: 676 } });
  await signaling(context);
  const pages = await Promise.all([context.newPage(), context.newPage()]);
  const [host, guest] = pages;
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
        await page.click(i ? '[data-hero=azura]' : '[data-hero=efrigid]');
        await page.click('[data-do=rooms]');
        await page.click('#' + mode);
        await page.fill('#player', i ? 'Knight' : 'Ranger');
      }),
    );
    await host.click('#create');
    const code = (await host.locator('#copy').textContent()).trim();
    console.log(mode, 'created');
    await guest.fill('#code', code);
    await guest.click('#join');
    await guest.waitForSelector('#swap');
    await host.waitForSelector('.seat:has-text("Knight")');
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
    await host.mouse.move(875, 180);
    await host.keyboard.press('q');
    await guest.keyboard.press('w');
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
      if (page === guest) await snap(page, 'scores');
      await page.keyboard.up('Tab');
    }
    console.log(mode, 'both clients advanced past a checksum, inputs accepted');
    await guest.keyboard.press('Escape');
    await guest.click('[data-do=leave]');
    await guest.click('[data-do=exit]');
    await guest.waitForSelector('#choices');
    await host.keyboard.down('Tab');
    await host.waitForSelector('.stat:has-text("Knight") small');
    await host.keyboard.up('Tab');
    console.log(mode, 'guest replaced by AI');
    await host.keyboard.press('Escape');
    await host.click('[data-do=leave]');
    await host.click('[data-do=exit]');
  } catch (e) {
    await Promise.all(pages.map((p, i) => snap(p, mode + '-failed-' + i)));
    throw e;
  } finally {
    await context.close();
  }
}
try {
  await mkdir('.checks', { recursive: true });
  await solo();
  for (const mode of ['tabs', 'online']) await multiplayer(mode);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
