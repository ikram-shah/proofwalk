// Records submission/web screenshots + video against `npm -w web/app run dev` on the live project (needs .env.local with the web config and a registered
// App Check debug token in VITE_APPCHECK_DEBUG_TOKEN). Run from web/app: node ../../submission/web/capture.mjs. Fails loudly on any check.
// CAPTURE_DEMO=1 records the same walk with no Firebase config (demo data, the visit report worked out in code), for a cloud container.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const launch = () => chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const scrub = (s) => s.replace(/[0-9a-f-]{36}/gi, '<uuid>').replace(/AIza[\w-]+/g, '<key>');
const DEMO = process.env.CAPTURE_DEMO === '1';
const BASE = 'http://127.0.0.1:5173', OUT = new URL('.', import.meta.url).pathname.replace(/\/$/, '');
const check = (c, m) => { console.log((c ? 'ok  ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const b = await launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 960 }, deviceScaleFactor: 1, recordVideo: { dir: OUT + '/video', size: { width: 1280, height: 960 } } });
const p = await ctx.newPage(); p.setDefaultTimeout(30000);
const errors = []; p.on('pageerror', (e) => errors.push(scrub(String(e))));
const shot = (n, full = false) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });
const pause = (ms) => p.waitForTimeout(ms);
const type = async (loc, text) => { await loc.click(); await loc.pressSequentially(text, { delay: 35 }); };

await p.goto(BASE + '/'); await pause(2500); await shot('01-landing'); await shot('01-landing-full', true);
await p.mouse.wheel(0, 900); await pause(1500); await p.mouse.wheel(0, -900);

// Phone: talk through the deck on Story Rd (typed here; the browser has no microphone in a capture).
await p.getByRole('link', { name: 'Try the phone', exact: true }).click(); await p.getByTestId('today').waitFor(); await pause(1500);
await shot('02-today');
await p.getByTestId('bridge-33-0142').click(); await pause(1000); await shot('03-bridge');
await p.getByRole('button', { name: 'Talk about the Deck' }).click(); await pause(800);
const note = p.getByTestId('note');
await type(note, 'unsealed map cracking span 2 near north joint, about 40 sf');
await pause(800); await shot('04-what-i-have');
check((await p.getByTestId('checklist').innerText()).includes('Still needed'), 'crack width shows as still needed');
await p.getByTestId('rate').click();
await p.getByTestId('ask').waitFor({ timeout: 60000 }); await pause(800); await shot('05-follow-up-question');
console.log('question:', scrub(await p.getByTestId('ask').innerText()).split('\n')[0]);
await p.getByTestId('answer').click(); await type(note, ', widest 0.02 in'); await pause(600);
await p.getByTestId('rate').click(); await p.getByTestId('rated').waitFor({ timeout: 60000 }); await pause(800);
const rated = await p.getByTestId('rated').innerText();
check(rated.includes('Fair') && !/CS\d/.test(rated), 'rated Fair, in words');
await shot('06-rated-fair');
await p.getByTestId('save').click(); await pause(800);
for (const g of await p.locator('[data-testid^="good-"]').all()) { await g.click(); await pause(400); }
await shot('07-bridge-parts');

// No signal: finish the bridge, it waits; signal back, the one visit call runs.
await p.getByLabel('No signal').check({ force: true }); await pause(800);
await p.getByTestId('finish').click(); await pause(1200); await shot('08-waiting-for-signal');
check((await p.getByTestId('tab-sent').innerText()).includes('1'), 'one visit waits to send');
await p.getByLabel('No signal').uncheck({ force: true });
await p.getByTestId('tab-sent').click();
await p.getByTestId('sent-33-0142').getByText('Tap to see the report').waitFor({ timeout: 90000 });
await p.getByTestId('sent-33-0142').click(); await pause(1200); await shot('09-phone-report');

// District on live Firestore: sign-off queue, a Severe bridge, the phone's visit.
await p.getByRole('link', { name: 'Open the district view' }).click(); await p.getByTestId('district').waitFor(); await pause(1500);
const top = await p.locator('.top').innerText();
check(DEMO ? top.includes('Demo') : top.includes('Live data'), DEMO ? 'district says it is demo data' : 'district reads live Firestore');
await shot('10-district'); await shot('10-district-full', true);
await p.getByTestId('all-bridges').click(); await p.getByTestId('row-33-0338').click(); await pause(1500); await shot('11-severe-report', true);
check((await p.getByTestId('report').innerText()).includes('Notify engineer'), 'Severe bridge asks for the engineer');
await p.getByRole('button', { name: 'Notify engineer' }).click(); await p.getByTestId('sign').click(); await pause(1000);
check((await p.getByTestId('signbar').innerText()).includes('Signed off'), 'manager signs off');
await shot('12-signed');
await p.getByRole('link', { name: /District 4/ }).click(); await p.getByTestId('all-bridges').click(); await p.getByTestId('row-33-0142').click(); await pause(1500);
const rep = await p.getByTestId('report').innerText();
check(rep.includes('map cracking'), "the phone's visit reached the district");
const by = (await p.locator('.by').innerText().catch(() => '')) || '';
console.log('report by:', scrub(by)); check(DEMO ? /in code/i.test(by) : /gemini/i.test(by), DEMO ? 'the demo says the report was worked out in code' : 'the visit report came from one Gemini call');
await shot('13-visit-report', true);
await p.goto(BASE + '/district?theme=dark'); await p.getByTestId('district').waitFor(); await pause(1200); await shot('14-district-dark');
await pause(1000);
check(errors.length === 0, 'no page errors ' + errors.join('; '));
await ctx.close(); await b.close();
