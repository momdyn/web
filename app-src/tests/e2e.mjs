// Opens the built app in Chromium, on a desktop and a phone size, and says how long it takes.
//   npm run build && npm run e2e [folder for the screenshots]
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mbdz, ring, sha256, wedge, wedgeModel } from './archives.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const site = fileURLToPath(new URL('../../', import.meta.url));
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

// As GitHub Pages serves it: the same folders, with gzip, and without the headers for shared memory
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.zip': 'application/zip' };
/** [broken]: a file that is not there. [speed]: the bytes per second of each file of vendor/. [stuck]: solving Double Pendulum takes 30 s. [unreadable]: the library does not compile. [entry]: the milliseconds that simplifying an entry takes at least. [refuses]: the engine cannot make a model with a component of this name. [report]: the milliseconds that each section of the report takes at least, as JSON. [fails]: sympy fails at the first entry of the forcing. */
async function serve(options = {}) {
  const requests = [];
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
    requests.push(path);
    let file = join(site, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file) || (options.broken && path.includes(options.broken))) return response.writeHead(404).end();
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    const isSlow = options.speed && path.includes('/vendor/');
    const isZipped = /text|json|wasm/.test(type) && !isSlow;
    response.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=600', ...(isZipped && { 'content-encoding': 'gzip' }) });
    let stream = createReadStream(file);
    if (options.stuck && path.endsWith('/momdyn.mjs')) {
      const solve = "solve() { this.#ask('solve'); }";
      const text = readFileSync(file, 'utf8');
      assert.ok(text.includes(solve));
      stream = Readable.from([text.replace(solve, "solve() { if (this.keys.includes('Upper')) { const t = Date.now(); while (Date.now() - t < 30000); } this.#ask('solve'); }")]);
    }
    // (a module of a version that does not exist)
    if (options.unreadable && path.endsWith('/momdyn-kotlin.wasm')) stream = Readable.from([Buffer.from([0, 97, 115, 109, 9, 0, 0, 0])]);
    // Every example asks for simplified equations
    if (options.simplify && /\/assets\/index-[^/]*\.js$/.test(path)) {
      const text = readFileSync(file, 'utf8');
      assert.ok(text.split('settings:{model_name:').length > 6);
      stream = Readable.from([text.replaceAll('settings:{model_name:', 'settings:{simplify_equations:!0,model_name:')]);
    }
    if (options.fails && path.endsWith('/momdyn.mjs')) {
      stream = Readable.from([readFileSync(file, 'utf8').replace(/simplifiedEntry\(([^)]*)\) \{/, (start) => `${start} if (arguments[0] === 'forcing' && arguments[1] === 0) throw new MomdynError({ kind: 'python', message: 'no' });`)]);
    }
    if (options.entry && path.endsWith('/momdyn.mjs')) {
      const text = readFileSync(file, 'utf8');
      assert.ok(/simplifiedEntry\([^)]*\) \{/.test(text));
      stream = Readable.from([text.replace(/simplifiedEntry\([^)]*\) \{/, (start) => `${start} const t = Date.now(); while (Date.now() - t < ${options.entry});`)]);
    }
    if (options.refuses && path.endsWith('/momdyn.mjs')) {
      const text = readFileSync(file, 'utf8');
      const check = "check() { this.#ask('check'); }";
      assert.ok(text.includes(check));
      stream = Readable.from([text.replace(check, `check() { if (this.keys.includes('${options.refuses}')) throw new MomdynError({ kind: 'cannotBeMade', message: 'sympy says no' }); this.#ask('check'); }`)]);
    }
    if (options.report && path.endsWith('/momdyn.mjs')) {
      const text = readFileSync(file, 'utf8');
      assert.ok(text.includes('report(parts) {'));
      stream = Readable.from([text.replace('report(parts) {', (start) => `${start} const t = Date.now(); while (Date.now() - t < ${options.report}[parts[0]]);`)]);
    }
    if (isSlow) stream = stream.pipe(new Transform({ transform(chunk, _, done) { setTimeout(done, (1000 * chunk.length) / options.speed, null, chunk); } }));
    (isZipped ? stream.pipe(createGzip({ level: 6 })) : stream).pipe(response);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { options, requests, url: `http://127.0.0.1:${server.address().port}/app/` };
}

const browser = await chromium.launch();
const mark = (page, name) => page.evaluate((n) => performance.getEntriesByName(n)[0]?.startTime, name);
const show = (page, name) => page.getByRole('tab', { name, exact: true }).click();
const step = (page, name, timeout = 25000) => page.waitForFunction((n) => document.getElementById('engine').dataset.step === n, name, { timeout });

async function open(context, { url }) {
  const page = await context.newPage();
  const workers = [];
  page.on('worker', (worker) => workers.push(worker));
  page.setDefaultTimeout(10000);
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' || /Content.Security/.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => { if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(url.slice(0, -4))) problems.push(`asked another site: ${r.url()}`); });
  await page.goto(url);
  await page.waitForFunction(() => !document.getElementById('play').disabled && Number(document.getElementById('diagram').dataset.objects) > 0);
  return { page, problems, workers };
}

/** How many colors the diagram has, as it is on the screen: an empty one has few */
async function colors(page) {
  const picture = (await page.locator('#diagram').screenshot()).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    // The middle, where no control is
    const { data: pixels } = context.getImageData(0, image.height * 0.25, image.width, image.height * 0.5);
    const seen = new Set();
    for (let i = 0; i < pixels.length; i += 4) seen.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
    return seen.size;
  }, picture);
}

