import { strict as assert } from 'node:assert';
import { devices } from 'playwright-core';

// Inspect a single frame before the browser clears the back buffer. Count
// pixels changed by each drawing pass, excluding the HUD and shadow maps.
async function checkFrame(page, scene, effects) {
  const frame = await page.evaluate(async () => {
    const gl = document.querySelector('#view').getContext('webgl2');
    const w = gl.drawingBufferWidth >> 1;
    const h = gl.drawingBufferHeight >> 1;
    const read = () => {
      const pixels = new Uint32Array(w * h);
      gl.readPixels(w >> 1, h >> 1, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(pixels.buffer));
      return pixels;
    };
    const pixels = { hero: 0, seal: 0, particles: 0, spell: 0, glow: 0 };
    for (const draw of ['drawElements', 'drawArrays']) {
      const original = gl[draw];
      gl[draw] = function (...args) {
        let layer;
        if (!gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) {
          const program = gl.getParameter(gl.CURRENT_PROGRAM);
          if (gl.getAttribLocation(program, 'skinIndex') >= 0) layer = 'hero';
          else if (gl.getUniformLocation(program, 'pulse'))
            layer = args[0] === gl.POINTS ? 'particles' : 'seal';
          else if (gl.getAttribLocation(program, 'brush') >= 0)
            layer = gl.getParameter(gl.BLEND_DST_RGB) === gl.ONE_MINUS_SRC_COLOR ? 'glow' : 'spell';
        }
        if (!layer) return original.apply(this, args);
        const before = read();
        original.apply(this, args);
        const after = read();
        for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) pixels[layer]++;
      };
    }
    try {
      await new Promise(requestAnimationFrame);
      return { pixels, error: gl.getError(), lost: gl.isContextLost() };
    } finally {
      delete gl.drawElements;
      delete gl.drawArrays;
    }
  });
  assert(!frame.lost, scene + ' lost WebGL');
  assert.equal(frame.error, 0, scene + ' WebGL error');
  assert(frame.pixels.hero > 1000, scene + ' missing hero');
  for (const layer of effects) assert(frame.pixels[layer] > 100, scene + ' missing ' + layer);
}

export async function checkMobile(browser, url) {
  const device = browser.browserType().name() === 'webkit' ? 'iPhone 13' : 'Pixel 5';
  const page = await browser.newPage({ ...devices[device], reducedMotion: 'no-preference' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  try {
    // Emulation still uses the host GPU. Track peak allocations, subtracting
    // the detailed preview textures released on selection changes and play.
    await page.addInitScript(() => {
      window.peakTextureBytes = 0;
      const sizes = new WeakMap();
      let live = 0;
      const proto = WebGL2RenderingContext.prototype;
      const allocate = proto.texStorage2D;
      const release = proto.deleteTexture;
      proto.texStorage2D = function (target, levels, format, width, height) {
        const bytes = format === this.RGBA32F ? 16 : 4;
        let size = 0;
        for (let i = 0; i < levels; i++)
          size += Math.max(1, width >> i) * Math.max(1, height >> i) * bytes;
        sizes.set(this.getParameter(this.TEXTURE_BINDING_2D), size);
        live += size;
        window.peakTextureBytes = Math.max(window.peakTextureBytes, live);
        return allocate.apply(this, arguments);
      };
      proto.deleteTexture = function (texture) {
        live -= sizes.get(texture) ?? 0;
        sizes.delete(texture);
        return release.apply(this, arguments);
      };
      const draw = proto.drawElements;
      proto.drawElements = function (mode, count) {
        if (mode === this.TRIANGLES && count > 30000)
          window.detailedHero = document.querySelector('#selection').dataset.current;
        return draw.apply(this, arguments);
      };
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.querySelector('#skipIntro')?.click());
    await page.waitForSelector('#loader', { state: 'hidden' });
    for (const id of [
      'fee',
      'azura',
      'masamune',
      'efrigid',
      'connie',
      'leif',
      'yan',
      'hogan',
      'bolton',
      'lancelot',
    ]) {
      await page.tap('[data-hero=' + id + ']');
      await page.waitForSelector('#selection[data-current=' + id + ']');
      await checkFrame(page, id, ['seal', 'particles']);
    }
    await page.waitForFunction(() => window.detailedHero === 'lancelot');
    await checkFrame(page, 'detailed Lancelot', ['seal', 'particles']);
    await page.tap('[data-do=play]');
    await page.waitForSelector('.hud');
    await checkFrame(page, 'spawn', []);
    const mib = await page.evaluate(() => window.peakTextureBytes / 1024 ** 2);
    assert(mib > 0 && mib < 128, `mobile textures used ${mib.toFixed(1)} MiB`);
    await page.tap('.hud [data-skill="2"]');
    await page.waitForSelector('.hud [data-skill="2"].aiming');
    await checkFrame(page, 'Judgment', ['spell', 'glow']);
    const prefix = '.checks/' + browser.browserType().name() + '-mobile';
    await page.screenshot({ path: prefix + '-spin.jpg', scale: 'css' });
    await page.waitForSelector('.hud [data-skill="2"].cooling');
    const { width, height } = page.viewportSize();
    await page.setViewportSize({ width: height, height: width });
    await page.tap('.hud .recall');
    await page.waitForSelector('.hud .recall.aiming');
    await checkFrame(page, 'Recall', ['spell', 'glow']);
    await page.screenshot({ path: prefix + '-recall.jpg', scale: 'css' });
    assert.deepEqual(errors, []);
    console.log(
      `${device} emulation passed hero and spell rendering with ${mib.toFixed(1)} MiB of textures`,
    );
  } finally {
    await page.close();
  }
}
