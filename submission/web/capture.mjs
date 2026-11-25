// Records submission/web screenshots + video against `npm -w web/app run dev` on the live project (needs .env.local with the web config and a registered
// App Check debug token in VITE_APPCHECK_DEBUG_TOKEN). Run from web/app: node ../../submission/web/capture.mjs. Fails loudly on any check.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const launch = () => chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const scrub = (s) => s.replace(/[0-9a-f-]{36}/gi, '<uuid>').replace(/AIza[\w-]+/g, '<key>');
const BASE = 'http://127.0.0.1:5173', OUT = new URL('.', import.meta.url).pathname.replace(/\/$/, '');
const check = (c, m) => { console.log((c ? 'ok  ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const b = await launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, recordVideo: { dir: OUT + '/video', size: { width: 1280, height: 800 } } });
const p = await ctx.newPage(); p.setDefaultTimeout(30000);
const errors = []; p.on('pageerror', (e) => errors.push(scrub(String(e))));
const shot = (n, full = false) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });
const pause = (ms) => p.waitForTimeout(ms);
// The queue shows one filter tab at a time: step through the tabs until the row is there.
const openRow = async (id) => { for (const t of await p.getByRole('tab').all()) { if (await p.getByTestId(`row-${id}`).count()) break; await t.click(); await pause(300); } await p.getByTestId(`row-${id}`).click(); };
const type = async (loc, text) => { await loc.click(); await loc.pressSequentially(text, { delay: 35 }); };

await p.goto(BASE + '/'); await pause(2500); await shot('01-landing'); await shot('01-landing-full', true);
await p.mouse.wheel(0, 900); await pause(1500); await p.mouse.wheel(0, -900);

// Field flow online: deck crack, live checklist, cloud model answer.
await p.getByRole('link', { name: 'Try the field flow', exact: true }).click(); await p.getByTestId('bridge-33-0142').waitFor(); await pause(1500);
await shot('02-route');
await p.getByRole('button', { name: /^12 Deck/ }).first().click(); await pause(800);
const note = p.getByLabel('Field note');
await type(note, 'unsealed map cracking span 2 near north joint, about 40 sf');
await pause(700); await shot('03-checklist-width-missing');
check((await p.getByTestId('checklist').innerText()).includes('Width decides'), 'crack width shows missing before it is typed');
await type(note, ', widest 0.02 in');
await pause(2500); await p.waitForFunction(() => !document.body.innerText.includes('Calling…'), null, { timeout: 60000 }); await pause(500);
const lbl = (await p.getByTestId('model-label').count()) ? await p.getByTestId('model-label').innerText() : 'NO LABEL';
if (lbl === 'NO LABEL') await shot('debug-no-label');
console.log('model label:', scrub(lbl)); check(/Cloud|gemini/i.test(lbl), 'model answer came from the cloud model, not MOCK');
const call = await p.getByTestId('call').innerText();
check(call.includes('CS2') && call.includes('40 sf'), 'call: CS2, 40 sf');
await p.getByTestId('call').scrollIntoViewIfNeeded(); await pause(600); await shot('04-call-cs2-cloud');
await p.getByRole('button', { name: 'Accept' }).click(); await pause(1500);

// No signal: bearing section loss asks for remaining thickness, saved offline.
await p.getByRole('button', { name: 'Back to route' }).click();
await p.getByLabel('Simulate no signal (airplane mode)').check(); await pause(1000);
await p.getByTestId('bridge-33-0177').getByRole('button', { name: /^107/ }).click(); await pause(800);
await type(note, 'rust bleeding at bearing, some section loss at bottom flange, girder 3 span 2');
await pause(3000);
check((await p.getByTestId('call').innerText()).includes('CS3'), 'section loss gives CS3 offline');
check((await p.locator('[data-key="remaining_thickness"]').getAttribute('data-present')) === 'false', 'remaining thickness requested');
await p.locator('[data-key="remaining_thickness"]').scrollIntoViewIfNeeded(); await pause(600); await shot('05-offline-cs3-thickness');
await p.getByRole('button', { name: 'Accept' }).click(); await pause(1500); await p.getByTestId('saved').scrollIntoViewIfNeeded(); await pause(600); await shot('06-saved-offline');

// NSPIRE card swap.
await p.getByRole('button', { name: 'Back to route' }).click();
await p.getByRole('button', { name: 'NSPIRE unit', exact: true }).click(); await pause(800);
await type(note, 'outlet by tub cover missing, wires showing'); await pause(3000);
check((await p.getByTestId('call').innerText()).includes('Life-threatening'), 'NSPIRE: exposed conductor is life-threatening');
await p.getByTestId('call').scrollIntoViewIfNeeded(); await pause(600); await shot('07-nspire-swap');

// Back online: cloud re-checks run; review queue on live Firestore.
await p.getByLabel('Simulate no signal (airplane mode)').uncheck(); await pause(12000);
await p.getByRole('link', { name: /^Review/ }).click(); await p.getByTestId('queue').waitFor(); await pause(2000);
const head = await p.locator('main').innerText();
check(head.includes('live Firestore'), 'review queue reads live Firestore');
check((await p.getByTestId('kpi-ready').innerText()).includes('/41'), 'queue covers 41 bridges');
await shot('08-review-queue');
await openRow('33-1008'); await pause(1500); await p.locator('.callcard', { hasText: 'Disagrees' }).scrollIntoViewIfNeeded(); await pause(600); await shot('09-disagreement');
check((await p.getByTestId('detail').innerText()).includes('Disagrees'), '33-1008 shows the disagreement');
await p.getByRole('button', { name: /Use cloud call/ }).click(); await pause(1000);
await p.getByTestId('certify').click(); await pause(1500);
check((await p.getByTestId('detail').innerText()).includes('Certified'), 'decide and certify');
await p.getByText(/^Certified \d{4}-/).scrollIntoViewIfNeeded(); await pause(600); await shot('10-certified');
await openRow('33-0142'); await p.getByTestId('call-12').locator('.ai', { hasText: /gemini/ }).waitFor({ timeout: 90000 }); await pause(1500);
const det = await p.getByTestId('detail').innerText();
check(det.includes('map cracking'), 'browser-made call reached the queue');
console.log('0142 recheck:', scrub(det).replace(/\s+/g, ' ').slice(0, 400));
await p.getByTestId('call-12').scrollIntoViewIfNeeded(); await pause(600); await shot('11-recheck-on-browser-call');
await openRow('33-0201'); await pause(2000); await shot('12-record-conflict');
await pause(1500);
check(errors.length === 0, 'no page errors ' + errors.join('; '));
await ctx.close(); await b.close();