/** The share of the pixels in the middle of two pictures that are nearly the same */
const alike = (page, pictures) => page.evaluate(async (data) => {
  const [a, b] = await Promise.all(data.map(async (text) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${text}`)).blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, image.height * 0.2, image.width, image.height * 0.55).data;
  }));
  let same = 0;
  for (let i = 0; i < a.length; i += 4) if ([0, 1, 2].every((k) => Math.abs(a[i + k] - b[i + k]) < 8)) same += 1;
  return same / (a.length / 4);
}, pictures.map((picture) => picture.toString('base64')));

async function check(name, options) {
  const server = await serve({ simplify: true });
  const context = await browser.newContext(options);
  const { page, problems } = await open(context, server);
  const wide = page.viewportSize().width >= 840;
  assert.equal(await page.locator('h1').textContent(), 'Cart and Pendulum');
  assert.equal(await page.getByRole('button', { name: /Cart and Pendulum/ }).isVisible(), wide);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the window');

  // A curve that is hidden now stays so when the engine takes over from the recording
  await show(page, 'Report');
  await page.locator('.legend button').first().click();
  const place = () => page.evaluate(() => document.getElementById('report').scrollTop);
  await show(page, 'Diagram');

  // It plays while Python starts
  await page.getByRole('button', { name: 'Play the animation' }).click();
  await page.waitForFunction(() => Number(document.getElementById('seek').value) > 0.3);
  if (shots) await page.screenshot({ path: join(shots, `${name}-starting.png`) });
  await page.getByRole('button', { name: 'Pause the animation' }).click();
  const paused = await page.locator('#time').textContent();
  assert.match(paused, /^\d\.\d\d \/ 10\.00$/);

  // The keyboard moves the camera and the time
  await page.locator('#diagram').focus();
  const before = await page.locator('#diagram').screenshot();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(300);
  assert.ok(!before.equals(await page.locator('#diagram').screenshot()), 'the camera did not move');
  // Another tab and back: the camera, the time and the place in the report are as they were, and nothing is drawn meanwhile
  await page.locator('#diagram').blur();
  const turned = await page.locator('#diagram').screenshot();
  await page.evaluate(() => {
    window.pictures = 0;
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...given) { window.pictures += 1; return draw.apply(this, given); };
  });
  await page.getByRole('tab', { name: 'Diagram' }).focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getByRole('tab', { selected: true }).textContent(), 'Report');
  assert.equal(await page.locator('#diagram').isVisible(), false);
  await page.waitForTimeout(100);
  const pictures = await page.evaluate(() => { window.pictures = 0; const seek = document.getElementById('seek'); seek.dispatchEvent(new Event('input')); seek.dispatchEvent(new Event('change')); return new Promise((done) => { setTimeout(() => done(window.pictures), 200); }); });
  assert.equal(pictures, 0, 'the hidden diagram was drawn');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(() => window.pictures) > 0);
  assert.equal(await page.locator('#time').textContent(), paused);
  await page.getByRole('tab', { name: 'Diagram' }).blur();
  const share = await alike(page, [turned, await page.locator('#diagram').screenshot()]);
  assert.ok(share > 0.999, `the camera moved: ${share}`);
  await page.locator('#diagram').focus();
  await page.keyboard.press('0');
  await page.locator('#diagram').blur();

  // Python starts, and the engine takes over from the recording, without moving the time
  await step(page, 'done');
  assert.match(await page.locator('#engine').getAttribute('title'), /^The equations and \d+ time steps, in \d+\.\d s$/);
  assert.equal(await page.locator('#time').textContent(), paused);
  await show(page, 'Report');
  await page.waitForFunction(() => document.getElementById('equations-status').textContent === 'Simplified', null, { timeout: 25000 });
  await page.evaluate(() => { document.getElementById('report').scrollTop = 200; });
  await page.waitForTimeout(100);
  await show(page, 'Diagram');
  await page.waitForTimeout(100);
  await show(page, 'Report');
  await page.waitForTimeout(100);
  assert.equal(await place(), 200);
  assert.ok(await page.evaluate(() => [document.documentElement, document.getElementById('report')].every((e) => e.scrollWidth <= e.clientWidth)), 'the report is wider than the window');
  if (shots) await page.screenshot({ path: join(shots, `${name}-report.png`) });
  await show(page, 'Diagram');
  assert.deepEqual(await page.locator('.legend button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-pressed'))), ['false', 'true', 'true', 'true']);
  const times = { usable: await mark(page, 'usable'), python: await mark(page, 'engine-ready'), simulated: await mark(page, 'simulated') };
  await page.waitForTimeout(200);
  if (shots) await page.screenshot({ path: join(shots, `${name}.png`) });

  if (!wide) {
    await page.getByRole('button', { name: 'Open the list of models' }).click();
    await page.getByRole('button', { name: /Cart and Pendulum/ }).waitFor();
    await page.waitForTimeout(400);
    if (shots) await page.screenshot({ path: join(shots, `${name}-models.png`) });
    await page.getByRole('button', { name: /Cart and Pendulum/ }).click();
    await page.waitForFunction(() => document.getElementById('menu').getAttribute('aria-expanded') === 'false');
  }

  // A model that has no recording
  if (!wide) await page.getByRole('button', { name: 'Open the list of models' }).click();
  await page.getByRole('button', { name: /Tumbling Box/ }).click();
  await page.waitForFunction(() => document.querySelector('h1').textContent === 'Tumbling Box' && document.getElementById('play').disabled === false);
  assert.match(await page.locator('#time').textContent(), /^0\.00 \/ 20\.00$/);
  assert.match(await page.locator('#diagram').getAttribute('aria-label'), /1 box/);
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Play the animation' }).click();
  await page.waitForFunction(() => Number(document.getElementById('seek').value) > 0.8);
  if (shots) await page.screenshot({ path: join(shots, `${name}-box.png`) });

  // A second visit takes Python from the browser
  server.requests.length = 0;
  await page.close();
  const again = await open(context, server);
  await step(again.page, 'done');
  assert.deepEqual(server.requests.filter((r) => r.includes('/vendor/')), [], 'Python was asked for again');
  times.simulatedAgain = await mark(again.page, 'simulated');
  assert.deepEqual([...problems, ...again.problems], []);
  await context.close();
  return times;
}

const desktop = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const seconds = (times) => Object.fromEntries(Object.entries(times).map(([k, v]) => [k, `${(v / 1000).toFixed(2)} s`]));
// One after the other, so that the times are not those of two at once
if (!process.env.ONLY || process.env.ONLY === 'timed') console.log('desktop, light', seconds(await check('desktop-light', { ...desktop, colorScheme: 'light' })));
if (!process.env.ONLY || process.env.ONLY === 'timed') console.log('phone, dark', seconds(await check('phone-dark', { ...phone, colorScheme: 'dark' })));

const simulations = (page) => page.evaluate(() => performance.getEntriesByName('simulated').length);
const choose = (page, name) => page.getByRole('button', { name }).click();

/** Python that cannot be loaded leaves the diagram as it is, says so, and can be tried again. The colors follow the system. */
async function checkFailure() {
  const server = await serve({ broken: 'packages.zip' });
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  const { page } = await open(context, server);
  await step(page, 'failed');
  await page.getByText('Python could not be started', { exact: true }).waitFor();
  assert.equal(await page.locator('#play').isEnabled(), true);
  server.options.broken = null;
  await page.getByRole('button', { name: 'Try again' }).click();
  await step(page, 'done');
  // Two models one right after the other: the last one stays
  await choose(page, /Tumbling Box/);
  await choose(page, /Double Pendulum/);
  await page.waitForFunction(() => /2 cylinders/.test(document.getElementById('diagram').getAttribute('aria-label')));
  await step(page, 'done');
  assert.equal(await page.locator('h1').textContent(), 'Double Pendulum');
  // The colors are those of the system, also when it changes, and a choice that an earlier version kept has no effect
  const isDark = (is) => page.waitForFunction((d) => document.documentElement.classList.contains('wa-dark') === d, is);
  const light = await page.locator('#diagram').screenshot();
  await page.emulateMedia({ colorScheme: 'dark' });
  await isDark(true);
  assert.ok(await colors(page) > 100, 'the diagram is empty');
  await page.waitForTimeout(300);
  assert.ok(await alike(page, [light, await page.locator('#diagram').screenshot()]) < 0.5, 'the diagram stayed light');
  if (shots) await page.screenshot({ path: join(shots, 'desktop-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await isDark(false);
  await page.evaluate(() => localStorage.setItem('momdyn.theme', 'dark'));
  await page.reload();
  await isDark(false);
  assert.equal(await page.evaluate(() => localStorage.getItem('momdyn.theme')), null);
  await context.close();
}

/** Choosing other models while Python is on its way does not start it again, and only the last one is calculated */
async function checkSlow() {
  const server = await serve({ speed: 1.5e6 });
  const context = await browser.newContext(desktop);
  const { page, problems, workers } = await open(context, server);
  for (const name of [/Double Pendulum/, /Cart and Pendulum/, /Tumbling Box/]) {
    await page.waitForTimeout(800);
    await choose(page, name);
  }
  assert.equal(await mark(page, 'engine-ready'), undefined, 'Python was there too early for this check');
  await step(page, 'done');
  assert.match(await page.locator('#diagram').getAttribute('aria-label'), /1 box/);
  assert.equal(workers.length, 1, 'Python was started again');
  assert.equal(await simulations(page), 1, 'more than the last model was simulated');
  assert.equal(server.requests.filter((r) => r.endsWith('pyodide.asm.wasm')).length, 1);
  assert.deepEqual(problems, []);
  await context.close();
}

/** A long calculation is stopped when another model is opened, and those that were opened between are left out */
async function checkStuck() {
  const context = await browser.newContext(desktop);
  const { page, problems, workers } = await open(context, await serve({ stuck: true }));
  await step(page, 'done');
  await choose(page, /Double Pendulum/);
  await page.waitForFunction(() => /2 cylinders/.test(document.getElementById('diagram').getAttribute('aria-label')));
  await page.waitForTimeout(2000);
  assert.equal(workers.length, 1, 'a calculation for the model that is open was stopped');
  const began = Date.now();
  await choose(page, /Cart and Pendulum/);
  await choose(page, /Tumbling Box/);
  await page.waitForFunction(() => /1 box/.test(document.getElementById('diagram').getAttribute('aria-label')), null, { timeout: 20000 });
  await step(page, 'done');
  assert.ok(Date.now() - began < 20000, 'it waited for the long calculation');
  assert.equal(workers.length, 2);
  assert.equal(await simulations(page), 2);
  assert.deepEqual(problems, []);
  await context.close();
}

/** A browser without garbage collection in WebAssembly is told so before anything large is asked for, and still plays the recording */
async function checkOld() {
  const server = await serve();
  const context = await browser.newContext(phone);
  await context.addInitScript(() => {
    const validate = WebAssembly.validate;
    WebAssembly.validate = (bytes) => !(bytes.length === 15 && bytes[11] === 95) && validate(bytes);
  });
  const { page, problems, workers } = await open(context, server);
  await step(page, 'unsupported');
  await page.getByText(/too old to calculate.*Safari 18\.2/).waitFor();
  assert.equal(await page.locator('#retry').isVisible(), false);
  await page.getByRole('button', { name: 'Play the animation' }).click();
  await page.waitForFunction(() => Number(document.getElementById('seek').value) > 0.3);
  if (shots) await page.screenshot({ path: join(shots, 'phone-old.png') });
  await show(page, 'Report');
  assert.equal(await page.locator('.plot').count(), 2);
  const pick = async (name) => {
    await page.getByRole('button', { name: 'Open the list of models' }).click();
    await choose(page, name);
  };
  await pick(/Tumbling Box/);
  assert.equal(await page.locator('.plot').count(), 0);
  await page.getByText('no plots, as this browser is too old').waitFor();
  await show(page, 'Diagram');
  await page.getByText('This example has to be calculated').waitFor();
  assert.equal(await page.locator('#play').isEnabled(), false);
  await page.waitForFunction(() => document.getElementById('menu').getAttribute('aria-expanded') === 'false');
  await pick(/Cart and Pendulum/);
  assert.equal(await page.locator('#message').isVisible(), false);
  assert.equal(await page.locator('#play').isEnabled(), true);
  // A file cannot be opened, and is not just called broken
  await page.locator('#file').setInputFiles(wedgeFile);
  await page.getByText(/too old to open models.*Safari 18\.2/).waitFor();
  assert.equal(await page.locator('h1').textContent(), 'Cart and Pendulum');
  assert.equal(workers.length, 0);
  assert.deepEqual(server.requests.filter((r) => r.includes('/vendor/')), []);
  assert.deepEqual(problems, []);
  await context.close();
}

/** One that passes that check, but cannot compile the library, is told the same, and Python is not downloaded */
async function checkCompile() {
  const server = await serve({ unreadable: true });
  const context = await browser.newContext(desktop);
  const { page } = await open(context, server);
  await step(page, 'unsupported');
  assert.deepEqual(server.requests.filter((r) => /pyodide|packages|stdlib/.test(r)), []);
  await context.close();
}

const wedgeName = `${sha256(wedge())}.stl`;
const wedgeFile = { name: 'wedge.mbdz', mimeType: '', buffer: mbdz(wedgeModel(), { [`assets/${wedgeName}`]: wedge() }) };
const jsonFile = (name, value) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) });

/** Files of the apps are opened, by choosing or dropping them, and what is wrong with others is said */
async function checkFiles() {
  const server = await serve();
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  const { page, problems } = await open(context, server);
  const title = () => page.locator('h1').textContent();
  assert.equal(await page.getByText('My models', { exact: true }).isVisible(), false);
  assert.deepEqual(await page.locator('#examples button').allTextContents(), ['Three Link Pendulum', 'Spinning Box', 'dRuBbLe', 'Cart and Pendulum', 'Double Pendulum', 'Tumbling Box']);
  const isDrawn = (words) => page.waitForFunction((w) => document.getElementById('diagram').getAttribute('aria-label').includes(w), words);

  // While Python is still on its way
  await page.locator('#file').setInputFiles(wedgeFile);
  await isDrawn('1 mesh body');
  await step(page, 'done');
  assert.equal(await title(), 'Wedge');
  assert.equal(await page.locator('#notice').isVisible(), false);
  assert.equal(await page.locator('#opened button.row').textContent(), 'Wedge<img src=x onerror=alert(1)>');
  assert.equal(await page.locator('#current-model').textContent(), 'Wedge');
  assert.equal(await page.locator('#opened img').count(), 0);
  if (shots) await page.screenshot({ path: join(shots, 'desktop-file.png') });
  const withShape = await page.locator('#diagram').screenshot();

  // What cannot be read leaves the model as it is
  for (const [file, message] of [
    [{ ...wedgeFile, buffer: wedgeFile.buffer.subarray(0, 700) }, /incomplete or damaged/],
    [{ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3]) }, /not a MOMDYN model/],
    [{ name: 'model.py', mimeType: 'text/plain', buffer: Buffer.from('import mechanism') }, /Python script/],
    [jsonFile('new.json', { ...wedgeModel(), schema: 3 }), /newer version of MOMDYN \(model format 3\), which this page cannot open yet/],
    [jsonFile('odd.json', { schema: 2, components: [{ type: 'rocket', args: {} }] }), /could not be read/],
  ]) {
    await page.locator('#file').setInputFiles(file);
    await page.locator('#notice-text').getByText(message).waitFor();
    assert.equal(await title(), 'Wedge');
    assert.equal(await page.locator('#engine').getAttribute('data-step'), 'done');
  }
  if (shots) await page.screenshot({ path: join(shots, 'desktop-refused.png') });
  await page.getByRole('button', { name: 'Close the message' }).click();
  assert.equal(await page.locator('#opened button.row').count(), 1);

  // Without the shape there is a box, and a message
  await page.locator('#file').setInputFiles(jsonFile('box.json', wedgeModel()));
  await page.getByText('does not have a shape that can be drawn for Part').waitFor();
  await step(page, 'done');
  await page.getByRole('button', { name: 'Close the message' }).click();
  assert.ok(!withShape.equals(await page.locator('#diagram').screenshot()), 'the shape was drawn as a box');

  // A shape saved as text is a box too, and one in binary that begins like text is drawn
  const text = Buffer.from('solid part\nfacet normal 0 0 1\nouter loop\nendloop\nendfacet\nendsolid part');
  const solid = wedge();
  solid.write('solid part');
  for (const [name, shape, isBox] of [['text', text, true], ['solid', solid, false]]) {
    const asset = `${sha256(shape)}.stl`;
    const model = wedgeModel(asset);
    model.settings.model_name = name;
    await page.locator('#file').setInputFiles({ name: `${name}.mbdz`, mimeType: '', buffer: mbdz(model, { [`assets/${asset}`]: shape }) });
    await page.waitForFunction((n) => document.querySelector('h1').textContent === n, name);
    await step(page, 'done');
    assert.equal(await page.getByText('does not have a shape that can be drawn for Part').isVisible(), isBox, name);
  }

  // The older schema, dropped on the page
  const old = { schema: 1, settings: { model_name: 'Old', time_duration: 1, gravity_method: 'Uniform', gravity_constant: 9.81, gravity_direction: '-Y' }, components: [
    { type: 'revolute_joint', args: { name: 'A', axis: '+Z', initial_t0: 0.5 } }, { type: 'particle', args: { name: 'P', ref_point_key: 'origin', mass: 1 } },
    { type: 'body_box', args: { name: 'B', ref_frame_key: 'A', density: 100, length: 1, width: 0.1, height: 0.1 } }] };
  const drop = (files) => page.evaluate((given) => {
    const dataTransfer = new DataTransfer();
    for (const [name, text] of given) dataTransfer.items.add(new File([text], name));
    for (const type of ['dragover', 'drop']) document.body.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
  }, files);
  const before = [await title(), await page.locator('#opened button.row').count()];
  await drop([['a.json', JSON.stringify(old)], ['b.json', JSON.stringify(old)]]);
  await page.getByText('One file can be opened at a time.').waitFor();
  assert.deepEqual([await title(), await page.locator('#opened button.row').count()], before);
  assert.equal(await page.locator('#drop').isVisible(), false);
  await drop([['old.json', JSON.stringify(old)]]);
  await isDrawn('1 box');
  await step(page, 'done');
  assert.equal(await title(), 'Old');
  assert.equal(await page.locator('#drop').isVisible(), false);

  // One that can be read, but not made: it is opened, and what is wrong is said
  const loose = wedgeModel();
  loose.components[1].args.parent = 'Nobody <b>';
  await page.locator('#file').setInputFiles(jsonFile('loose.json', loose));
  await step(page, 'refused');
  assert.match(await page.locator('#engine-text').textContent(), /Nobody <b>/);
  assert.equal(await page.locator('.plot').count(), 0);
  assert.equal(await page.locator('#play').isEnabled(), false);
  await show(page, 'Report');
  await page.getByText('no plots, as this model could not be simulated').waitFor();
  await show(page, 'Diagram');

  await page.getByRole('button', { name: /^Wedge/ }).first().click();
  await step(page, 'done');
  assert.deepEqual(problems, []);
  await context.close();
}

/** A long calculation can be stopped, and started again */
async function checkStop() {
  const server = await serve({ stuck: true });
  const context = await browser.newContext({ ...phone, colorScheme: 'light' });
  const { page, problems, workers } = await open(context, server);
  await step(page, 'done');
  await page.getByRole('button', { name: 'Open the list of models' }).click();
  await choose(page, /Double Pendulum/);
  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  await stop.waitFor();
  if (shots) await page.screenshot({ path: join(shots, 'phone-stop.png') });
  await stop.click();
  await step(page, 'halted');
  await page.waitForTimeout(6000); // Python has started again by now, and is not used
  assert.equal(await page.locator('#engine').getAttribute('data-step'), 'halted');
  assert.equal(await stop.isVisible(), false);
  assert.equal(workers.length, 2);
  await page.getByRole('button', { name: 'Calculate again' }).click();
  await stop.waitFor(); // it is stuck again
  await stop.click();
  await page.getByRole('button', { name: 'Open the list of models' }).click();
  await choose(page, /Tumbling Box/);
  await step(page, 'done');
  assert.match(await page.locator('#diagram').getAttribute('aria-label'), /1 box/);
  assert.deepEqual(problems, []);
  await context.close();
}

/** A model of a centimeter and one of a kilometer look the same, before and after zooming; and the speed of playing is followed */
async function checkSizes() {
  const context = await browser.newContext(desktop);
  const { page, problems } = await open(context, await serve());
  const pictures = [];
  for (const size of [0.01, 1, 1000]) {
    await page.locator('#file').setInputFiles(jsonFile(`${size}.json`, {
      schema: 2, settings: { model_name: `Size ${size}`, time_duration: 4, approximate_size: size, playback_speed: 0.1 },
      components: [{ type: 'revolute_joint', args: { name: 'A', axis: '+Z', dof: [{ initial: 0.4, rate: 1 }] } },
        { type: 'body_box', args: { name: 'B', parent: 'A', density: 1000, length: size, width: size / 2, height: size / 3 } },
        { type: 'rigid_translation', args: { name: 'T', parent: 'A', x: size } }],
    }));
    await page.waitForFunction((name) => document.querySelector('h1').textContent === name, `Size ${size}`);
    await step(page, 'done');
    const picture = [await page.locator('#diagram').screenshot()];
    await page.mouse.move(800, 400);
    for (let i = 0; i < 15; i++) await page.mouse.wheel(0, -120);
    await page.waitForTimeout(1200);
    picture.push(await page.locator('#diagram').screenshot());
    if (shots) await page.screenshot({ path: join(shots, `size-${size}.png`) });
    assert.ok(await alike(page, picture) < 0.9, `zooming did nothing at ${size}`);
    pictures.push(picture);
  }
  for (const other of [0, 2]) for (const i of [0, 1]) {
    const share = await alike(page, [pictures[other][i], pictures[1][i]]);
    assert.ok(share > 0.99, `sizes look different (${other}, ${i}): ${share}`);
  }
  const time = async () => Number((await page.locator('#time').textContent()).split(' ')[0]);
  assert.match(await page.locator('#time').textContent(), /^0\.00 \/ 4\.00 at 0\.1× speed$/);
  await page.getByRole('button', { name: 'Play the animation' }).click();
  await page.waitForTimeout(3000);
  const played = await time();
  assert.ok(played > 0.15 && played < 0.45, `3 s at a tenth of the speed gave ${played}`);
  assert.deepEqual(problems, []);
  await context.close();
}

/** The curves of a plot as they are drawn, in times and values: read from the paths, with the numbers on the axes */
const drawn = (page, plot) => page.evaluate((n) => {
  const picture = document.querySelectorAll('.plot')[n].querySelector('svg');
  const numbers = [...picture.querySelectorAll('.grid text')].filter((t) => !t.textContent.startsWith('×'))
    .map((t) => ({ x: Number(t.getAttribute('x')), y: Number(t.getAttribute('y')), value: Number(t.textContent.replace('−', '-')), isValue: t.getAttribute('text-anchor') === 'end' }));
  const line = (points, key) => {
    const [a, b] = [points[0], points.at(-1)];
    return (at) => a.value + ((at - a[key]) / (b[key] - a[key])) * (b.value - a.value);
  };
  const time = line(numbers.filter((t) => !t.isValue), 'x');
  const value = line(numbers.filter((t) => t.isValue), 'y');
  return [...picture.querySelectorAll('.curve')].map((path) => [...path.getAttribute('d').matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map(([, x, y]) => [time(Number(x)), value(Number(y))]));
}, plot);

/** The part of the width and height of the diagram that the yellow of the Tumbling Box covers, and whether it is cut off */
async function covered(page) {
  const picture = (await page.locator('#diagram').screenshot()).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const { width, height } = image;
    const context = new OffscreenCanvas(width, height).getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    let [left, right, top, bottom] = [width, 0, height, 0];
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] - pixels[i + 2] < 100 || pixels[i + 1] - pixels[i + 2] < 60) continue;
      const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
      [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
    }
    return [(right - left) / width, (bottom - top) / height, left < 2 || top < 2 || right > width - 3 || bottom > height - 3, bottom / height];
  }, picture);
}

/** The curves are those of the simulation, the marker and the diagram go together, and the plots can be zoomed and moved */
async function checkPlots() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  const { page, problems } = await open(context, await serve({ simplify: true }));
  await step(page, 'done');
  const { simulation } = JSON.parse(readFileSync(new URL('../src/examples/cart-and-pendulum.recording.json', import.meta.url), 'utf8'));
  const width = simulation.names.length;
  const before = await page.locator('#diagram').screenshot();
  await show(page, 'Report');
  await page.locator('.plot-area').first().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.getElementById('equations-status').textContent === 'Simplified', null, { timeout: 25000 });
  await page.evaluate(() => { const report = document.getElementById('report'); report.scrollTop = report.scrollHeight; });
  assert.deepEqual(await page.locator('.plot h3').allTextContents(), ['Generalized Coordinates', 'Generalized Speeds']);
  for (const plot of [0, 1]) {
    (await drawn(page, plot)).forEach((points, i) => {
      const column = 2 * plot + i;
      const real = simulation.times.map((t, k) => [t, simulation.states[k * width + column]]);
      assert.equal(points.length, real.length);
      const size = Math.max(...real.map(([, v]) => Math.abs(v)));
      points.forEach(([t, v], k) => assert.ok(Math.abs(t - real[k][0]) < 0.02 && Math.abs(v - real[k][1]) < 0.01 * size, `curve ${column} at ${real[k]} is drawn at ${[t, v]}`));
      for (const pick of [Math.min, Math.max]) assert.ok(Math.abs(pick(...points.map((p) => p[1])) - pick(...real.map((p) => p[1]))) < 0.01 * size);
    });
  }
  // The same in words
  await page.getByText('Lowest, highest and last values').first().click();
  const first = simulation.times.map((_, k) => simulation.states[k * width]);
  const cells = (await page.locator('.plot').first().locator('tbody tr').first().locator('td').allTextContents()).map((t) => Number(t.replace('−', '-')));
  [Math.min(...first), Math.max(...first), first.at(-1)].forEach((value, i) => assert.ok(Math.abs(cells[i] - value) < 1e-3, `${cells} is not ${value}`));

  const area = page.locator('.plot-area').first();
  await area.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const time = async () => Number((await page.locator('#time').textContent()).split(' ')[0]);
  const range = async () => (await page.locator('#plots-range').textContent()).match(/[\d.]+/g).map(Number);
  const box = await area.boundingBox();
  const at = (part) => box.x + 38 + part * (box.width - 48);

  // A click and a drag choose the time, and move the diagram
  await page.mouse.move(at(0.3), box.y + 80);
  await page.mouse.down();
  assert.ok(Math.abs((await time()) - 3) < 0.15);
  await page.mouse.move(at(0.6), box.y + 90, { steps: 4 });
  await page.mouse.up();
  assert.ok(Math.abs((await time()) - 6) < 0.15);
  await show(page, 'Diagram');
  await page.waitForTimeout(200);
  assert.ok(Math.abs((await time()) - 6) < 0.15);
  assert.ok(!before.equals(await page.locator('#diagram').screenshot()), 'the diagram did not move');
  await show(page, 'Report');
  const reading = Number((await page.locator('.legend .reading').first().textContent()).replace('−', '-'));
  const k = simulation.times.findIndex((t) => t > 6);
  assert.ok(Math.abs(reading - simulation.states[k * width]) < 0.15, `${reading}`);

  // Zooming by the wheel is only with Ctrl, about the pointer, and in all plots
  await page.mouse.move(at(0.5), box.y + 80);
  await page.mouse.wheel(0, 0);
  await page.keyboard.down('Control');
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -120); // (which arrive as 60, as the screen has two pixels for one)
  await page.keyboard.up('Control');
  await page.waitForTimeout(200);
  const [from, to] = await range();
  assert.ok(to - from < 2 && from > 3.5 && to < 6.5, `${from} to ${to}`);
  for (const plot of [0, 1]) for (const points of await drawn(page, plot)) {
    const inside = simulation.times.filter((t) => t >= from && t <= to).length;
    assert.ok(points.length >= inside && points.length <= inside + 3);
  }
  // The keyboard moves the part that is shown, the time, and goes back to all
  await area.focus();
  await page.keyboard.press('Shift+ArrowRight');
  assert.ok((await range())[0] > from);
  await page.keyboard.press('Home');
  assert.equal(await time(), 0);
  await page.keyboard.press('0');
  assert.deepEqual(await range(), [0, 10]);
  assert.equal(await page.getByRole('button', { name: 'Show all of the plots' }).isEnabled(), false);

  // Playing stops when the diagram is left, and the marker is at the time that it reached. The curves are drawn once more, when they are shown.
  await page.evaluate(() => {
    window.curves = 0;
    new MutationObserver((list) => { for (const { target } of list) window.curves += target.matches('.curve') ? 1 : 0; })
      .observe(document.getElementById('plots-list'), { subtree: true, attributes: true, attributeFilter: ['d'] });
  });
  await show(page, 'Diagram');
  await page.getByRole('button', { name: 'Play the animation' }).click();
  await page.waitForTimeout(1500);
  await show(page, 'Report');
  const reached = await time();
  assert.ok(reached > 1, `${reached}`);
  await page.waitForTimeout(400);
  assert.equal(await time(), reached);
  assert.ok(await page.evaluate(() => window.curves) <= 4);
  assert.ok(await page.evaluate(() => {
    const [marker, seek] = [document.querySelector('.now').getBoundingClientRect(), document.getElementById('seek')];
    const box = document.querySelector('.grid .base').getBoundingClientRect();
    return Math.abs((marker.x - box.x) / box.width - seek.value / 10) < 0.01;
  }), 'the marker is not at the time');
  assert.equal(await area.getAttribute('aria-valuetext'), `${reached.toFixed(2)} seconds`);
  await page.mouse.move(at(0.5), box.y + 80);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(200);
  assert.ok(Math.abs((await time()) - 5) < 0.15, 'it plays though it was paused');

  // A drag of the slider holds the simulation, which then goes on
  await show(page, 'Diagram');
  await page.getByRole('button', { name: 'Play the animation' }).click();
  const slider = await page.locator('#seek').boundingBox();
  await page.mouse.move(slider.x + slider.width * 0.2, slider.y + slider.height / 2);
  await page.mouse.down();
  await page.mouse.move(slider.x + slider.width * 0.3, slider.y + slider.height / 2, { steps: 3 });
  const held = await time();
  assert.ok(Math.abs(held - 3) < 0.3, `${held}`);
  await page.waitForTimeout(400);
  assert.equal(await time(), held);
  await page.mouse.up();
  await page.waitForTimeout(400);
  assert.ok((await time()) > held + 0.1, 'it did not go on');
  await page.getByRole('button', { name: 'Pause the animation' }).click();
  await show(page, 'Report');

  // A curve that is hidden leaves the axis to the others
  const lowest = (points) => Math.min(...points.map((p) => p[1]));
  await page.locator('.legend button').nth(1).click();
  const [cart, pin] = await drawn(page, 0);
  assert.equal(pin.length, 0);
  assert.ok(Math.abs(lowest(cart) - Math.min(...first)) < 0.01);

  // Another model starts from all of its own time, and names from a file are text
  const model = wedgeModel();
  model.components.push({ type: 'rigid_translation', args: { name: 'T', parent: 'A', x: 0.1 } }, { type: 'position_sensor', args: { point: 't' } });
  await page.locator('#file').setInputFiles(jsonFile('sensor.json', model));
  await page.waitForFunction(() => document.querySelector('h1').textContent === 'Wedge');
  await step(page, 'done');
  assert.deepEqual(await range(), [0, 2]);
  assert.ok((await page.locator('.plot h3').allTextContents()).includes('Positions'));
  assert.equal(await page.locator('.plot').first().locator('.legend button').count(), 0); // one curve
  // The box is in the part of the view that the controls leave free, and fills most of it, also in a low window
  await show(page, 'Diagram');
  await choose(page, /Tumbling Box/);
  await step(page, 'done');
  // (at a time when it stands up, as the view has room for that)
  await page.evaluate(() => { const seek = document.getElementById('seek'); seek.value = 0.39; for (const type of ['input', 'change']) seek.dispatchEvent(new Event(type)); });
  for (const size of [{ width: 1280, height: 800 }, { width: 1280, height: 420 }, { width: 760, height: 390 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(300);
    const free = await page.evaluate(() => 1 - document.getElementById('controls').offsetHeight / document.getElementById('diagram').clientHeight);
    const [across, down, isCut, bottom] = await covered(page);
    assert.ok(!isCut && bottom <= free && Math.max(across, down / free) > 0.6, `${JSON.stringify(size)}: ${[across, down, isCut, bottom, free]}`);
  }
  assert.deepEqual(problems, []);
  await context.close();
}

/** On a phone: a finger sideways is the time, up or down scrolls, and two fingers zoom */
async function checkTouch() {
  const context = await browser.newContext({ ...phone, colorScheme: 'dark' });
  const { page, problems } = await open(context, await serve({ simplify: true }));
  await step(page, 'done');
  assert.equal(await page.locator('#plots').isVisible(), false);
  await page.getByRole('tab', { name: 'Report' }).tap();
  await page.waitForFunction(() => document.getElementById('equations-status').textContent === 'Simplified', null, { timeout: 25000 });
  const home = await page.evaluate(() => { document.querySelector('.plot-area').scrollIntoView(); document.getElementById('report').scrollTop -= 60; return document.getElementById('report').scrollTop; });
  const box = await page.locator('.plot-area').first().boundingBox();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const client = await context.newCDPSession(page);
  const touch = (type, ...points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const time = async () => Number((await page.locator('#time').textContent()).split(' ')[0]);
  const scrolled = () => page.evaluate(() => document.getElementById('report').scrollTop);
  const y = box.y + 90;
  const drag = async (starts, ends) => {
    await touch('touchStart', ...starts);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', ...starts.map(([x, sy], k) => [x + ((ends[k][0] - x) * i) / 8, sy + ((ends[k][1] - sy) * i) / 8]));
      await page.waitForTimeout(16);
    }
    await touch('touchEnd');
    await page.waitForTimeout(300);
  };
  await drag([[100, y]], [[280, y + 5]]);
  const chosen = await time();
  assert.ok(chosen > 5 && chosen < 9, `${chosen}`);
  assert.equal(await scrolled(), home);
  await drag([[200, y]], [[204, y - 110]]);
  assert.ok(await scrolled() > home + 50, 'the plots did not scroll');
  assert.equal(await time(), chosen);
  await page.evaluate((to) => { document.getElementById('report').scrollTop = to; }, home);
  await page.waitForTimeout(100);
  await drag([[170, y], [230, y]], [[90, y], [310, y]]);
  const [from, to] = (await page.locator('#plots-range').textContent()).match(/[\d.]+/g).map(Number);
  assert.ok(to - from > 1.5 && to - from < 5, `${from} to ${to}`);
  assert.equal(await time(), chosen, 'pinching chose a time');
  if (shots) await page.screenshot({ path: join(shots, 'phone-plots.png') });
  assert.deepEqual(problems, []);
  await context.close();
}

/** The equations show at once and are simplified one by one, which can be stopped, and does not hold up another model */
async function checkEquations() {
  const context = await browser.newContext({ ...desktop, viewport: { width: 860, height: 800 }, colorScheme: 'light' });
  const { page, problems, workers } = await open(context, await serve({ simplify: true, entry: 700 }));
  const status = () => page.locator('#equations-status').textContent();
  const text = () => page.locator('#equations-content').innerText();
  await show(page, 'Report');
  await page.getByText('The equations come when they are derived.').waitFor();
  await step(page, 'done');
  // The model can be played before its entries are simplified, though its settings ask for that
  assert.equal(await page.locator('#play').isEnabled(), true);
  assert.notEqual(await status(), 'Simplified');

  // The quick ones, and then the simplified ones
  const reaches = (words) => page.waitForFunction((w) => document.getElementById('equations-status').textContent === w, words, { timeout: 25000 });
  await page.waitForFunction(() => document.getElementById('equations-status').textContent.startsWith('Simplifying'));
  const quick = await text();
  assert.match(quick, /Kinematic Equations[\s\S]*Mass Matrix[\s\S]*Forcing/);
  assert.equal(await page.locator('.state').count(), 5);
  await reaches('Simplifying, 2 of 5');
  assert.equal(await page.locator('.state').count(), 3);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.waitForTimeout(1200); // (the entry that was on its way still comes)
  assert.equal(await status(), '3 of 5 simplified');
  await page.waitForTimeout(1000);
  assert.equal(await status(), '3 of 5 simplified');
  assert.equal(workers.length, 1);
  await page.getByRole('button', { name: 'Simplify', exact: true }).click();
  // An entry that is replaced above does not move what is read
  const meaning = page.locator('.plot h3').first();
  const where = () => meaning.evaluate((list) => list.getBoundingClientRect().top);
  await meaning.evaluate((list) => list.scrollIntoView());
  const placed = await where();
  await reaches('Simplified');
  assert.ok(placed > 0 && Math.abs(await where() - placed) < 2, `what was read moved from ${placed} to ${await where()}`);
  assert.notEqual(await text(), quick);
  assert.equal(await page.locator('.state').count(), 0);
  assert.equal(await page.locator('#equations-simplify').isVisible(), false);
  assert.equal(await page.locator('#equations-said').textContent(), 'The equations of motion are simplified.');

  // Entry by entry what the library gives
  const library = await equationsOf('cart-and-pendulum');
  const shown = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.entry')].map((entry) => [entry.dataset.key,
    [...entry.childNodes].map((node) => (node.nodeName === 'SUB' ? `_{${node.textContent}}` : node.nodeName === 'SUP' ? `**${node.textContent}` : node.textContent)).join('')])));
  const same = (key, entry) => assert.equal(shown[key]?.replaceAll('−', '-').replace(/[ \u00a0]/g, ''), entry[1].replace(/(?<!\*)\*(?!\*)| /g, ''), key);
  library.mass_matrix.forEach((row, i) => row.forEach((entry, j) => { if (j >= i) same(`M${i},${j}`, entry); }));
  library.forcing.forEach(([entry], i) => same(`F${i}`, entry));
  library.kindiffdict.forEach((entry, i) => same(`q${i}`, entry));

  // An equation is copied as sympy reads it
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy M12 as text' }).click();
  await page.locator('.copy[title=Copied]').waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `M12 = ${library.mass_matrix[0][1][0]}`);
  assert.equal(await page.locator('#equations .equation').filter({ hasText: 'M12' }).locator('.math').first().textContent(), 'M12 = M21');

  if (shots) {
    await page.evaluate(() => { document.getElementById('report').scrollTop = document.getElementById('equations').offsetTop; });
    await page.screenshot({ path: join(shots, 'desktop-equations.png') });
  }

  // Another model that is opened in the middle of it is not held up, and nothing of the one before comes into it
  await choose(page, /Double Pendulum/);
  await page.waitForFunction(() => document.getElementById('equations-status').textContent.startsWith('Simplifying'));
  await choose(page, /Tumbling Box/);
  assert.equal(await text(), '');
  await page.waitForFunction(() => document.getElementById('equations-status').textContent.startsWith('Simplifying'));
  assert.match(await text(), /IyyBox|Iyy\.Box/);
  assert.doesNotMatch(await text(), /Upper/);
  assert.equal(await page.locator('.matrix').first().locator('td').count(), 9);
  assert.equal(workers.length, 1);
  // Playing goes on meanwhile, and the page can be left
  await show(page, 'Diagram');
  await page.waitForTimeout(1500);
  const left = await status();
  await page.waitForTimeout(1500);
  assert.equal(await status(), left, 'it went on simplifying while no one looks');

  // Names from a file are text. A model that cannot be made has no equations.
  await show(page, 'Report');
  const loose = wedgeModel();
  loose.components[1].args.parent = 'Nobody';
  await page.locator('#file').setInputFiles(jsonFile('loose.json', loose));
  await page.getByText('There are no equations, as this model could not be made.').waitFor();
  assert.deepEqual(problems, []);
  await context.close();
}

/** An entry that sympy fails at stays as it was, says so, and does not hold up the others */
async function checkRefused() {
  const context = await browser.newContext(desktop);
  const { page, problems } = await open(context, await serve({ simplify: true, fails: true }));
  await step(page, 'done');
  await show(page, 'Report');
  await choose(page, /Tumbling Box/);
  await page.waitForFunction(() => document.getElementById('equations-status').textContent === 'Simplified', null, { timeout: 25000 });
  assert.deepEqual(await page.locator('.state').allTextContents(), ['could not be simplified']);
  assert.match(await page.locator('[data-key="F0"]').textContent(), /could not be simplified$/);
  assert.match(await page.locator('[data-key="F1"]').textContent(), /^\(−Ixx\.Box/);
  // The axes of a frame have a subscript, and the name of a body stays whole
  await page.locator('#file').setInputFiles(jsonFile('spin.json', { schema: 2, settings: { model_name: 'Spin', time_duration: 0.5, simplify_equations: true }, components: [
    { type: 'spherical_joint', args: { name: 'S', dof: [{ rate: 1 }, { rate: 2 }, { rate: 3 }] } },
    { type: 'general_rigid_body', args: { name: 'spin_frame', parent: 'S', mass: 1, ixx: 1, iyy: 2, izz: 3 } },
    { type: 'revolute_joint', args: { name: 'the_pin', parent: 'S' } }, { type: 'body_box', args: { name: 'my_box', parent: 'the_pin', density: 1, length: 1, width: 1, height: 2 } }] }));
  await page.waitForFunction(() => document.querySelector('h1').textContent === 'Spin' && document.getElementById('equations-status').textContent === 'Simplified', null, { timeout: 25000 });
  const about = page.locator('#symbols .words').filter({ hasText: 'moment of inertia' }).first();
  assert.match(await about.innerHTML(), /about the s<sub>x<\/sub> axis for the body spin_frame/);
  // (the library leaves the underscore out for a body with a given inertia)
  const names = await page.locator('#symbols .words .math:first-child').evaluateAll((all) => all.map((name) => name.innerHTML.replace(/<\/?i>/g, '')));
  for (const name of ['θ<sub>the_pin</sub>', 'I<sub>xx.spinframe</sub>', 'I<sub>xx.my_box</sub>']) assert.ok(names.includes(name), `${name} is not in ${names}`);
  assert.deepEqual(problems, []);
  await context.close();
}

/** Stopping in the middle of an entry that takes very long ends the worker, and leaves everything else */
async function checkLong() {
  const context = await browser.newContext({ ...phone, colorScheme: 'light' });
  const { page, problems, workers } = await open(context, await serve({ simplify: true, entry: 8000 }));
  await step(page, 'done');
  await page.getByRole('tab', { name: 'Report' }).tap();
  const is = (words) => page.waitForFunction((w) => document.getElementById('equations-status').textContent === w, words, { timeout: 25000 });
  await is('Simplifying, 1 of 5');
  await page.getByRole('button', { name: 'Stop', exact: true }).tap();
  await is('1 of 5 simplified');
  await page.waitForTimeout(8000); // Python has started again by now
  assert.equal(workers.length, 2);
  assert.equal(await page.locator('#engine').getAttribute('data-step'), 'done');
  assert.equal(await page.evaluate(() => performance.getEntriesByName('simulated').length), 1, 'it was simulated again');
  assert.equal(await page.locator('.state').count(), 4);
  assert.equal(await page.locator('#play').isEnabled(), true);
  assert.ok(await page.evaluate(() => document.getElementById('report').scrollWidth <= document.getElementById('report').clientWidth), 'too wide');
  await page.getByRole('button', { name: 'Simplify', exact: true }).tap();
  await is('Simplifying, 2 of 5');
  assert.equal(workers.length, 2);
  if (shots) await page.screenshot({ path: join(shots, 'phone-equations.png') });
  // Another model ends the entry that runs
  await page.getByRole('button', { name: 'Open the list of models' }).click();
  await choose(page, /Tumbling Box/);
  await page.waitForFunction(() => /1 box/.test(document.getElementById('diagram').getAttribute('aria-label')), null, { timeout: 7500 });
  await step(page, 'done');
  assert.deepEqual(problems, []);
  await context.close();
}

/** Each example runs, and says how long it takes from the choice to the simulation */
async function checkExamples() {
  const context = await browser.newContext(desktop);
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  const took = [];
  for (const [i, name] of (await page.locator('#examples button').allTextContents()).entries()) {
    const button = page.locator('#examples button').nth(i);
    const before = await simulations(page);
    const began = Date.now();
    await button.click();
    assert.deepEqual([await page.locator('h1').textContent(), await page.locator('#current-model').textContent()], [name, name]);
    await page.waitForFunction((n) => performance.getEntriesByName('simulated').length > n, before, { timeout: 25000 });
    await step(page, 'done');
    took.push(`${name} ${((Date.now() - began) / 1000).toFixed(1)} s`);
    await page.waitForTimeout(300);
    assert.ok(await colors(page) > 100, `${name} is not drawn`);
    if (shots) await page.screenshot({ path: join(shots, `example-${i}.png`) });
  }
  console.log(`examples: ${took.join(', ')}`);
  assert.deepEqual(problems, []);
  await context.close();
}

/** What the report has is what the library says, for every example, and it fits in windows of all sizes */
async function checkReport() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  await show(page, 'Report');
  const { Mechanism } = await library();
  const files = ['three-link-pendulum', 'spinning-box', 'drubble', 'cart-and-pendulum', 'double-pendulum', 'tumbling-box'];
  for (const [i, file] of files.entries()) {
    await page.locator('#examples button').nth(i).click();
    await page.waitForFunction(() => document.getElementById('frames-content').children.length > 0, null, { timeout: 25000 });
    const mechanism = new Mechanism(readFileSync(new URL(`../src/examples/${file}.json`, import.meta.url), 'utf8'));
    mechanism.solve();
    const { frames, points, bodies, loads } = mechanism.report();
    const read = await page.evaluate(() => {
      // An expression as the library writes it, without spaces, products and braces
      const plain = (entry) => [...entry.childNodes].map((node) => (node.nodeName === 'SUB' ? `_${node.textContent}` : node.nodeName === 'SUP' ? `^${node.textContent}` : node.textContent)).join('').replaceAll('−', '-').replace(/[ \u00a0]/g, '');
      return Object.fromEntries([...document.querySelectorAll('.block')].map((block) => [block.dataset.key, { title: block.firstChild.textContent, text: block.textContent, entries: [...block.querySelectorAll('.entry')].map(plain) }]));
    });
    const plain = ([, shown]) => shown.replace(/\bpi\b/g, 'π').replaceAll('**', '^').replace(/[*{} ]/g, '').replace(/\^\(([^()]*)\)/g, '^$1');
    for (const frame of frames.slice(1)) assert.deepEqual(read[`frames:${frame.key}`].entries, [...frame.dcm.flat(), frame.omega].map(plain));
    for (const point of points.slice(1)) assert.deepEqual(read[`points:${point.key}`].entries, [point.position, point.velocity].map(plain));
    for (const body of bodies.solid_bodies) for (const part of ['mass', 'ixx', 'iyy', 'izz']) assert.ok(read[`bodies:solid:${body.name[0]}`].entries.some((entry) => entry.startsWith(`${plain([, body[part].expression])}=`)), `${part} of ${body.name[0]}`);
    loads.user_loads.forEach((load, k) => assert.ok(read[`loads:users:${k}`].entries.includes(plain([, load.force ?? load.moment]))));
    assert.equal(Object.keys(read).filter((key) => /^(frames|points):/.test(key)).length, frames.length + points.length);
    const { coordinates, speeds } = mechanism.states();
    assert.equal(await page.locator('#symbols .words').count(), mechanism.constants().length + mechanism.bodyConstants().length + coordinates.length + speeds.length);
    for (const line of await page.locator('#symbols .words').allTextContents()) assert.match(line, /[^.]\.$/);
    if (!loads.user_loads.length) assert.equal(await page.locator('#loads-note').textContent(), 'The model has no loads.');
    assert.equal(await page.locator('#loads-note').isVisible(), !loads.user_loads.length);
    mechanism.close();
    for (const [width, height] of [[390, 844], [844, 390], [820, 1180], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(80);
      const wide = await page.evaluate(() => {
        const report = document.getElementById('report');
        const strip = document.getElementById('sections').getBoundingClientRect();
        const covered = [...report.querySelectorAll('.copy, .blocks .words, .matrix-frame')].filter((element) => element.getBoundingClientRect().right > strip.left).length;
        return [document.documentElement.scrollWidth - innerWidth, report.scrollWidth - report.clientWidth, covered];
      });
      assert.deepEqual(wide, [0, 0, 0], `${file} at ${width} x ${height}`);
    }
  }
  // A wide matrix scrolls by itself, also with the keyboard
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => document.querySelectorAll('#examples button')[1].click());
  await page.waitForFunction(() => document.getElementById('frames-content').children.length > 0, null, { timeout: 25000 });
  const matrix = page.locator('#frames .matrix-frame').first();
  assert.ok(await matrix.evaluate((frame) => frame.scrollWidth > frame.clientWidth + 100));
  await matrix.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  assert.ok(await matrix.evaluate((frame) => frame.scrollLeft > 0));
  assert.deepEqual(problems, []);
  await context.close();
}

/** The sections come one by one, without moving what is read. The buttons go to them, and can be hidden. */
async function checkSections() {
  const context = await browser.newContext({ ...phone, colorScheme: 'dark' });
  const server = await serve({ simplify: true, report: JSON.stringify({ points: 600, bodies: 600, loads: 600, frames: 2500 }) });
  const { page, problems, workers } = await open(context, server);
  await show(page, 'Report');
  await page.getByText('This comes when the model has been simulated.').first().waitFor();
  assert.deepEqual(await page.locator('#report h2').allTextContents(), ['Symbols', 'Frames', 'Points', 'Bodies', 'Loads', 'Equations of Motion', 'Plots']);
  await page.waitForFunction(() => document.getElementById('points-content').children.length > 0, null, { timeout: 25000 });
  // The symbols and the quick equations are there by now, and nothing is simplified before the frames are there
  assert.ok(await page.locator('#symbols .words').count() > 10);
  assert.ok(await page.locator('#equations .state').count() === 5);
  assert.equal(await page.locator('#frames .block').count(), 0);
  const settled = () => page.waitForFunction(() => { const { scrollTop } = document.getElementById('report'); const same = window.before === scrollTop; window.before = scrollTop; return same; }, null, { polling: 150 });
  const go = async (name) => {
    await page.getByRole('button', { name: `Go to ${name}`, exact: true }).tap();
    await page.waitForFunction((title) => {
      const heading = [...document.querySelectorAll('#report h2')].find((h2) => h2.textContent === title);
      return Math.abs(heading.closest('section').getBoundingClientRect().top - document.getElementById('report').getBoundingClientRect().top) < 2;
    }, name, { timeout: 5000 });
    await settled();
  };
  const top = (id) => page.evaluate((i) => document.getElementById(i).getBoundingClientRect().top - document.getElementById('report').getBoundingClientRect().top, id);
  const current = () => page.locator('#sections [aria-current]').getAttribute('aria-label');
  assert.equal(await current(), 'Go to Symbols');
  await go('Equations of Motion');
  assert.ok(Math.abs(await top('equations')) < 2);
  assert.equal(await current(), 'Go to Equations of Motion');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'equations-title');
  // The frames come above it
  await page.waitForFunction(() => document.getElementById('frames-content').children.length > 0, null, { timeout: 25000 });
  assert.ok(Math.abs(await top('equations')) < 60, `what is read moved by ${await top('equations')}`);
  await page.waitForFunction(() => document.getElementById('equations-status').textContent === 'Simplified', null, { timeout: 25000 });
  assert.equal(workers.length, 1);
  for (const [id, name] of [['frames', 'Frames'], ['points', 'Points'], ['bodies', 'Bodies'], ['loads', 'Loads'], ['plots', 'Plots'], ['symbols', 'Symbols']]) {
    await go(name);
    assert.ok(Math.abs(await top(id)) < 2, `${name} is at ${await top(id)}`);
    assert.equal(await current(), `Go to ${name}`);
  }
  // The title stays at the top while its section is read
  await go('Bodies');
  await page.evaluate(() => { document.getElementById('report').scrollTop += 150; });
  await settled();
  assert.ok(Math.abs(await page.evaluate(() => document.querySelector('#bodies .section-title').getBoundingClientRect().top - document.getElementById('report').getBoundingClientRect().top)) < 1);
  if (shots) await page.screenshot({ path: join(shots, 'phone-bodies.png') });
  // Another tab leaves the place
  const place = await top('bodies');
  await show(page, 'Diagram');
  assert.equal(await page.locator('#sections').isVisible(), false);
  await show(page, 'Report');
  await page.waitForTimeout(200);
  assert.ok(Math.abs(await top('bodies') - place) < 2);
  // The buttons can be hidden, which is kept
  await page.getByRole('button', { name: 'Hide the section buttons' }).tap();
  assert.equal(await page.locator('#section-list').isVisible(), false);
  await page.reload();
  await show(page, 'Report');
  assert.equal(await page.locator('#section-list').isVisible(), false);
  await page.getByRole('button', { name: 'Show the section buttons' }).tap();
  assert.equal(await page.locator('#section-list button').count(), 7);
  assert.equal(await page.locator('#section-list').isVisible(), true);

  // In a high window too, the last title reaches the top, and the button of its section is marked
  for (const [width, height] of [[820, 1180], [1920, 1000]]) {
    await page.setViewportSize({ width, height });
    await go('Plots');
    assert.equal(await current(), 'Go to Plots');
    await page.evaluate(() => { document.getElementById('report').scrollTop = 1e6; });
    await settled();
    assert.equal(await current(), 'Go to Plots');
  }
  await page.setViewportSize(phone.viewport);

  // A model that can be made, but not simulated, has all but the equations and plots. Its texts are text.
  await page.locator('#file').setInputFiles(jsonFile('still.json', { schema: 2, settings: { model_name: 'Still' }, components: [
    { type: 'param', args: { name: 'k', value: 7, description: 'a <b>length</b>' } }, { type: 'rigid_translation', args: { name: 'T', x: 'k' } }, { type: 'particle', args: { name: 'P', point: 't', mass: 5.98e-13 } }] }));
  await step(page, 'refused');
  await page.waitForFunction(() => document.querySelectorAll('#points .block').length === 2, null, { timeout: 10000 });
  assert.ok((await page.locator('#symbols-content').textContent()).includes('k = 7 is the a <b>length</b>.'));
  // (a very small number is not nothing)
  assert.match(await page.locator('#symbols-content').textContent(), /= 5\.98e−13 is the mass/);
  assert.match(await page.locator('#points-content').textContent(), /located at the vector k i relative to the origin/);
  await page.locator('#bodies-content').getByText('The particle P is located at the point t').waitFor();
  await page.getByText(/^There are no equations, as /).waitFor();
  await page.getByText('There are no plots, as this model could not be simulated.').waitFor();
  // Of one that cannot be made, each section says why it is empty
  const loose = wedgeModel();
  loose.components[1].args.parent = 'Nobody <i>';
  await page.locator('#file').setInputFiles(jsonFile('loose.json', loose));
  for (const name of ['symbols', 'frames', 'points', 'bodies', 'loads']) {
    await page.locator(`#${name}-note`).getByText(new RegExp(`^There are no ${name}: .*Nobody <i>`)).waitFor();
    assert.equal(await page.locator(`#${name} .block`).count(), 0);
  }
  assert.deepEqual(problems, []);
  await context.close();
}

const press = (page, name, exact = true) => page.getByRole('button', { name, exact }).click();
const row = (page, name) => page.locator('.component').filter({ hasText: name }).innerText();
const refused = (page) => page.locator('.refusal').textContent();
/** The headers of the lists of components: each kind and how many there are of it */
const kinds = (page) => page.locator('.card-title .kind-name').evaluateAll((all) => all.map((e) => `${e.firstChild.textContent} (${e.querySelector('.count')?.textContent ?? 0})`));
const counted = (page, kind, count) => page.waitForFunction(([k, n]) => [...document.querySelectorAll('.kind-name')].some((e) => e.firstChild.textContent === k && (e.querySelector('.count')?.textContent ?? '0') === n), [kind, String(count)]);
const component = (page, name) => page.locator('.component').filter({ has: page.locator('strong').getByText(name, { exact: true }) });
/** A press on a component edits it */
const edit = (page, name) => component(page, name).first().click();
/** Deletes from the list, by the actions that a right click shows */
const remove = async (page, name) => {
  await component(page, name).first().click({ button: 'right' });
  await page.getByRole('button', { name: `Delete ${name}`, exact: true }).first().click();
};
/** A new one, from the line at the end of the list of its kind, which is opened for it */
const add = async (page, kind) => {
  const title = page.locator('.card-title').filter({ has: page.locator('.kind-name', { hasText: new RegExp(`^${kind}\\d*$`) }) });
  if (await title.getAttribute('aria-expanded') === 'false') await title.click();
  await press(page, `New ${kind}`);
};

/** A component is changed in its form, and the diagram follows. The example stays, and its copy has the changes and their history. */
async function checkEditor() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  const { page, problems, workers } = await open(context, await serve({ refuses: 'Bad' }));
  await step(page, 'done');
  await press(page, 'Edit the model');
  await press(page, 'Bodies');
  assert.deepEqual(await kinds(page), ['Particle (1)', 'General Rigid Body (0)', 'Rigid Body Box (1)', 'Rigid Body Cylinder (1)', 'Rigid Body Cone (0)', 'Rigid Body Mesh (0)']);
  assert.equal(await row(page, 'Car'), 'Car\n0.6 × 0.3 × 0.4\nDensity 25');

  // Typing: the diagram follows, with the camera where it is, and the rest waits
  await edit(page, 'Car');
  assert.equal(await page.locator('#editor-title').textContent(), 'Rigid Body Box');
  const before = await page.locator('#stage').screenshot();
  await page.getByLabel('Color').selectOption('Red');
  await step(page, 'held');
  await page.waitForTimeout(200);
  const red = await page.locator('#stage').screenshot();
  const share = await alike(page, [before, red]);
  assert.ok(share > 0.8 && share < 0.98, `the camera moved, or the color stayed: ${share}`);
  assert.equal(await page.locator('#play').isEnabled(), false);
  assert.equal(await page.locator('#undo').isEnabled(), false);
  assert.equal(await page.locator('.plot').count(), 0);
  // What is wrong is said, and the last good model stays
  await page.getByLabel('Length').fill('nothing');
  await page.locator('.refusal').getByText(/must be a number or the name of a parameter/).waitFor();
  await press(page, 'Done');
  assert.equal(await page.locator('#editor-title').textContent(), 'Rigid Body Box');
  // Cancel takes it all back, and there is no copy
  await press(page, 'Cancel');
  await step(page, 'done');
  assert.equal(await row(page, 'Car'), 'Car\n0.6 × 0.3 × 0.4\nDensity 25');
  assert.equal(await page.getByText('My models', { exact: true }).isVisible(), false);
  assert.equal(await page.locator('#undo').isEnabled(), false);

  // Done makes one change of it, at once, also within the pause
  await edit(page, 'Car');
  await page.getByLabel('Length').fill('1');
  await page.waitForTimeout(600);
  await page.getByLabel('Width').fill('0.5');
  await press(page, 'Done');
  await page.getByText('My models', { exact: true }).waitFor();
  await step(page, 'done');
  assert.equal(await row(page, 'Car'), 'Car\n1 × 0.5 × 0.4\nDensity 25');
  assert.equal(await page.locator('#undo').getAttribute('title'), 'Undo Edited rigid body box Car');
  assert.equal(await page.locator('#play').isEnabled(), true);
  // The shortcuts, which are the field's own in a field
  await page.keyboard.press('Control+z');
  assert.match(await row(page, 'Car'), /0\.6 × 0\.3/);
  assert.equal(await page.locator('#redo').getAttribute('title'), 'Redo Edited rigid body box Car');
  await page.keyboard.press('Control+Shift+z');
  assert.match(await row(page, 'Car'), /1 × 0\.5/);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  assert.match(await row(page, 'Car'), /1 × 0\.5/);
  await edit(page, 'Car');
  await page.getByLabel('Length').fill('3');
  await page.keyboard.press('Control+z');
  assert.equal(await page.getByLabel('Length').inputValue(), '1');
  await press(page, 'Cancel');

  // The example is as it was, and the copy keeps its changes and their history
  await page.locator('#examples button').filter({ hasText: 'Cart and Pendulum' }).click();
  assert.match(await row(page, 'Car'), /0\.6 × 0\.3/);
  assert.equal(await page.locator('#undo').isEnabled(), false);
  // An open form is kept when another model is opened
  await edit(page, 'Rod');
  await page.getByLabel('Radius').fill('0.1');
  await page.locator('#opened button.row').click();
  assert.match(await row(page, 'Car'), /1 × 0\.5/);
  assert.match(await row(page, 'Rod'), /Radius 0\.03/);
  assert.equal(await page.locator('#undo').isEnabled(), true);
  assert.equal(await page.locator('#opened button.row').count(), 2);
  await page.locator('#opened button.row').nth(1).click();
  assert.match(await row(page, 'Rod'), /Radius 0\.1/);
  await step(page, 'done');

  // Deleting asks first, and what was attached to a joint goes to the inertial frame.
  await remove(page, 'Car');
  await page.getByRole('dialog', { name: 'Delete Car?' }).waitFor();
  await page.locator('#delete-no').click();
  await page.waitForFunction(() => !document.getElementById('delete').open);
  assert.equal(await page.locator('.component').count(), 3);
  await remove(page, 'Car');
  await page.locator('#delete-yes').click();
  await counted(page, 'Rigid Body Box', 0);
  await step(page, 'done');
  assert.match(await page.locator('#diagram').getAttribute('aria-label'), /^(?!.*box)/);
  await press(page, 'Undo Deleted rigid body box Car');
  await counted(page, 'Rigid Body Box', 1);
  await page.locator('#editor-back').click();
  await press(page, 'Joints');
  await remove(page, 'Cart');
  await page.locator('#delete-yes').click();
  await counted(page, 'Prismatic', 0);
  assert.equal(await row(page, 'Pin'), 'Pin\nMotion axis +Z\nInitial position 0.2');
  await step(page, 'done');
  await press(page, 'Undo Deleted prismatic joint Cart');
  assert.match(await row(page, 'Pin'), /Parent Cart/);

  // A new component. What only the engine refuses goes back to the last good one, and Done says why.
  await page.locator('#editor-back').click();
  await press(page, 'Bodies');
  await add(page, 'Particle');
  await page.waitForTimeout(500);
  assert.match(await page.locator('.refusal').getAttribute('class'), /hint/);
  await page.getByLabel('Mass').fill('2');
  await page.getByLabel('Name', { exact: true }).fill('Good');
  await page.waitForFunction(() => document.querySelector('.refusal').textContent === '');
  await step(page, 'held');
  await page.getByLabel('Name', { exact: true }).fill('Bad');
  await page.locator('.refusal').getByText('sympy says no').waitFor();
  await press(page, 'Done');
  await page.waitForTimeout(500);
  assert.match(await refused(page), /sympy says no/);
  await page.getByLabel('Name', { exact: true }).fill('Bad');
  await press(page, 'Done');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.form').count(), 1);
  await page.getByLabel('Name', { exact: true }).fill('<b>B</b>');
  await page.waitForTimeout(600);
  assert.equal(await page.locator('#editor b').count(), 0);
  await page.getByLabel('Name', { exact: true }).fill('Good');
  await press(page, 'Done');
  await counted(page, 'Particle', 2);
  assert.match(await page.locator('#undo').getAttribute('title'), /^Undo Created particle Good$/);
  await step(page, 'done');
  assert.equal(workers.length, 1, 'Python was started again');

  // The other places follow: the report has the new body, and a narrower window has the editor in the place of the content
  await show(page, 'Report');
  await page.locator('#bodies-content').getByRole('heading', { name: 'Good' }).waitFor({ timeout: 25000 });
  assert.equal(await page.locator('#editor').isVisible(), true);
  // In a narrower window it is over the content, which waits behind it, with undo and redo on the panel
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.locator('#editor.over').waitFor();
  assert.equal(await page.locator('h1').textContent(), 'Cart and Pendulum');
  assert.equal(await page.locator('main').evaluate((main) => main.inert), true);
  assert.equal(await page.locator('#editor #undo').isVisible(), true);
  await page.locator('#editor-title').focus();
  await page.keyboard.press('Escape');
  await page.locator('#editor').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('header #undo').isVisible(), true);
  assert.equal(await page.locator('main').evaluate((main) => main.inert), false);
  // It slides in, a page further in comes from the right, and only there is a way back
  await press(page, 'Edit the model');
  const moving = (id) => page.evaluate((i) => document.getElementById(i).getAnimations().length, id);
  assert.ok(await moving('editor') > 0, 'the panel did not slide');
  assert.equal(await page.locator('#editor-back').isVisible(), false);
  await press(page, 'Joints');
  assert.ok(await moving('editor-page') > 0, 'the page did not slide');
  assert.equal(await page.locator('#editor-back').isVisible(), true);
  await press(page, 'Back');
  assert.equal(await page.locator('#editor-back').isVisible(), false);
  await page.mouse.click(100, 400); // (beside the panel)
  await page.locator('#editor').waitFor({ state: 'hidden' });
  assert.deepEqual(problems, []);
  await context.close();
}

