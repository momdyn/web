// Opens the built app in Chromium, on a desktop and a phone size, and says how long it takes.
//   npm run build && npm run e2e [folder for the screenshots]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const site = fileURLToPath(new URL('../../', import.meta.url));
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

// As GitHub Pages serves it: the same folders, with gzip, and without the headers for shared memory
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.zip': 'application/zip' };
let requests = [];
let broken = null;
const server = createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
  requests.push(path);
  let file = join(site, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file) || (broken && path.includes(broken))) return response.writeHead(404).end();
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  const zipped = /text|json|wasm/.test(type);
  response.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=600', ...(zipped && { 'content-encoding': 'gzip' }) });
  const stream = createReadStream(file);
  (zipped ? stream.pipe(createGzip({ level: 6 })) : stream).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/app/`;

const browser = await chromium.launch();
const mark = (page, name) => page.evaluate((n) => performance.getEntriesByName(n)[0]?.startTime, name);
const step = (page, name, timeout = 60000) => page.waitForFunction((n) => document.getElementById('engine').dataset.step === n, name, { timeout });

async function open(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' || /Content.Security/.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => { if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(url.slice(0, -4))) problems.push(`asked another site: ${r.url()}`); });
  await page.goto(url);
  await page.waitForFunction(() => !document.getElementById('play').disabled && Number(document.getElementById('diagram').dataset.objects) > 0);
  return { page, problems };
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

async function check(name, options) {
  const context = await browser.newContext(options);
  const { page, problems } = await open(context);
  const wide = page.viewportSize().width >= 840;
  assert.equal(await page.locator('h1').textContent(), 'Cart and Pendulum');
  assert.equal(await page.getByRole('button', { name: /Cart and Pendulum/ }).isVisible(), wide);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the window');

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
  await page.keyboard.press('0');
  await page.locator('#diagram').blur();

  // Python starts, and the engine takes over from the recording, without moving the time
  await step(page, 'done');
  assert.match(await page.locator('#engine').getAttribute('title'), /^The equations and \d+ time steps, in \d+\.\d s$/);
  assert.equal(await page.locator('#time').textContent(), paused);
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
  requests = [];
  await page.close();
  const again = await open(context);
  await step(again.page, 'done');
  assert.deepEqual(requests.filter((r) => r.includes('/vendor/')), [], 'Python was asked for again');
  times.simulatedAgain = await mark(again.page, 'simulated');
  assert.deepEqual([...problems, ...again.problems], []);
  await context.close();
  return times;
}

const desktop = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const seconds = (times) => Object.fromEntries(Object.entries(times).map(([k, v]) => [k, `${(v / 1000).toFixed(2)} s`]));
// One after the other, so that the times are not those of two at once
console.log('desktop, light', seconds(await check('desktop-light', { ...desktop, colorScheme: 'light' })));
console.log('phone, dark', seconds(await check('phone-dark', { ...phone, colorScheme: 'dark' })));

// Python that cannot be loaded leaves the diagram as it is, says so, and can be tried again. The choice of theme is kept.
{
  broken = 'packages.zip';
  const context = await browser.newContext({ ...desktop, colorScheme: 'light' });
  const { page } = await open(context);
  await step(page, 'failed');
  await page.getByText('Python could not be started').waitFor();
  assert.equal(await page.locator('#play').isEnabled(), true);
  broken = null;
  await page.getByRole('button', { name: 'Try again' }).click();
  await step(page, 'done');
  // Two models one right after the other: the last one stays
  await page.getByRole('button', { name: /Tumbling Box/ }).click();
  await page.getByRole('button', { name: /Double Pendulum/ }).click();
  await step(page, 'done');
  assert.match(await page.locator('#diagram').getAttribute('aria-label'), /2 cylinders/);
  assert.equal(await page.locator('h1').textContent(), 'Double Pendulum');
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.locator('wa-dropdown-item[value=dark]').click();
  await page.waitForFunction(() => document.documentElement.classList.contains('wa-dark'));
  assert.ok(await colors(page) > 100, 'the diagram is empty');
  await page.waitForTimeout(300);
  if (shots) await page.screenshot({ path: join(shots, 'desktop-dark.png') });
  await page.reload();
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('wa-dark')), true);
  await context.close();
}
await browser.close();
server.close();
console.log('All checks passed');
process.exit(0);
