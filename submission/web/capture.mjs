// Records submission/web screenshots (light and dark) and the walkthrough video against `npm -w web/app run dev` on the live project
// (needs .env.local with the web config and a registered App Check debug token in VITE_APPCHECK_DEBUG_TOKEN).
// Run from web/app: node ../../submission/web/capture.mjs. Fails loudly on any check. CAPTURE_DEMO=1 records with demo data.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const scrub = (s) => s.replace(/[0-9a-f-]{36}/gi, '<uuid>').replace(/AIza[\w-]+/g, '<key>');
const DEMO = process.env.CAPTURE_DEMO === '1';
const BASE = 'http://127.0.0.1:5173', OUT = new URL('.', import.meta.url).pathname.replace(/\/$/, '');
const check = (c, m) => { console.log((c ? 'ok  ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch();

// The walk, recorded once in light at 1280x720 (a laptop screen; the phone fits with its mic).
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2, recordVideo: { dir: OUT + '/video', size: { width: 1280, height: 720 } } });
const p = await ctx.newPage(); p.setDefaultTimeout(60000);
const errors = []; p.on('pageerror', (e) => errors.push(scrub(String(e))));
const shot = (n, full = false) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });
const pause = (ms) => p.waitForTimeout(ms);
const type = async (loc, text) => { await loc.click(); await loc.pressSequentially(text, { delay: 30 }); };
const signal = () => p.getByRole('switch', { name: 'No signal' });

await p.goto(BASE + '/?theme=light'); await pause(2500); await shot('01-landing'); await shot('01-landing-full', true);
await p.mouse.wheel(0, 700); await pause(2600); await p.mouse.wheel(0, 900); await pause(2600); await p.mouse.wheel(0, -1600); await pause(600);

await p.getByRole('link', { name: "Try the inspector's phone" }).click(); await p.getByTestId('today').waitFor(); await pause(1500);
check((await p.locator('.databadge').innerText()).includes(DEMO ? 'Demo' : 'Live'), DEMO ? 'demo data' : 'live data');
await shot('02-try-today');
await signal().check({ force: true }); await pause(700);
await p.getByTestId('bridge-33-0142').click(); await pause(900); await shot('03-bridge');
await p.getByRole('button', { name: 'Talk about the Deck' }).click(); await pause(600);
await type(p.getByTestId('note'), 'unsealed map cracking span 2 near north joint, about 40 sf'); await pause(700); await shot('04-what-i-have');
check((await p.getByTestId('checklist').innerText()).includes('Still needed'), 'crack width shows as still needed');
await p.getByTestId('rate').click(); await p.getByTestId('ask').waitFor(); await pause(900); await shot('05-follow-up-question');
console.log('question:', scrub(await p.getByTestId('ask').innerText()).replace(/\n/g, ' '));
await p.getByTestId('answer').click(); await type(p.getByTestId('note'), 'widest 0.02 in'); await pause(400);
await p.getByTestId('rate').click(); await p.getByTestId('rated').waitFor(); await pause(1100);
const rated = await p.getByTestId('rated').innerText();
check(rated.includes('Fair') && !/CS\d/.test(rated), 'rated Fair, in words'); check(!/\b2 sf\b/.test(rated), 'no "2 sf" chip');
await shot('06-rated-fair');
await p.getByTestId('save').click(); await pause(700);
for (const g of await p.locator('[data-testid^="good-"]').all()) { await g.click(); await pause(400); }
await shot('07-bridge-parts');
await p.getByTestId('finish').click(); await pause(1000);
await p.getByTestId('tab-sent').click(); await pause(800); await shot('08-waiting-for-signal');
await signal().uncheck({ force: true });
await p.getByTestId('sent-33-0142').getByText('Tap to see the report').waitFor({ timeout: 120000 }); await pause(1200);
await p.getByTestId('sent-33-0142').click(); await pause(1200); await shot('09-phone-report');
const ledger = await p.getByTestId('ledger').innerText(); console.log('ledger:', ledger);
check(/rated on this phone · 1 cloud call/.test(ledger) || DEMO, 'ratings on the phone plus one cloud call');

await p.getByRole('link', { name: 'Open the dashboard' }).first().click(); await p.getByTestId('district').waitFor(); await pause(3500);
await shot('10-district');
await p.getByTestId('all-bridges').click(); await pause(800); await shot('11-district-all');
await p.getByTestId('row-33-0338').click(); await pause(1500); await shot('12-severe-report');
check((await p.getByTestId('report').innerText()).includes('Send to repair queue'), 'Severe bridge offers the repair queue');
await p.getByRole('button', { name: 'Send to repair queue' }).first().click(); await pause(900);
await p.getByTestId('sign').click(); await pause(700); await shot('13-sign-confirm');
await p.getByTestId('confirm-ok').click(); await pause(900);
check((await p.getByTestId('signbar').innerText()).includes('Signed off'), 'manager signs off');
await shot('14-signed');
await p.goto(BASE + '/district/33-0142?theme=light'); await p.getByTestId('report').waitFor(); await pause(1500);
const by = (await p.locator('.by').innerText().catch(() => '')) || ''; console.log('report by:', scrub(by));
await shot('15-visit-report', true);
await pause(800);
check(errors.length === 0, 'no page errors ' + errors.join('; '));
await ctx.close();

// Dark set of the main screens.
const d = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
for (const [path, n] of [['/', '21-dark-landing'], ['/try', '22-dark-try'], ['/district', '23-dark-district'], ['/district/33-0338', '24-dark-report']]) {
  await d.goto(`${BASE}${path}?theme=dark`); await d.waitForTimeout(3000); await d.screenshot({ path: `${OUT}/${n}.png` });
}
await b.close();