/** On a phone the editor is in the place of the content. Every form fits, has a name for each input, and changes nothing when it is cancelled. */
async function checkForms() {
  const context = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 }, colorScheme: 'dark' });
  // While Python is still on its way
  const { page, problems } = await open(context, await serve({ speed: 4e6 }));
  await press(page, 'Edit the model');
  await page.getByRole('heading', { name: 'Edit model' }).waitFor();
  // A sidebar at the right, with the diagram still seen beside it, and nothing to go back to
  await page.waitForFunction(() => document.getElementById('editor').getBoundingClientRect().right <= innerWidth + 0.5);
  assert.deepEqual(await page.locator('#editor').evaluate((panel) => { const box = panel.getBoundingClientRect(); return [box.left >= 40, Math.round(box.right) === innerWidth]; }), [true, true]);
  assert.equal(await page.locator('#editor-back').isVisible(), false);
  const groups = await page.locator('.editor-menu .row').allInnerTexts();
  assert.deepEqual(groups, ['Settings', 'Export', 'Classic', 'Joints', 'Bodies', 'Loads', 'Sensors']);
  let count = 0;
  for (const group of groups.slice(2)) {
    await press(page, group);
    for (const kind of await page.locator('[data-new]').evaluateAll((all) => all.map((b) => b.dataset.new).filter((each) => each !== 'Rigid Body Mesh'))) { // (which starts with a file)
      await add(page, kind);
      const said = await page.evaluate(() => {
        const inputs = [...document.querySelectorAll('.form input, .form select')];
        const page = document.getElementById('editor-page');
        return { inputs: inputs.length, unnamed: inputs.filter((input) => !input.labels[0]?.textContent.trim()).map((input) => input.dataset.key), wide: [document.documentElement.scrollWidth - innerWidth, page.scrollWidth - page.clientWidth] };
      });
      assert.ok(said.inputs > 0, `${kind} has no inputs`);
      assert.deepEqual([said.unnamed, said.wide], [[], [0, 0]], kind);
      await press(page, 'Cancel');
      assert.ok((await kinds(page)).some((title) => title.startsWith(`${kind} (`)));
      count += 1;
    }
    await press(page, 'Back');
  }
  assert.equal(count, 32);
  assert.equal(await page.locator('#undo').isEnabled(), false);
  // The titles follow what is chosen, and a section without values is closed
  await press(page, 'Joints');
  await edit(page, 'Pin');
  await page.getByText('Rotation Z', { exact: true }).waitFor();
  await page.getByLabel('Motion axis').focus();
  await page.getByLabel('Motion axis').selectOption('+X');
  await page.getByText('Rotation X', { exact: true }).waitFor();
  assert.equal(await page.getByLabel('Motion axis').evaluate((select) => select === document.activeElement), true);
  assert.equal(await page.getByLabel('Roll (about X)').isVisible(), false);
  // The name can be read, and in a low window the bar leaves its room to the form
  assert.deepEqual(await page.evaluate(() => ['editor-title', 'editor-subtitle'].map((id) => { const line = document.getElementById(id); return [line.textContent, line.scrollWidth <= line.clientWidth]; })), [['Revolute Joint', true], ['Edit Pin', true]]);
  await page.setViewportSize({ width: 700, height: 390 });
  assert.ok((await page.locator('.form-body').evaluate((body) => body.closest('.form').querySelector('.form-foot').getBoundingClientRect().top - document.getElementById('editor-page').getBoundingClientRect().top)) > 240);
  await page.setViewportSize({ width: 320, height: 640 });
  await press(page, 'Origin');
  assert.equal(await page.getByLabel('Roll (about X)').isVisible(), true);
  await page.getByLabel('Motion axis').selectOption('+Z');
  await page.getByLabel('Initial position').fill('1');
  if (shots) await page.screenshot({ path: join(shots, 'phone-form.png') });
  // Closing the panel keeps the form as one change, which is calculated when Python is there
  await press(page, 'Close the panel');
  assert.equal(await page.locator('h1').textContent(), 'Cart and Pendulum');
  assert.equal(await page.locator('#undo').getAttribute('title'), 'Undo Edited revolute joint Pin');
  await step(page, 'done');
  await show(page, 'Report');
  await page.locator('#symbols-content').getByText(/\(0\) = 1, is the angle of the revolute joint Pin/).waitFor();
  // A spring without a name, and a speed, whose choices come from the engine
  await page.getByRole('button', { name: 'Open the list of models' }).click();
  await choose(page, /dRuBbLe/);
  await page.waitForFunction(() => document.getElementById('menu').getAttribute('aria-expanded') === 'false');
  await step(page, 'done');
  await press(page, 'Edit the model');
  await press(page, 'Loads');
  await edit(page, 'tKC_a->p');
  assert.equal(await page.getByLabel('Stiffness (k)').inputValue(), 'k_y');
  await page.getByLabel('Stiffness (k)').fill('900');
  await press(page, 'Done');
  await page.locator('.component').filter({ hasText: 'Stiffness (k) 900' }).waitFor();
  await press(page, 'Back');
  await press(page, 'Classic');
  await edit(page, 'ω');
  await page.waitForFunction(() => document.querySelector('datalist[id$=list]')?.options.length > 0, null, { timeout: 15000 });
  await press(page, 'Cancel');
  // What cannot be deleted stays, and the reason is said
  await remove(page, 'x'); // (the coordinate, which a speed is made of: there is a vector x too)
  await page.locator('#delete-yes').click();
  await page.locator('#notice-text').getByText(/^Could not delete the generalized coordinate/).waitFor();
  assert.equal(await page.locator('.component').filter({ hasText: 'Initial 1.5' }).count() > 0, true);
  // A parameter that others use can be deleted
  await remove(page, 'k_y');
  await page.locator('#delete-yes').click();
  await page.waitForFunction(() => document.getElementById('undo').title.startsWith('Undo Deleted'));
  await step(page, 'done');
  await page.locator('#undo').click();
  // A model with a mesh can be edited, and its shape is still drawn
  await page.locator('#file').setInputFiles(wedgeFile);
  await page.waitForFunction(() => document.getElementById('diagram').getAttribute('aria-label').includes('1 mesh body'));
  await press(page, 'Back');
  await press(page, 'Joints');
  await edit(page, 'A');
  await page.getByLabel('Initial position').fill('1.2');
  await press(page, 'Done');
  await step(page, 'done');
  assert.match(await page.locator('#diagram').getAttribute('aria-label'), /1 mesh body/);
  assert.equal(await page.locator('#notice').isVisible(), false);
  // Its form says what the file is
  await press(page, 'Back');
  await press(page, 'Bodies');
  await counted(page, 'Rigid Body Mesh', 1);
  assert.equal(await row(page, 'Part'), 'Part\nParent A\nAttach at Origin of the mesh\nDensity 1000'); // (and not its file or its measurements)
  await edit(page, 'Part');
  await page.locator('.mesh-shape').getByText('part.usdz').waitFor();
  if (shots) await page.screenshot({ path: join(shots, 'phone-mesh.png') });
  await press(page, 'Cancel');
  await remove(page, 'Part');
  await page.locator('#delete-yes').click();
  await counted(page, 'Rigid Body Mesh', 0);
  await press(page, 'Undo Deleted rigid body mesh Part');
  await counted(page, 'Rigid Body Mesh', 1);
  assert.deepEqual(problems, []);
  await context.close();
}

