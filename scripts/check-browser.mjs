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
    await page.goto(url);
    await page.waitForSelector('#loader', { state: 'hidden' });
    await page.click('[data-hero=lancelot]');
    await page.click('[data-hero=fee]');
    await page.waitForTimeout(700);
    await snap(page, 'select');
    await page.click('[data-do=play]');
    await page.waitForSelector('.hud');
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
        await page.goto(url);
        await page.waitForSelector('#loader', { state: 'hidden' });
        if (i) await page.click('[data-hero=lancelot]');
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