/** What is typed with "(t)" or a remainder is kept as it is, and moves the model as worked out by hand */
async function checkTyped() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  await context.addInitScript(() => {
    const Plain = window.Worker;
    window.Worker = class extends Plain {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', ({ data }) => { if (data?.result?.states) window.solved = data.result; });
      }
    };
  });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  // A mass that slides along x, and a box that turns about z, with a moment of inertia of 6 (1 + 1) / 12 = 1
  await page.locator('#file').setInputFiles(jsonFile('typed.json', { schema: 2, settings: { model_name: 'Typed', time_duration: 3 }, components: [
    { type: 'prismatic_joint', args: { name: 'S', axis: '+X', dof: [{ initial: 0.9, rate: 0 }] } },
    { type: 'particle', args: { name: 'P', mass: 1, parent: 'S' } },
    { type: 'revolute_joint', args: { name: 'A', axis: '+Z', dof: [{ initial: 0, rate: 0 }] } },
    { type: 'body_box', args: { name: 'B', parent: 'A', density: 6, length: 1, width: 1, height: 1 } },
  ] }));
  await page.waitForFunction(() => document.querySelector('h1').textContent === 'Typed');
  await step(page, 'done');
  await press(page, 'Edit the model');
  await press(page, 'Loads');
  const field = (key) => page.locator(`.form [data-key="${key}"]`);
  for (const [kind, values] of [['External Moment', { frame: 'A', moment: '5 + sin(t)', z: '1' }], ['External Force', { point: 's', force: '1 - 2*(t % 4)', x: '1' }]]) {
    await add(page, kind);
    for (const [key, value] of Object.entries(values)) {
      if (await field(key).evaluate((input) => input.tagName === 'SELECT')) await field(key).selectOption({ label: value });
      else await field(key).fill(value);
    }
    await press(page, 'Done');
    await page.locator('.component').last().waitFor();
    await page.locator('.kind', { hasText: kind }).locator('.component').click();
    for (const [key, value] of Object.entries(values)) if (key !== 'point') assert.equal(await field(key).inputValue(), value);
    await press(page, 'Cancel');
  }
  await step(page, 'done');
  // At the end: the angle is 5t²/2 + t − sin t, and the mass, for which the force is 1 − 2t while t is less than 4, is at 0.9 + t²/2 − t³/3 = −3.6
  await page.waitForFunction(() => window.solved?.names.length === 4 && Math.abs(window.solved.states.at(-4) + window.solved.states.at(-3)) > 1);
  const last = await page.evaluate(() => Object.fromEntries(window.solved.names.map((name, i) => [name, window.solved.states[window.solved.states.length - window.solved.names.length + i]])));
  for (const [name, value] of [['θ_A(t)', 22.5 + 3 - Math.sin(3)], ['h_S(t)', -3.6]]) assert.ok(Math.abs(last[name] - value) < 2e-3, `${name} is ${last[name]} and not ${value}`);
  assert.deepEqual(problems, []);
  await context.close();
}

/** A body with the shape of a 3D file: the file is chosen and measured, its unit and the mass are set, and it is saved with the model */
async function checkMesh() {
  const context = await browser.newContext({ ...phone, colorScheme: 'light', acceptDownloads: true });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  await press(page, 'Edit the model');
  await press(page, 'Bodies');
  const choose = async (name, buffer) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), name === null ? add(page, 'Rigid Body Mesh') : press(page, 'Replace file…')]);
    await chooser.setFiles({ name: name ?? 'other.obj', mimeType: '', buffer });
  };
  // What cannot be a body is refused with a reason
  await choose(null, Buffer.from('nothing'));
  await page.getByText(/Choose an STL, OBJ, or GLB file|could not be read|no surface/).first().waitFor();
  assert.equal(await page.locator('.form').count(), 0);
  const stl = async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), press(page, 'New Rigid Body Mesh')]);
    await chooser.setFiles({ name: 'my wedge.stl', mimeType: '', buffer: wedge() });
  };
  await stl();
  const field = (key) => page.locator(`.form [data-key="${key}"]`);
  const facts = page.locator('.mesh-shape dl');
  await page.locator('.mesh-shape').waitFor();
  assert.equal(await field('name').inputValue(), 'my_wedge');
  assert.equal(await field('density').inputValue(), '1000');
  assert.match(await facts.innerText(), /my wedge\.stl[\s\S]*20 × 10 × 6 mm/);
  await page.locator('.mesh-unit select').selectOption({ label: 'Centimeters' });
  assert.match(await facts.innerText(), /200 × 100 × 60 mm[\s\S]*0\.6 kg/);
  if (shots) await page.screenshot({ path: join(shots, 'phone-mesh-new.png') });
  // A typed mass starts with what was calculated
  await field('mass_source').selectOption('explicit');
  assert.equal(await field('mass').inputValue(), '0.6');
  assert.equal(await field('density').isVisible(), false);
  await page.locator('.mesh-unit select').selectOption({ label: 'Meters' }); // (and follows the file while it is what was calculated)
  assert.equal(await field('mass').inputValue(), '600000');
  await page.locator('.mesh-unit select').selectOption({ label: 'Centimeters' });
  await field('mass_source').selectOption('density');
  await field('parent').selectOption('Pin');
  await press(page, 'Done');
  await counted(page, 'Rigid Body Mesh', 1);
  await step(page, 'done');
  assert.match(await page.locator('#diagram').getAttribute('aria-label'), /1 mesh body/);
  assert.equal(await page.locator('#notice').isVisible(), false); // (its shape is drawn, not a box)
  // Another file for it
  await edit(page, 'my_wedge');
  await choose(undefined, Buffer.from('v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n'));
  await page.locator('.mesh-shape').getByText('other.obj').waitFor();
  await press(page, 'Cancel');
  // The downloaded model has the file in it, and opens with its shape
  await press(page, 'Back');
  await press(page, 'Export');
  const [download] = await Promise.all([page.waitForEvent('download'), press(page, 'Save File')]);
  const saved = readFileSync(await download.path());
  assert.ok(saved.includes(`assets/${sha256(wedge())}.stl`));
  await page.getByText('The file was downloaded.', { exact: true }).waitFor();
  await page.reload();
  await step(page, 'done');
  await page.locator('#file').setInputFiles({ name: 'back.mbdz', mimeType: '', buffer: saved });
  await page.waitForFunction(() => document.getElementById('diagram').getAttribute('aria-label').includes('1 mesh body'));
  await step(page, 'done');
  assert.equal(await page.locator('#notice').isVisible(), false);
  assert.deepEqual(problems, []);
  await context.close();
}

/** A tap on a part of the diagram says what it is, and leads to its form. Where the editor is beside, it opens. */
async function checkPick() {
  const context = await browser.newContext({ ...phone, colorScheme: 'light' });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  const highlighted = () => page.locator('#diagram').evaluate((canvas) => canvas.dataset.highlighted ?? '');
  // Where a part is drawn is read from its label
  const at = async (label) => page.locator('.labels > span').filter({ hasText: new RegExp(`^${label}$`) }).evaluate((span) => {
    const box = document.getElementById('diagram').getBoundingClientRect();
    const [x, y] = span.dataset.at.split(' ').map(Number); // (what the label is beside)
    return [box.left + x, box.top + y];
  });
  await press(page, 'View options');
  await page.getByRole('menuitemcheckbox', { name: 'Names', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const card = page.locator('#picked');
  await page.touchscreen.tap(...await at('wall'));
  await card.waitFor();
  assert.equal(await page.locator('#picked-name').textContent(), 'Wall'); // (the component that made the point wall)
  assert.ok((await page.locator('#picked-summary').textContent()).length > 0);
  assert.match(await highlighted(), /wall/);
  await press(page, 'Close');
  assert.equal(await card.isVisible(), false);
  assert.equal(await highlighted(), '');
  // A body, whose card leads to its form
  const [x, y] = await at('tip');
  await page.touchscreen.tap(x, y);
  await card.waitFor();
  if (shots) await page.screenshot({ path: join(shots, 'phone-picked.png') });
  assert.equal(await page.locator('#picked-name').textContent(), 'Bob');
  assert.equal(await page.locator('#picked-kind').textContent(), 'Particle');
  await page.locator('#picked-edit').tap();
  await page.locator('#editor .form').waitFor();
  assert.equal(await page.locator('#editor-title').textContent(), 'Particle');
  assert.equal(await page.locator('.form [data-key="name"]').inputValue(), 'Bob');
  assert.equal(await card.isVisible(), false);
  await press(page, 'Cancel');
  await press(page, 'Close the panel');
  // A tap beside everything says nothing, and a drag turns the view and picks nothing
  await page.touchscreen.tap(x, y);
  await card.waitFor();
  await page.touchscreen.tap(30, 150);
  await card.waitFor({ state: 'hidden' });
  // On a wide window the form opens at once
  await page.setViewportSize({ width: 1400, height: 900 });
  await press(page, 'View options');
  await page.getByRole('menuitem', { name: 'Show everything' }).click();
  await page.waitForTimeout(500);
  await page.mouse.click(...await at('tip'));
  await page.locator('#editor .form').waitFor();
  assert.equal(await page.locator('.form [data-key="name"]').inputValue(), 'Bob');
  assert.equal(await card.isVisible(), false);
  assert.deepEqual(problems, []);
  await context.close();
}

/** A GLB file is drawn with its own materials, also after it is saved and opened; and the diagram can be a drawing, with lines on paper */
async function checkStyles() {
  const context = await browser.newContext({ ...phone, colorScheme: 'dark', acceptDownloads: true });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  const dressed = (count) => page.waitForFunction((n) => document.getElementById('diagram').dataset.dressed === n, String(count));
  // The middle of the picture, to tell one look from another
  const picture = () => page.locator('#diagram').screenshot();
  await press(page, 'Edit the model');
  await press(page, 'Bodies');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), add(page, 'Rigid Body Mesh')]);
  await chooser.setFiles({ name: 'ring.glb', mimeType: '', buffer: ring() });
  await page.locator('.mesh-shape').waitFor();
  await page.locator('.mesh-unit select').selectOption({ label: 'Feet' }); // (large, so that it is not inside the cart)
  await page.locator('.form [data-key="parent"]').selectOption('Pin');
  await press(page, 'Done');
  await step(page, 'done');
  await dressed(1);
  await press(page, 'Back');
  await press(page, 'Export');
  const [download] = await Promise.all([page.waitForEvent('download'), press(page, 'Save File')]);
  const saved = readFileSync(await download.path());
  await press(page, 'Close the panel');
  await page.waitForTimeout(500);
  if (shots) await page.screenshot({ path: join(shots, 'phone-metal.png') });
  const solid = await picture();
  const choose = async (name) => {
    await press(page, 'View options');
    await page.getByRole('menuitemcheckbox', { name, exact: true }).click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  };
  await choose('Drawing');
  if (shots) await page.screenshot({ path: join(shots, 'phone-drawing.png') });
  assert.ok(!(await picture()).equals(solid));
  // A part can still be tapped, and the style is kept, with the model that is opened again
  await page.reload();
  await step(page, 'done');
  await page.locator('#file').setInputFiles({ name: 'ring.mbdz', mimeType: '', buffer: saved });
  await page.waitForFunction(() => document.getElementById('diagram').getAttribute('aria-label').includes('1 mesh body'));
  await step(page, 'done');
  await dressed(1);
  assert.equal(await page.locator('#diagram').getAttribute('data-fov'), '6'); // (and the model is not seen small, from far)
  await press(page, 'View options');
  assert.equal(await page.getByRole('menuitemcheckbox', { name: 'Drawing', exact: true }).evaluate((item) => item.checked), true);
  await page.keyboard.press('Escape');
  await choose('Solid');
  assert.equal(await page.locator('#notice').isVisible(), false);
  // A file with materials starts with no color of the model's. One that is chosen takes their place, and None gives them back.
  await press(page, 'Edit the model');
  await press(page, 'Bodies');
  await edit(page, 'ring');
  const color = page.locator('.form [data-key="color"]');
  assert.equal(await color.inputValue(), 'None');
  const recolor = async (name) => {
    await color.selectOption(name);
    await press(page, 'Done');
    await page.locator('.form').waitFor({ state: 'detached' });
    await step(page, 'done');
    await press(page, 'Close the panel');
    await dressed(1);
    await page.waitForTimeout(600);
    const taken = await picture();
    await press(page, 'Edit the model');
    await press(page, 'Bodies');
    await edit(page, 'ring');
    assert.equal(await color.inputValue(), name);
    return taken;
  };
  const red = await recolor('Red');
  const none = await recolor('None');
  assert.ok(!red.equals(none));
  // A body without a file of that kind is not offered it
  await press(page, 'Cancel');
  await edit(page, 'Car').catch(async () => { await press(page, 'Back'); await press(page, 'Bodies'); await edit(page, 'Car'); });
  assert.equal(await page.locator('.form [data-key="color"] option', { hasText: 'None' }).count(), 0);
  await press(page, 'Cancel');
  await press(page, 'Close the panel');
  // A GLB body without a plain copy is drawn from its file, with its materials or in the color of the body, and is not said to be a box.
  // One whose file cannot be read is a box, and is named.
  const open_ = async (name, bytes) => {
    const model = wedgeModel();
    const { mesh } = model.components[1].args;
    mesh.asset = `${sha256(bytes)}.glb`;
    delete mesh.plain_asset;
    await page.locator('#file').setInputFiles({ name: `${name}.mbdz`, mimeType: '', buffer: mbdz(model, { [`assets/${mesh.asset}`]: bytes }) });
    await page.waitForFunction(() => document.getElementById('diagram').getAttribute('aria-label').includes('1 mesh body'));
    await step(page, 'done');
    await page.waitForTimeout(800);
    if (shots) await page.screenshot({ path: join(shots, `phone-${name}.png`) });
    return picture();
  };
  const boxed = await open_('broken', Buffer.from('not a model'));
  assert.ok((await page.locator('#notice-text').textContent()).includes('for Part.'));
  await press(page, 'Dismiss').catch(() => page.locator('#notice-close').click());
  const gold = await open_('gold', ring());
  await dressed(1);
  assert.equal(await page.locator('#notice').isVisible(), false);
  const bare = await open_('bare', ring({ plain: true }));
  await dressed(0);
  assert.equal(await page.locator('#notice').isVisible(), false);
  assert.ok(!bare.equals(gold) && !bare.equals(boxed));
  assert.deepEqual(problems.filter((problem) => !String(problem).includes('not a model') && !/JSON|GLB|could not/i.test(String(problem))), []);
  await context.close();
}

/** A spring can have a load of one's own in place of the spring: added, changed, emptied, and taken back */
async function checkCustomLoad() {
  const context = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 }, colorScheme: 'dark', acceptDownloads: true });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  await press(page, 'Edit the model');
  await press(page, 'Loads');
  const field = page.locator('.form [data-key="custom_load"]');
  // What the field holds is read back from the form, and the motion is that of the load: the last position of the cart
  const held = async () => {
    await edit(page, 'Spring');
    const value = await page.getByLabel('Custom load').inputValue();
    await press(page, 'Cancel');
    return value;
  };
  const motion = async () => {
    await step(page, 'done');
    await press(page, 'Export');
    const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Simulation Data (CSV)')]);
    const last = readFileSync(await file.path()).toString().trim().split('\n').at(-1).split(',').map(Number)[1];
    await press(page, 'Back');
    await press(page, 'Loads');
    return last;
  };
  await press(page, 'Back');
  const free = await motion();
  await edit(page, 'Spring');
  assert.equal(await page.getByLabel('Custom load').inputValue(), '');
  // Wide enough to read an expression, and the reason for a refusal is in the form, beside it
  assert.ok((await field.boundingBox()).width > 200);
  await field.fill('10*sin(t)');
  await press(page, 'Done');
  await page.locator('.refusal').filter({ hasText: /./ }).waitFor();
  assert.equal(await page.locator('.form').count(), 1);
  // (and the field stays in view above it)
  const [box, foot] = await Promise.all([field.boundingBox(), page.locator('.form-foot').boundingBox()]);
  assert.ok(box.y + box.height <= foot.y, `${box.y + box.height} is under ${foot.y}`);
  if (shots) await page.screenshot({ path: join(shots, 'phone-custom-refused.png') });
  await field.fill('10*sin(t)*R.x');
  if (shots) await page.screenshot({ path: join(shots, 'phone-custom-load.png') });
  await press(page, 'Done');
  await page.locator('.form').waitFor({ state: 'detached' });
  assert.equal(await held(), '10*sin(t)*R.x');
  await press(page, 'Back');
  const pushed = await motion();
  assert.ok(Math.abs(pushed - free) > 0.01, `${pushed} is as ${free}`);
  await edit(page, 'Spring');
  await field.fill('5*R.x');
  await press(page, 'Done');
  await page.locator('.form').waitFor({ state: 'detached' });
  assert.equal(await held(), '5*R.x');
  await edit(page, 'Spring');
  await field.fill('');
  await press(page, 'Done');
  await page.locator('.form').waitFor({ state: 'detached' });
  assert.equal(await held(), '');
  await press(page, 'Back');
  assert.ok(Math.abs(await motion() - free) < 1e-6);
  await page.locator('#editor #undo').click();
  assert.equal(await held(), '5*R.x');
  // Its help says what the field is
  await press(page, 'Help on Translational Spring');
  await page.locator('#help-content').getByText('custom_load', { exact: true }).waitFor();
  await step(page, 'done');
  assert.deepEqual(problems, []);
  await context.close();
}

/** The results of a simulation are downloaded: the numbers, and the plots as pictures */
async function checkResults() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light', acceptDownloads: true });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  await press(page, 'Edit the model');
  await press(page, 'Export');
  const save = async (name) => {
    const [file] = await Promise.all([page.waitForEvent('download'), press(page, name)]);
    return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
  };
  const data = await save('Simulation Data (CSV)');
  assert.equal(data.name, 'Cart and Pendulum simulation.csv');
  const lines = data.bytes.toString().trim().split('\n');
  assert.equal(lines[0], 'Time [sec],h_{Cart}(t),θ_{Pin}(t),v_{Cart}(t),ω_{Pin}(t)');
  assert.deepEqual(lines[1].split(',').map(Number), [0, 0.4, 0.2, 0, 0]);
  assert.ok(lines.length > 100 && lines.every((line) => line.split(',').length === 5));
  assert.equal(Number(lines.at(-1).split(',')[0]), 10);
  const plots = await save('Plot Images');
  assert.equal(plots.name, 'Cart and Pendulum plots.zip');
  for (const name of ['Generalized Coordinates.png', 'Generalized Speeds.png']) assert.ok(plots.bytes.includes(name), name);
  assert.ok(plots.bytes.includes(Buffer.from([0x89, 0x50, 0x4e, 0x47])));
  if (shots) execFileSync('python3', ['-I', '-c', 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', (writeFileSync(join(shots, 'plots.zip'), plots.bytes), join(shots, 'plots.zip')), shots]);
  assert.deepEqual(problems, []);
  await context.close();
}

/** What the diagram shows and names is chosen in its menu, and kept */
async function checkView() {
  const context = await browser.newContext({ ...phone, colorScheme: 'light' });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  const labels = () => page.locator('.labels > span:not([hidden])').allTextContents().then((all) => all.sort());
  const shown = () => page.locator('#diagram').evaluate((canvas) => [Number(canvas.dataset.shown), Number(canvas.dataset.objects)]);
  const choose = async (name) => {
    await page.getByRole('menuitemcheckbox', { name, exact: true }).click();
    await page.waitForTimeout(100);
  };
  // As the apps start: everything drawn, and the coordinates named
  assert.deepEqual(await labels(), ['hCart', 'θPin']);
  const [all, objects] = await shown();
  assert.equal(all, objects);
  await press(page, 'View options');
  assert.deepEqual(await page.locator('#view wa-dropdown-item[type=checkbox]').evaluateAll((items) => items.map((item) => `${item.textContent}${item.checked ? '+' : ''}`)),
    ['Solid+', 'Drawing', 'Points+', 'Vectors+', 'Frames+', 'Coordinates+', 'Names', 'Masses', 'Springs and dampers']);
  await choose('Masses');
  await choose('Springs and dampers'); // (the menu stays for the next one)
  assert.deepEqual(await labels(), ['hCart', 'mBob', 'mCar', 'mRod', 'ks.Spring', 'θPin'].sort());
  await choose('Points');
  await choose('Frames');
  await choose('Coordinates');
  assert.ok((await shown())[0] < objects);
  await choose('Names');
  assert.ok((await labels()).some((label) => label.startsWith('r')), `${await labels()}`);
  // What is not shown is not named: the points and frames are off, and the vectors are not
  assert.deepEqual((await labels()).filter((label) => ['tip', 'wall', 'cart', 'origin', 'inertial', 'Pin'].includes(label)), []);
  await choose('Vectors');
  assert.deepEqual((await labels()).filter((label) => label.startsWith('r') || label.startsWith('ρ')), []);
  await choose('Vectors');
  if (shots) await page.screenshot({ path: join(shots, 'phone-view.png') });
  const chosen = [await labels(), (await shown())[0]];
  await page.reload();
  await step(page, 'done');
  assert.deepEqual([await labels(), (await shown())[0]], chosen);
  assert.deepEqual(problems, []);
  await context.close();
}

/** The help, from the end of the bar: links to the website, and the documentation of every kind of component, a page further in at a time */
async function checkHelp() {
  const context = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 }, colorScheme: 'light' });
  const { page, problems } = await open(context, await serve());
  // The panel's button is at the right end of the bar, with help just before it, and the bar still fits
  const [panel, button, width] = await Promise.all([page.locator('#editor-toggle').boundingBox(), page.locator('#guide-open').boundingBox(), page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])]);
  assert.ok(width[0] === width[1] && panel.x + panel.width > width[0] - 20 && button.x + button.width <= panel.x + 1, `${[button.x, panel.x, ...width]}`);
  // The name of the model has room to be read: what there is nothing of to undo takes none
  assert.ok((await page.locator('h1').boundingBox()).width > 140);
  assert.equal(await page.locator('header #undo').isVisible(), false);
  await press(page, 'Open help');
  const sheet = page.locator('#guide');
  const title = () => page.locator('#guide-title').textContent();
  const rows = () => sheet.locator('.row').allInnerTexts();
  await sheet.getByText('Getting started using MOMDYN').waitFor();
  assert.deepEqual(await rows(), ['Documentation Site', 'Pendulum Tutorial', 'Oscillator Tutorial', 'Classic', 'Joints', 'Bodies', 'Loads', 'Sensors']);
  // The links open beside the app, to pages that the website has
  const links = await sheet.locator('a.row').evaluateAll((all) => all.map((link) => [link.getAttribute('href'), link.target, link.rel]));
  assert.deepEqual(links, ['../docs/', '../docs/tutorials/pendulum/', '../docs/tutorials/oscillator/'].map((href) => [href, '_blank', 'noopener']));
  for (const [href] of links) assert.ok(existsSync(new URL(`${href.slice(3)}index.html`, new URL('../../', import.meta.url))), href);
  if (shots) await page.screenshot({ path: join(shots, 'phone-help.png') });
  await press(page, 'Joints');
  assert.equal(await title(), 'Joints');
  assert.equal((await rows())[1], 'Revolute');
  await press(page, 'Revolute');
  await sheet.locator('.guide-text').getByText('parent', { exact: true }).waitFor();
  assert.equal(await title(), 'Revolute');
  assert.ok((await sheet.locator('.guide-text p').count()) > 5);
  if (shots) await page.screenshot({ path: join(shots, 'phone-help-revolute.png') });
  await press(page, 'Back');
  assert.equal(await title(), 'Joints');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.to), 'Revolute');
  await press(page, 'Back');
  assert.equal(await title(), 'Help');
  // Every component of the groups has its help
  const without = [];
  for (const group of ['Classic', 'Joints', 'Bodies', 'Loads', 'Sensors']) {
    await press(page, group);
    for (const kind of await rows()) {
      await press(page, kind);
      await page.waitForFunction(() => document.querySelector('.guide-text').textContent !== 'Loading…');
      if ((await sheet.locator('.guide-text').textContent()).includes('There is no help')) without.push(kind);
      await press(page, 'Back');
    }
    await press(page, 'Back');
  }
  assert.deepEqual(without, []);
  // Closing, and opening again from the first page
  await press(page, 'Loads');
  await page.keyboard.press('Escape');
  await sheet.getByText('External Force').waitFor({ state: 'hidden' });
  await press(page, 'Open help');
  assert.equal(await title(), 'Help');
  await press(page, 'Close help');
  await sheet.getByText('Getting started using MOMDYN').waitFor({ state: 'hidden' });
  assert.deepEqual(problems, []);
  await context.close();
}

/** A new model: its settings are asked for, it is listed and opened, and can be built up to move */
async function checkCreate() {
  const context = await browser.newContext({ ...phone, colorScheme: 'light' });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  const create = async () => {
    await page.getByRole('button', { name: 'Open the list of models' }).click();
    await press(page, 'Create a New Model');
    await page.getByText('Specify settings for a new model').waitFor();
  };
  const sheet = page.locator('#create');
  const name = sheet.locator('[data-key="model_name"]');
  const gone = () => sheet.locator('.form').waitFor({ state: 'hidden' });
  // Cancel makes nothing
  await create();
  assert.equal(await name.inputValue(), 'New Model');
  if (shots) await page.screenshot({ path: join(shots, 'phone-create.png') });
  await sheet.getByRole('button', { name: 'Cancel', exact: true }).click();
  await gone();
  assert.equal(await page.locator('h1').textContent(), 'Cart and Pendulum');
  assert.equal(await page.locator('#opened button.row').count(), 0);
  // A setting that means nothing keeps the sheet open
  await create();
  await sheet.locator('[data-key="time_duration"]').fill('0');
  await sheet.getByRole('button', { name: 'Create', exact: true }).click();
  await sheet.getByText('Duration must be greater than zero.').waitFor();
  // A number that cannot be used is refused with a reason, in the words of the form, and the sheet stays
  for (const [key, title, typed] of [['time_duration', 'Duration', ['1e999', 'NaN', 'Infinity']], ['gravity_constant', 'Gravitational acceleration', ['1e999']]]) {
    for (const value of typed) {
      await sheet.locator(`[data-key="${key}"]`).fill(value);
      if (key !== 'time_duration') await sheet.locator('[data-key="time_duration"]').fill('2');
      await sheet.getByRole('button', { name: 'Create', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('#create .refusal').textContent !== '');
      assert.equal(await sheet.locator('.refusal').textContent(), `${title} must be a number that can be used, not "${value}"`);
      assert.equal(await sheet.locator('.form').isVisible(), true);
    }
  }
  await sheet.locator('[data-key="gravity_constant"]').fill('0');
  await sheet.locator('[data-key="time_duration"]').fill('2');
  await sheet.getByRole('button', { name: 'Create', exact: true }).click();
  await gone();
  assert.equal(await page.locator('h1').textContent(), 'New Model');
  // The next one has another name, and the one that is chosen
  await create();
  await sheet.getByRole('button', { name: 'Create', exact: true }).click();
  await gone();
  assert.equal(await page.locator('h1').textContent(), 'New Model 2');
  await create();
  await name.fill('Swing');
  await sheet.getByRole('button', { name: 'Create', exact: true }).click();
  await gone();
  assert.equal(await page.locator('h1').textContent(), 'Swing');
  // So are those of the settings of a model
  await press(page, 'Edit the model');
  await press(page, 'Settings');
  for (const [key, title, good] of [['time_duration', 'Duration', '1'], ['gravity_constant', 'Gravitational acceleration', '0']]) {
    await page.locator(`#editor [data-key="${key}"]`).fill('1e999');
    await press(page, 'Done');
    await page.getByText(`Could not change the settings. ${title} must be a number that can be used, not "1e999"`).waitFor();
    await page.locator(`#editor [data-key="${key}"]`).fill(good);
  }
  await press(page, 'Cancel');
  await press(page, 'Close the panel');
  assert.deepEqual(await page.locator('#opened button.row').allInnerTexts(), ['New Model', 'New Model 2', 'Swing']);
  // Empty, it says what to do first, as news and not as a fault. With a joint and a body it moves.
  await step(page, 'empty');
  assert.equal(await page.locator('#time').textContent(), 'Add a joint and a body to start');
  assert.equal(await page.locator('#engine-text').textContent(), 'Add a joint and a body to start');
  assert.equal(await page.locator('#engine .icon').evaluate((icon) => getComputedStyle(icon).color === getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-error')), false);
  await show(page, 'Report');
  await page.waitForFunction(() => document.getElementById('points-content').children.length > 0);
  assert.match(await page.locator('#report').textContent(), /There are no equations yet\. Add a joint and a body to start\./);
  assert.doesNotMatch(await page.locator('#report').textContent(), /generalized coordinates, so|could not be/);
  await show(page, 'Diagram');
  await press(page, 'Edit the model');
  await press(page, 'Joints');
  await add(page, 'Revolute');
  await page.locator('.form [data-key="name"]').fill('A');
  await press(page, 'Done');
  await press(page, 'Back');
  await press(page, 'Bodies');
  await add(page, 'Rigid Body Box');
  await page.locator('.form [data-key="parent"]').selectOption('A');
  for (const [key, value] of [['density', '100'], ['length', '1'], ['width', '0.2'], ['height', '0.2']]) await page.locator(`.form [data-key="${key}"]`).fill(value);
  await press(page, 'Done');
  await step(page, 'done');
  assert.deepEqual(problems, []);
  await context.close();
}

/** The list of models of a wide window slides out and in, and its button has the icon of what it does */
async function checkSidebar() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  const { page, problems } = await open(context, await serve());
  const menu = page.locator('header #menu');
  const left = () => page.locator('#sidebar').evaluate((sidebar) => sidebar.getBoundingClientRect().left);
  const settled = () => page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));
  const icon = () => menu.locator('path').getAttribute('d');
  assert.equal(await page.locator('#sidebar').evaluate((sidebar) => sidebar.getAnimations().length), 0); // (not as the page loads)
  const shownIcon = await icon();
  for (const isShown of [false, true]) {
    // (looked at in the task of the click, as the moment that it takes is soon over)
    const moving = await menu.evaluate((button) => { button.click(); return document.getElementById('sidebar').getAnimations().map((animation) => animation.transitionProperty); });
    assert.ok(moving.includes('margin-left'), `${moving}`);
    await settled();
    assert.equal(await page.locator('#sidebar').isVisible(), isShown);
    assert.equal(await icon() === shownIcon, isShown);
    assert.equal(await menu.getAttribute('aria-expanded'), String(isShown));
  }
  assert.equal(await left(), 0);
  // The sheet for a new model is in the middle of a wide window, and as narrow as its form
  await page.setViewportSize({ width: 1400, height: 900 });
  await press(page, 'Create a New Model');
  await page.locator('#create .form').waitFor();
  await settled();
  const box = await page.locator('#create').evaluate((sheet) => { const { left, width } = sheet.shadowRoot.querySelector('[part~=dialog]').getBoundingClientRect(); return [Math.round(left), Math.round(width)]; });
  assert.deepEqual(box, [380, 640]);
  assert.deepEqual(problems, []);
  await context.close();
}

/** The lists of components on a phone: they open and close, and a component is edited by a tap, and has its actions behind a swipe or a long press */
async function checkRows() {
  const context = await browser.newContext({ ...phone, colorScheme: 'dark' });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  await press(page, 'Edit the model');
  await press(page, 'Bodies');
  await page.waitForTimeout(400);
  // A list that closes does so over a moment, and then nothing of it can be reached
  const height = () => page.locator('.fold').first().evaluate((fold) => fold.getBoundingClientRect().height);
  const title = page.locator('.card-title').first();
  const opened = await height();
  // (looked at in the task of the press, as the moment that it takes is soon over)
  const moving = await title.evaluate((button) => { button.click(); return button.closest('.kind').querySelector('.fold').getAnimations().map((animation) => animation.transitionProperty); });
  assert.ok(opened > 0 && moving.includes('grid-template-rows'), `${moving}`);
  await page.waitForTimeout(400);
  assert.equal(await height(), 0);
  assert.equal(await page.getByRole('button', { name: 'New Particle' }).isVisible(), false);
  await title.tap();
  await page.getByRole('button', { name: 'New Particle' }).waitFor();
  await page.waitForTimeout(400);
  // The chevron is at the far end of its row, and help just before it
  const [head, chevron, help] = await Promise.all(['.card-head', '.card-head .chevron', '.card-head .help'].map((of) => page.locator(of).first().boundingBox()));
  assert.ok(head.x + head.width - chevron.x - chevron.width <= 20 && help.x + help.width <= chevron.x + 1);

  const client = await context.newCDPSession(page);
  const touch = (type, ...points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) });
  const shown = (name) => page.getByRole('button', { name: `Delete ${name}`, exact: true }).isVisible();
  const at = async (name) => { const box = await component(page, name).boundingBox(); return [box.x + box.width * 0.7, box.y + box.height / 2]; };
  const swipe = async (name, by) => {
    const [x, y] = await at(name);
    await touch('touchStart', [x, y]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [x + (by * i) / 6, y]);
    await touch('touchEnd');
    await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));
  };
  // A swipe shows edit and delete, one row at a time, and the other way or a tap puts them away without opening the form
  assert.equal(await shown('Bob'), false);
  await swipe('Bob', -150);
  assert.equal(await shown('Bob'), true);
  assert.equal(await page.getByRole('button', { name: 'Edit Bob', exact: true }).isVisible(), true);
  assert.deepEqual(await page.locator('.open .actions button').allInnerTexts(), ['Edit', 'Delete']);
  // A kind that there is none of has no badge
  assert.equal(await page.locator('.kind-name', { hasText: 'General Rigid Body' }).locator('.count').count(), 0);
  await swipe('Car', -150);
  assert.deepEqual([await shown('Bob'), await shown('Car')], [false, true]);
  await swipe('Car', 150);
  assert.equal(await shown('Car'), false);
  await swipe('Car', -150);
  await component(page, 'Car').tap({ position: { x: 160, y: 20 } });
  await page.waitForTimeout(300);
  assert.equal(await shown('Car'), false);
  assert.equal(await page.locator('.form').count(), 0);
  // So does a long press
  await touch('touchStart', await at('Bob'));
  await page.waitForTimeout(700);
  await touch('touchEnd');
  await page.waitForTimeout(300);
  assert.equal(await shown('Bob'), true);
  assert.equal(await page.locator('.form').count(), 0);
  await press(page, 'Edit Bob');
  await page.locator('.form').waitFor();
  await press(page, 'Cancel');
  // The menu key on a row takes the focus to its actions, one after the other, and Escape brings it back
  const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.querySelector('strong')?.textContent);
  for (const key of ['ContextMenu', 'Shift+F10']) {
    await component(page, 'Car').focus();
    await page.keyboard.press(key);
    await page.waitForTimeout(50);
    assert.equal(await focused(), 'Edit Car', key);
    await page.keyboard.press('Tab');
    assert.equal(await focused(), 'Delete Car', key);
    await page.keyboard.press('Escape');
    assert.equal(await focused(), 'Car', key);
  }
  await edit(page, 'Bob');
  // The form deletes too, once that is confirmed, and what was typed goes with it
  await page.locator('.form input').first().fill('Robert');
  await press(page, 'Delete');
  await page.getByRole('dialog', { name: 'Delete Bob?' }).waitFor();
  await page.locator('#delete-no').click();
  await page.locator('#delete').getByRole('button').first().waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.form input').first().inputValue(), 'Robert');
  await press(page, 'Delete');
  await page.locator('#delete-yes').click();
  await counted(page, 'Particle', 0);
  assert.equal(await component(page, 'Robert').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'New Particle' }).isVisible(), true); // (the list stays open)
  await press(page, 'Undo Deleted particle Bob');
  await counted(page, 'Particle', 1);
  // A new one has nothing to delete
  await add(page, 'Particle');
  assert.equal(await page.getByRole('button', { name: 'Delete', exact: true }).count(), 0);
  assert.deepEqual(problems, []);
  await context.close();
}

/** The message at the top is there while something happens. The button left of the slider says how far the model is, and tries again. */
async function checkStatus() {
  const server = await serve({ speed: 4e6, stuck: true });
  const context = await browser.newContext({ ...phone, colorScheme: 'light' });
  const { page, problems } = await open(context, server);
  const button = () => page.evaluate(() => { const play = document.getElementById('play'); return [play.dataset.icon, play.disabled, play.getAttribute('aria-label')]; });
  const message = page.locator('#engine');
  // A recording plays while Python is on its way, which the message says
  assert.deepEqual(await button(), ['play_arrow', false, 'Play the animation']);
  assert.equal(await message.isVisible(), true);
  // The buttons are in the middle of the row of the slider, and have a fill
  const middles = await page.evaluate(() => [document.getElementById('play'), document.querySelector('#view button'), document.getElementById('seek').shadowRoot.querySelector('[part~=track]')]
    .map((part) => { const box = part.getBoundingClientRect(); return box.top + box.height / 2; }));
  assert.ok(middles.every((middle) => Math.abs(middle - middles[0]) <= 1), `not in one line: ${middles}`);
  assert.notEqual(await page.locator('#view button').evaluate((b) => getComputedStyle(b).backgroundColor), 'rgba(0, 0, 0, 0)');
  // And it goes away when all is well
  await step(page, 'done');
  assert.equal(await message.isVisible(), true);
  await message.waitFor({ state: 'hidden', timeout: 4000 });
  // Without a recording: the hourglass, then play
  await page.getByRole('button', { name: 'Open the list of models' }).click();
  await choose(page, /Spinning Box/);
  await page.waitForFunction(() => document.getElementById('play').dataset.icon === 'play_arrow');
  // A calculation that is stopped: the button tries again, and no other one does
  await page.getByRole('button', { name: 'Open the list of models' }).click();
  await choose(page, /Double Pendulum/);
  await page.waitForFunction(() => document.getElementById('play').dataset.icon === 'hourglass_top');
  assert.deepEqual((await button()).slice(0, 2), ['hourglass_top', true]);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await step(page, 'halted');
  assert.deepEqual(await button(), ['refresh', false, 'Calculate again']);
  assert.equal(await page.locator('#retry').isVisible(), false);
  await message.waitFor({ state: 'hidden', timeout: 6000 });
  // Why a model cannot be animated stays in the place of the time
  const loose = wedgeModel();
  loose.components[1].args.parent = 'Nobody';
  await page.locator('#file').setInputFiles(jsonFile('loose.json', loose));
  await step(page, 'refused');
  await message.waitFor({ state: 'hidden', timeout: 6000 });
  assert.match(await page.locator('#time').textContent(), /Nobody/);
  assert.deepEqual((await button()).slice(0, 2), ['play_disabled', true]);
  assert.deepEqual(problems, []);
  await context.close();
}

/** The settings, downloads that can be opened again, help, warnings, and the question before the page is left */
async function checkDownloads() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light', acceptDownloads: true });
  // Storage that is forbidden: the question is then asked as before anything was kept
  await context.addInitScript(() => { indexedDB.open = () => { throw new DOMException('not allowed', 'SecurityError'); }; });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  const asks = () => page.evaluate(() => { const leaving = new Event('beforeunload', { cancelable: true }); dispatchEvent(leaving); return leaving.defaultPrevented; });
  const save = async (name) => {
    const [file] = await Promise.all([page.waitForEvent('download'), press(page, name)]);
    const chunks = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    return { name: file.suggestedFilename(), buffer: Buffer.concat(chunks), mimeType: '' };
  };
  await press(page, 'Edit the model');
  await press(page, 'Settings');
  assert.equal(await page.getByLabel('Duration (s)').inputValue(), '10');
  // What is wrong is refused, and nothing is changed by a cancel
  await page.getByLabel('Duration (s)').fill('long');
  await press(page, 'Done');
  await page.locator('.refusal').getByText('Could not change the settings. Duration must be a number, not "long"').waitFor();
  await page.getByLabel('Duration (s)').fill('0');
  await press(page, 'Done');
  await page.locator('.refusal').getByText('Duration must be greater than zero.').waitFor();
  await press(page, 'Cancel');
  assert.equal(await asks(), false);
  // A name and the speed of playing need no calculation
  const before = await simulations(page);
  await press(page, 'Settings');
  await page.getByLabel('Name', { exact: true }).fill('My <i>cart</i>');
  await page.getByLabel('Playback speed').fill('0.5');
  await press(page, 'Done');
  assert.equal(await page.locator('h1').textContent(), 'My <i>cart</i>');
  assert.equal(await page.locator('#current-model').textContent(), 'My <i>cart</i>');
  assert.equal(await page.locator('#engine').getAttribute('data-step'), 'done');
  assert.match(await page.locator('#time').textContent(), /at 0\.5× speed$/);
  assert.equal(await page.locator('#play').isEnabled(), true);
  assert.equal(await simulations(page), before);
  assert.equal(await asks(), true);
  await press(page, 'Undo Changed settings');
  assert.equal(await asks(), false);
  await press(page, 'Redo Changed settings');
  // The duration does
  await press(page, 'Settings');
  await page.getByLabel('Duration (s)').fill('4');
  await page.getByLabel('Simplify the equations').uncheck();
  await page.evaluate(() => {
    window.said = [];
    const text = document.getElementById('engine-text');
    new MutationObserver(() => window.said.push(text.textContent)).observe(text, { childList: true, characterData: true, subtree: true });
  });
  await press(page, 'Done');
  await page.waitForFunction((n) => performance.getEntriesByName('simulated').length > n, before);
  assert.match(await page.locator('#time').textContent(), /^0\.00 \/ 4\.00/);
  // (another duration needs no new equations, and they are not said to be made)
  assert.deepEqual(await page.evaluate(() => window.said.filter((text) => text.startsWith('Generating'))), []);

  // One that ends before its time says so, and an empty field is the default
  await press(page, 'Settings');
  await page.getByLabel('Duration (s)').fill('1e9');
  await press(page, 'Done');
  await page.getByText(/^The simulation stopped at \d\.\d+ s of 1000000000 s\.$/).waitFor({ timeout: 25000 });
  await press(page, 'Settings');
  await page.getByLabel('Duration (s)').fill('');
  await press(page, 'Done');
  await page.waitForFunction(() => /\/ 1\.00/.test(document.getElementById('time').textContent), null, { timeout: 25000 });
  assert.equal(await page.locator('#notice').isVisible(), false);
  await press(page, 'Undo Changed settings');
  await page.waitForFunction(() => !document.getElementById('undo').disabled);
  await press(page, 'Undo Changed settings');
  await page.waitForFunction(() => /\/ 4\.00/.test(document.getElementById('time').textContent), null, { timeout: 25000 });

  // The downloads
  await press(page, 'Export');
  const file = await save('Save File');
  assert.equal(file.name, 'My i cart i .mbdz'.replace(' .', '.'));
  assert.equal(await asks(), false);
  const script = await save('Python File');
  assert.equal(script.name, 'My i cart i.py');
  assert.match(script.buffer.toString(), /duration = 4\.0/);
  execFileSync('python3', ['-I', '-c', 'import sys, ast; ast.parse(sys.stdin.read())'], { input: script.buffer });
  await page.locator('#file').setInputFiles(file);
  await page.waitForFunction(() => document.querySelectorAll('#opened button.row').length === 2);
  await step(page, 'done');
  assert.equal(await page.locator('h1').textContent(), 'My <i>cart</i>');
  assert.match(await page.locator('#time').textContent(), /^0\.00 \/ 4\.00 at 0\.5/);
  assert.equal(await page.locator('#notice').isVisible(), false);

  // A model with a mesh, after an edit: the file has its shape again
  await page.locator('#file').setInputFiles(wedgeFile);
  await page.waitForFunction(() => document.querySelector('h1').textContent === 'Wedge');
  await page.locator('#editor-back').click();
  await press(page, 'Joints');
  await edit(page, 'A');
  await page.getByLabel('Initial position').fill('1');
  await press(page, 'Done');
  await page.locator('.form').waitFor({ state: 'detached' });
  await page.locator('#editor-back').click();
  await press(page, 'Export');
  const wedgeAgain = await save('Save File');
  await page.locator('#editor-page').getByText('It is without part.usdz').waitFor(); // (the test file has only the plain copy)
  assert.ok(wedgeAgain.buffer.includes(wedge()));
  await page.locator('#file').setInputFiles(wedgeAgain);
  await page.waitForFunction(() => document.querySelectorAll('#opened button.row').length === 4);
  await step(page, 'done');
  assert.equal(await page.locator('#notice').isVisible(), false); // (no box in its place)

  // Help, a warning, and what sympy itself refuses
  await page.locator('#editor-back').click();
  await press(page, 'Classic');
  assert.equal(await page.getByRole('button', { name: /^Help on/ }).count(), 8);
  await page.locator('#editor-back').click();
  await press(page, 'Sensors');
  assert.deepEqual(await page.getByRole('button', { name: /^Help on/ }).evaluateAll((all) => all.map((b) => b.title)), ['Position Sensor', 'Velocity Sensor', 'Accelerometer', 'DCM Sensor', 'Rate Gyro'].map((kind) => `Help on ${kind}`));
  await page.locator('#editor-back').click();
  await press(page, 'Classic');
  await press(page, 'Help on Frame');
  await page.getByRole('dialog', { name: 'Frame' }).waitFor();
  await page.locator('#help-content').getByText('Keyword Arguments').waitFor();
  assert.match(await page.locator('#help-content').innerText(), /first_angle \(str or numeric\) First rotation angle/);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('help').open);
  await add(page, 'Parameter');
  await page.getByLabel('Name', { exact: true }).fill('unused');
  await press(page, 'Done');
  await page.locator('.warning').getByText('The parameter unused is not used by anything in the model.').waitFor();
  await page.locator('#file').setInputFiles(jsonFile('xxy.json', { schema: 2, settings: { model_name: 'XXY', time_duration: 1 }, components: [
    { type: 'revolute_joint', args: { name: 'A', dof: [{ rate: 1 }] } }, { type: 'rigid_rotation', args: { name: 'R', parent: 'A', rotation_sequence: 'XXY', first_angle: 0.1 } },
    { type: 'body_box', args: { name: 'B', parent: 'R', density: 1, length: 1, width: 1, height: 1 } }] }));
  await step(page, 'refused');
  await add(page, 'Parameter');
  await page.getByLabel('Name', { exact: true }).fill('k');
  await press(page, 'Done');
  await page.locator('.refusal').getByText(/not an approved type/).waitFor();
  await press(page, 'Cancel');
  assert.equal(await page.locator('.component').filter({ hasText: 'k' }).count(), 0);
  // Such a model can be put right
  await edit(page, 'R');
  await page.getByLabel('Rotation sequence').selectOption('ZYX');
  await press(page, 'Done');
  await step(page, 'done');
  assert.match(await page.locator('#diagram').getAttribute('aria-label'), /1 box/);
  assert.deepEqual(problems, []);
  await context.close();
}

/** The simplified equations of an example, from the library in this process */
async function equationsOf(name) {
  const { Mechanism } = await library();
  return new Mechanism(readFileSync(new URL(`../src/examples/${name}.json`, import.meta.url), 'utf8')).equations();
}
let loaded;
function library() {
  return (loaded ??= (async () => {
    const vendor = new URL('../../app/vendor/', import.meta.url);
    const folder = (start) => new URL(`${readdirSync(vendor).find((f) => f.startsWith(start))}/`, vendor);
    const { loadPyodide } = await import(new URL('pyodide.mjs', folder('python-')));
    const python = await loadPyodide({ indexURL: fileURLToPath(folder('python-')) });
    python.unpackArchive(new Uint8Array(readFileSync(new URL('packages.zip', folder('python-')))), 'zip', { extractDir: python.runPython('import site; site.getsitepackages()[0]') });
    const momdyn = await import(new URL('momdyn.mjs', folder('momdyn-')));
    momdyn.usePyodide(python);
    return momdyn;
  })());
}

/** "My models" are there after a reload, with their meshes; can be renamed, duplicated and deleted; and two tabs do not write over each other */
async function checkKept() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  const { url } = await serve();
  const { page, problems } = await open(context, { url });
  await step(page, 'done');
  const mine = (on) => on.locator('#opened button.row > span:last-child').evaluateAll((all) => all.map((e) => e.firstChild.textContent));
  const asks = (on) => on.evaluate(() => { const leaving = new Event('beforeunload', { cancelable: true }); dispatchEvent(leaving); return leaving.defaultPrevented; });
  const written = (on) => on.waitForTimeout(1200);
  const act = async (on, name, action) => {
    await on.locator('#opened button.row').filter({ hasText: name }).first().click({ button: 'right' });
    await on.getByRole('button', { name: `${action} ${name}`, exact: true }).click();
  };
  // A changed copy of an example, with a mesh of a file
  await press(page, 'Edit the model');
  await press(page, 'Bodies');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), add(page, 'Rigid Body Mesh')]);
  await chooser.setFiles({ name: 'ring.glb', mimeType: '', buffer: ring() });
  await page.locator('.mesh-shape').waitFor();
  await page.locator('.form [data-key="parent"]').selectOption('Pin');
  await press(page, 'Done');
  await step(page, 'done');
  await written(page);
  assert.equal(await asks(page), false);
  const [name] = await mine(page);
  await page.reload();
  await step(page, 'done');
  await page.locator('#opened button.row').first().click();
  await step(page, 'done');
  await page.waitForFunction(() => document.getElementById('diagram').dataset.dressed === '1');
  assert.equal(await page.locator('#notice').isVisible(), false);
  await act(page, name, 'Rename');
  await page.locator('#rename-name').fill('Ringed cart');
  await page.locator('#rename-yes').click();
  await written(page);
  await act(page, 'Ringed cart', 'Duplicate');
  await written(page);
  assert.deepEqual(await mine(page), ['Ringed cart', 'Ringed cart 2']);
  if (shots) { await page.locator('#opened button.row').first().click({ button: 'right' }); await page.screenshot({ path: join(shots, 'kept.png') }); await page.keyboard.press('Escape'); }
  await act(page, 'Ringed cart 2', 'Delete');
  await page.getByRole('dialog', { name: 'Delete Ringed cart 2?' }).waitFor();
  await page.locator('#delete-yes').click();
  await written(page);
  // Two tabs: each changes the same model
  const { page: other } = await open(context, { url });
  await step(other, 'done');
  await other.locator('#opened button.row').first().click();
  await step(other, 'done');
  const retime = async (on, seconds) => {
    await press(on, 'Edit the model');
    await press(on, 'Settings');
    await on.getByLabel('Duration (s)').fill(seconds);
    await press(on, 'Done');
    await step(on, 'done');
    await written(on);
    await press(on, 'Close the panel');
  };
  await page.bringToFront();
  await page.locator('#opened button.row').first().click();
  await step(page, 'done');
  await retime(page, '3');
  await other.bringToFront();
  await retime(other, '4');
  await other.locator('#notice-text').getByText('another tab').waitFor();
  await page.reload();
  await step(page, 'done');
  await page.locator('#opened li').nth(1).waitFor();
  assert.deepEqual(await mine(page), ['Ringed cart', 'Ringed cart 2']);
  // One that cannot be read is said so and kept, and the others open
  await page.evaluate(() => new Promise((resolve) => {
    const request = indexedDB.open('momdyn');
    request.onsuccess = () => {
      const transaction = request.result.transaction(['about', 'files'], 'readwrite');
      const all = transaction.objectStore('about').getAll();
      all.onsuccess = () => transaction.objectStore('files').put(new TextEncoder().encode('not a model'), all.result.sort((a, b) => a.created - b.created)[0].id);
      transaction.oncomplete = resolve;
    };
  }));
  await page.reload();
  await step(page, 'done');
  await page.locator('#opened button.row').first().click();
  await page.locator('#notice-text').getByText('could not be read').waitFor();
  await page.locator('#opened button.row').nth(1).click();
  await page.waitForFunction(() => document.querySelector('h1').textContent === 'Ringed cart 2');
  assert.equal(await page.locator('h1').textContent(), 'Ringed cart 2');
  assert.equal((await mine(page)).length, 2);
  // The tips under the list, one at a time
  const tips = page.locator('#tips');
  await tips.getByRole('button', { name: 'Next tip' }).click();
  assert.equal(await tips.locator('h3').textContent(), 'Models');
  assert.equal(await tips.locator('.tip-status').textContent(), 'Tip 2 of 14');
  await tips.getByRole('button', { name: 'Previous tip' }).press('Enter');
  assert.equal(await tips.locator('h3').textContent(), 'Welcome');
  if (shots) { await tips.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(shots, 'tips.png') }); }
  assert.deepEqual(problems.filter((problem) => !/not a MOMDYN|could not|not a model|FileError/i.test(problem)), []);
  await context.close();
}

/** A model in which components make the same names opens with its list, says so, and works again when they are renamed, one after the other */
async function checkClash() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  const { page } = await open(context, await serve());
  await step(page, 'done');
  const model = { schema: 2, settings: { model_name: 'Clash' }, components: [
    { type: 'coord', args: { name: 'θ_A' } }, { type: 'coord', args: { name: 'θ_B' } },
    { type: 'revolute_joint', args: { name: 'A', dof: [{ initial: 0.3 }] } },
    { type: 'revolute_joint', args: { name: 'B', parent: 'A', origin: { x: 1 }, dof: [{}] } },
    { type: 'body_box', args: { name: 'Bob', parent: 'B', density: 1, length: 1, width: 1, height: 1 } },
  ] };
  await page.locator('#file').setInputFiles({ name: 'clash.json', mimeType: '', buffer: Buffer.from(JSON.stringify(model)) });
  await step(page, 'refused');
  assert.match(await page.locator('#engine-text').textContent(), /would be used twice: by the coordinate "θ_A", and by the revolute joint "A"/);
  await press(page, 'Edit the model');
  await press(page, 'Classic');
  const rename = async (from, to) => {
    await edit(page, from);
    await page.locator('.form [data-key="name"]').fill(to);
    await press(page, 'Done');
    await page.locator('.form').waitFor({ state: 'detached' });
    await component(page, to).waitFor();
  };
  await rename('θ_A', 'u');
  await page.waitForFunction(() => /by the coordinate "θ_B"/.test(document.getElementById('engine-text').textContent));
  assert.equal(await component(page, 'u').count(), 1); // (the first one stays renamed)
  await rename('θ_B', 'v');
  // What is left over moves nothing, and is deleted
  await remove(page, 'u');
  await page.locator('#delete-yes').click();
  await remove(page, 'v');
  await page.locator('#delete-yes').click();
  await step(page, 'done');
  await context.close();
}

/** A body of a GLB file is not shown while the file is read, and is gray where the file is not there */
async function checkPending() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light', serviceWorkers: 'block' });
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await context.route('**/assets/glb-*.js', async (route) => { await held; await route.continue(); });
  const { page, problems } = await open(context, await serve());
  await step(page, 'done');
  const bytes = ring();
  const model = wedgeModel();
  const { mesh } = model.components[1].args;
  mesh.asset = `${sha256(bytes)}.glb`;
  delete mesh.plain_asset;
  model.components[1].args.color = 'Green';
  const of = (pending, dressed) => page.waitForFunction(([p, d]) => { const { dataset } = document.getElementById('diagram'); return dataset.pending === p && dataset.dressed === d; }, [String(pending), String(dressed)]);
  const give = async (name, files) => {
    await page.locator('#file').setInputFiles({ name: `${name}.mbdz`, mimeType: '', buffer: mbdz(model, files) });
    await page.waitForFunction(() => document.getElementById('diagram').getAttribute('aria-label').includes('1 mesh body'));
  };
  const picture = async (name) => {
    await step(page, 'done');
    await page.waitForTimeout(800);
    if (shots) await page.screenshot({ path: join(shots, `glb-${name}.png`) });
  };
  await give('held', { [`assets/${mesh.asset}`]: bytes });
  await of(1, 0);
  await picture('held');
  assert.equal(await page.locator('#notice').isVisible(), false);
  release();
  await of(0, 1);
  await picture('read');
  model.settings.model_name = 'Missing';
  mesh.asset = `${'1'.repeat(64)}.glb`;
  await give('missing', {});
  await of(0, 0);
  await picture('missing');
  await page.locator('#notice-text').getByText('for Part.').waitFor();
  assert.deepEqual(problems, []);
  await context.close();
}

/** The report simplifies where the setting is on, and only there. Switching it neither derives nor simulates again. */
async function checkSimplifying() {
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  const { page, problems } = await open(context, await serve({ entry: 700 }));
  await step(page, 'done');
  await show(page, 'Report');
  const status = () => page.locator('#equations-status').textContent();
  const states = () => page.locator('#equations .state').count();
  // (entry by entry: how they are arranged goes with the width)
  const text = () => page.locator('#equations .entry').evaluateAll((all) => Object.fromEntries(all.map((entry) => [entry.dataset.key, entry.textContent])));
  await page.locator('#equations .entry').first().waitFor();
  await page.waitForTimeout(2000);
  assert.deepEqual([await status(), await states(), await page.locator('#equations-simplify').textContent()], ['', 0, 'Simplify']);
  const derived = await text();
  // The button asks for it all the same
  await page.getByRole('button', { name: 'Simplify', exact: true }).click();
  await page.waitForFunction(() => document.getElementById('equations-status').textContent.startsWith('Simplifying'));
  const switchIt = async (on) => {
    await press(page, 'Edit the model');
    await press(page, 'Settings');
    await page.getByLabel('Simplify the equations').setChecked(on);
    await press(page, 'Done');
    await press(page, 'Close the panel');
  };
  await switchIt(true);
  const before = await simulations(page);
  await page.waitForFunction(() => document.getElementById('equations-status').textContent === 'Simplified', null, { timeout: 25000 });
  assert.notDeepEqual(await text(), derived);
  const simplified = await text();
  await switchIt(false);
  assert.deepEqual([await status(), await states(), await text()], ['', 0, derived]);
  await switchIt(true);
  assert.deepEqual([await status(), await text()], ['Simplified', simplified]); // (what was simplified is not asked for again)
  assert.equal(await simulations(page), before);
  assert.equal(await page.locator('#play').isEnabled(), true);
  assert.deepEqual(problems, []);
  await context.close();
}

const checks = [checkKept, checkSimplifying, checkPending, checkClash, checkStatus, checkStyles, checkCustomLoad, checkMesh, checkPick, checkResults, checkView, checkHelp, checkSidebar, checkCreate, checkTyped, checkRows, checkEditor, checkForms, checkDownloads, checkSections, checkEquations, checkLong, checkRefused, checkPlots, checkTouch, checkSizes, checkFailure, checkSlow, checkStuck, checkOld, checkCompile, checkFiles, checkStop, ...(process.env.ONLY ? [checkExamples, checkReport] : [])].filter((check) => !process.env.ONLY || process.env.ONLY.split(',').includes(check.name));
if (!process.env.ONLY) for (const check of [checkExamples, checkReport]) await check(); // alone: one for its times, the other as it calculates in this process, which serves the page
// Three at a time: each has a browser page that draws in 3D and runs Python
const results = [];
const waiting = checks.entries();
await Promise.all(Array.from({ length: 3 }, async () => {
  for (const [i, check] of waiting) [results[i]] = await Promise.allSettled([check()]);
}));
await browser.close();
let failed = 0;
results.forEach(({ status, reason }, i) => {
  console.log(`${checks[i].name}: ${status === 'fulfilled' ? 'passed' : 'FAILED'}`);
  if (status === 'rejected') { failed += 1; console.error(reason); }
});
process.exit(failed ? 1 : 0);
