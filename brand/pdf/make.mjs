// Makes Hermoon.pdf from the pictures in img/. Run: node brand/pdf/make.mjs <where to save it>. shots.mjs photographs the app again.
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
const D = import.meta.dirname, logo = (k) => readFileSync(`${D}/../hermoon-logo-${k}.svg`, 'utf8');
const photo = (n, y = 0, w = 1080, x = 0) => `<img class="abs" src="img/bg-${n}.jpg" style="left:${x}px;top:${y}px;width:${w}px">`;
const veil = (c, o) => `<div class="abs" style="inset:0;background:${c};opacity:${o}"></div>`;
const phone = (shot, x, y, w, r = 0) => `<div class="phone" style="left:${x}px;top:${y}px;width:${w}px;border-width:${w * 0.024}px;border-radius:${w * 0.135}px;transform:rotate(${r}deg)"><img src="img/${shot}.jpg" style="border-radius:${w * 0.11}px"></div>`;
/** A piece of the real screen, lifted out and made big. */
const lift = (shot, [x0, y0, x1, y1], x, y, w, r = 0, rad = 44) => { const k = w / (x1 - x0); return `<div class="lift" style="left:${x}px;top:${y}px;width:${w}px;height:${(y1 - y0) * k}px;border-radius:${rad}px;transform:rotate(${r}deg)"><img src="img/${shot}.jpg" style="width:${402 * k}px;left:${-x0 * k}px;top:${-y0 * k}px"></div>`; };
const pic = (f, x, y, w, r = 0) => `<img class="abs" src="img/${f}" style="left:${x}px;top:${y}px;width:${w}px;transform:rotate(${r}deg)">`;
const petals = (list) => list.map(([n, x, y, w, r]) => pic(`petal${n}.webp`, x, y, w, r)).join('');
const text = (x, y, size, words, more = '') => `<h1 style="left:${x}px;top:${y}px;font-size:${size}px;${more}">${words}</h1>`;
const line = (x, y, words, more = '') => `<p class="line" style="left:${x}px;top:${y}px;${more}">${words}</p>`;
/** A loose brush curl with an open head, thick in the middle like a pen stroke. */
const curl = (x, y, w, r, c, flip = 1) => `<svg class="abs" viewBox="0 0 220 200" style="left:${x}px;top:${y}px;width:${w}px;transform:rotate(${r}deg) scaleX(${flip});overflow:visible"><g fill="none" stroke="${c}" stroke-linecap="round" stroke-linejoin="round" stroke-width="9"><path d="M12 24C78 6 138 30 128 72C120 104 78 96 88 66C100 30 178 62 176 164"/><path d="M144 138L177 170L206 132"/></g></svg>`;
const page = (cls, ...x) => `<section class="${cls}">${x.join('')}</section>`;
const YOLK = '#ffd45e';
const PLAY = '<svg viewBox="0 0 512 512" style="width:78px;display:block"><defs><clipPath id="gp"><path d="M46 62C46 24 84 8 114 26L452 220C482 238 482 274 452 292L114 486C84 504 46 488 46 450Z"/></clipPath></defs><g clip-path="url(#gp)"><path fill="#4285F4" d="M0 0L270 256L0 512Z"/><path fill="#EA4335" d="M0 -20H512L356 165L270 256L40 26Z"/><path fill="#34A853" d="M0 532H512L356 347L270 256L40 486Z"/><path fill="#FBBC04" d="M270 256L364 158L560 256L364 354Z"/></g></svg>';

/** A photo kept small, in a rounded frame. The rest of the page stays plain. */
const frame = (f, x, y, w, h, iw, ix, iy) => `<div class="frame" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"><img src="img/${f}" style="width:${iw}px;left:${ix}px;top:${iy}px"></div>`;
const title = (words, sub = '') => text(76, words.length > 14 ? 84 : 70, words.length > 14 ? 122 : 150, words, 'white-space:nowrap') + (sub && line(82, 250, sub));
const MID = 'width:1080px;text-align:center', PURPLE = '#8a3aa5';
const womb = (x, y, w) => pic('womb.webp', x, y, w);

const pages = [
  page('ink', text(76, 370, 122, 'Women’s<br>health,<br>made<br>gentle.'), frame('bg-home.jpg', 600, 340, 400, 520, 760, -180, -700), phone('today', 630, 230, 340),
    `<div class="abs" style="left:600px;top:1015px;width:400px;text-align:center"><div style="width:310px;margin:0 auto">${logo('light')}</div><p style="font-size:30px;margin-top:14px">Your cycle companion</p></div>`),
  page('ink', title('Lutéa', 'Your mood-based AI assistant'), frame('bg-settings.jpg', 80, 400, 920, 600, 1100, -90, -500), womb(210, 385, 660),
    line(610, 100, `<b style="color:${PURPLE}">Why this shape?</b><br>She’s a uterus, made of flowers.<br>It’s nothing to be shy about.`, 'width:400px;font-size:27px;line-height:1.4'),
    '<div class="say" style="left:80px;top:1050px">How was my week?</div><div class="say hers" style="right:80px;top:1165px">Your mood was about 8 out of 10.</div>'),
  page('ink', title('Check in', 'One tap for how you feel.'), frame('bg-checkin.jpg', 460, 440, 540, 720, 760, -100, -300), phone('mood', 510, 340, 440), pic('fl-Happy.svg', 95, 660, 270, -8)),
  page('ink', title('What’s next', 'Your next period, with an honest margin.'), frame('bg-plan.jpg', 80, 440, 540, 720, 800, -120, -200), phone('calendar', 130, 340, 440), curl(740, 610, 190, 14, PURPLE), lift('calendar', [14, 652, 226, 742], 490, 850, 510)),
  page('ink', title('Your period', 'Flow and pain, every day.'), frame('macro.webp', 80, 540, 920, 520, 1300, -190, -260), phone('period', 320, 340, 440), lift('period', [15, 563, 388, 667], 120, 900, 840)),
  page('ink', title('Your week ahead', 'Learned from your own cycles.'), frame('bg-home.jpg', 80, 400, 920, 800, 1100, -90, -120), lift('forecast', [14, 232, 246, 314], 230, 540, 620), lift('forecast', [14, 558, 392, 612], 140, 890, 800, 0, 36)),
  page('ink', title('Charts', 'One page for your doctor.'), frame('bg-charts.jpg', 460, 440, 540, 720, 800, -160, -380), phone('charts', 510, 340, 440), lift('charts', [12, 362, 224, 462], 80, 640, 500), lift('charts', [205, 217, 385, 275], 80, 960, 460, 0, 90)),
  page('white', '<div class="abs" style="inset:0;background:#17111f"></div>', [900, 680].map((d) => `<i class="ring" style="left:${540 - d / 2}px;top:${690 - d / 2}px;width:${d}px;height:${d}px"></i>`).join(''), text(0, 70, 150, 'Breathe', MID), phone('breathe', 360, 300, 360).replace('style="', 'style="border-color:#4a3a5c;'), lift('low', [68, 680, 334, 728], 240, 1185, 600, 0, 60)),
  page('ink', title('Why it’s different'), womb(80, 300, 300), text(430, 330, 120, 'Lutéa', `color:${PURPLE}`), line(436, 470, 'A mood-based<br>AI assistant', 'font-size:44px;line-height:1.25'),
    ...['Moods are flowers', 'It shows its mistakes', 'Ready for your doctor', 'Calm for hard days'].map((w, i) => `<i class="rule" style="top:${650 + i * 160}px"></i>` + text(80, 698 + i * 160, 62, w)),
    pic('fl-Happy.svg', 786, 676, 104), pic('fl-Calm.svg', 896, 676, 104), lift('calendar', [103, 743, 280, 787], 690, 851, 298, 0, 40), lift('charts', [205, 217, 385, 275], 728, 1007, 260, 0, 44), lift('today', [268, 532, 388, 582], 768, 1165, 220, 0, 46)),
  page('ink', womb(330, 130, 420), text(0, 580, 150, 'Coming soon', MID), `<div class="gp">${PLAY}<span>Google Play Store</span></div>`, line(0, 945, '<a href="https://hermoon.pages.dev">hermoon.pages.dev</a>', MID), line(0, 1040, 'More features coming soon', MID + ';font-family:G;font-size:46px'),
    '<p class="tiny" style="left:80px;width:640px">Sample records shown. Dates are estimates, not birth control or medical advice. Google Play is a trademark of Google LLC.</p><p class="tiny" style="right:80px;text-align:right">Developer<br>Chanjo Rakhaine</p>'),
];
/** One photo to send: four quarters and a thin strip. Made instead of the PDF when the file name ends in .jpg. */
const tile = (x, y, c) => `<div class="frame" style="left:${x}px;top:${y}px;width:512px;height:612px;background:${c};border-radius:44px"></div>`;
const head = (x, y, a, b) => text(x, y, 84, a) + line(x + 3, y + 98, b, 'font-size:25px');
const four = page('ink', tile(20, 20, '#f1e8f4'), tile(548, 20, '#fff'), tile(20, 648, '#fff'), tile(548, 648, '#f1e8f4'),
  `<div class="abs" style="left:52px;top:56px;width:200px">${logo('light')}</div>`, text(52, 215, 54, 'Women’s<br>health,<br>made<br>gentle.', 'line-height:1.08'), phone('today', 286, 72, 222),
  head(580, 44, 'Lutéa', 'Your mood-based AI assistant'), womb(616, 195, 376), '<div class="say hers" style="left:596px;top:542px;font-size:25px;padding:16px 24px">Your mood was about 8 out of 10.</div>',
  head(52, 672, 'Check in', 'Mood, flow and pain, in a few taps'), ...['Happy', 'Calm', 'Sad', 'Energetic'].map((m, i) => pic(`fl-${m}.svg`, 50 + i * 113, 832, 108)), lift('period', [15, 563, 388, 667], 46, 972, 448, 0, 30), lift('today', [268, 532, 388, 582], 176, 1140, 188, 0, 40),
  head(580, 672, 'What’s next', 'Your dates, your week, your doctor'), lift('calendar', [14, 652, 226, 742], 580, 832, 436, 0, 34), lift('forecast', [14, 558, 392, 612], 580, 1050, 436, 0, 24), lift('charts', [205, 217, 385, 275], 678, 1142, 240, 0, 40),
  `<div class="abs" style="left:48px;top:1282px;display:flex;align-items:center;gap:14px;font-size:30px;font-weight:600">${PLAY.replace('78px', '38px')}<span>Coming soon on Google Play Store</span></div>`, line(0, 1284, 'hermoon.pages.dev', 'left:auto;right:48px;font-size:28px'));
const photoOnly = /\.jpg$/.test(process.argv[2] ?? '');
const M = '../../node_modules/@fontsource', css = `@font-face{font-family:G;src:url(${M}/gilda-display/files/gilda-display-latin-400-normal.woff2)}@font-face{font-family:F;font-weight:300 900;src:url(${M}-variable/figtree/files/figtree-latin-wght-normal.woff2)}
@page{size:1080px 1352px;margin:0}*{box-sizing:border-box;margin:0;padding:0}body{font-family:F;-webkit-print-color-adjust:exact}
section{background:#fbf7f2;position:relative;width:1080px;height:1352px;overflow:hidden;break-after:page}section:last-child{break-after:auto}.ink,.pale{color:#2a1638}.white{color:#fff}.abs,h1,.line,.tiny{position:absolute}
h1{font:400 100px/1 G;letter-spacing:-.02em}.line{font-size:40px;font-weight:500}.line a{color:inherit}svg{max-width:100%}
.phone{position:absolute;border:solid #14101a;background:#14101a}.phone img{display:block;width:100%}.phone::after{content:'';position:absolute;inset:-.5cqw;border-radius:inherit}
.lift{position:absolute;overflow:hidden;border:6px solid #fff;background:#fff;box-sizing:content-box;box-shadow:0 14px 40px #2a163826}.lift img{position:absolute;max-width:none}
.say{position:absolute;background:#2a1638;color:#fff;font-size:44px;font-weight:600;padding:26px 40px;border-radius:50px 50px 50px 10px}.say.hers{background:#eadcf0;color:#2a1638;border-radius:50px 50px 10px 50px}
.card{position:absolute;left:588px;top:985px;width:476px;padding:34px 0 30px;border-radius:56px;background:#fdf8f1;text-align:center;color:#2a1638}.card p{font-size:33px;font-weight:600;margin-top:16px}
.frame{position:absolute;overflow:hidden;border-radius:56px}.frame img{position:absolute}.rule{position:absolute;left:80px;width:920px;height:2px;background:#e4d9e6}
.ring{position:absolute;border:3px solid #c98add;border-radius:50%;opacity:.55}.gp{position:absolute;top:785px;left:0;right:0;display:flex;align-items:center;justify-content:center;gap:26px;font-size:66px;font-weight:700;white-space:nowrap}
.tiny{bottom:32px;font-size:19px;line-height:1.35;opacity:.85}`;
writeFileSync(`${D}/page.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Hermoon</title><style>${css}</style><body>${photoOnly ? four : pages.join('')}</body></html>`);
const { chromium } = createRequire(process.env.PW || import.meta.url)('playwright-core');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), p = await b.newPage({ viewport: { width: 1080, height: 1352 }, deviceScaleFactor: 2 }); await p.goto(`file://${D}/page.html`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
const lost = await p.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src)); if (lost.length) throw new Error(`Missing pictures: ${lost}`);
if (photoOnly) { await p.locator('section').screenshot({ path: process.argv[2], type: 'jpeg', quality: 93 }); await b.close(); rmSync(`${D}/page.html`); process.exit(); }
// Each page becomes one sharp picture, since some readers draw tilted pieces with rough edges. The words stay in the file for screen readers, and the link still works.
const words = await p.evaluate(() => [...document.querySelectorAll('section')].map((s) => s.innerText.replace(/\s+/g, ' ').trim())), art = [];
for (const s of await p.locator('section').all()) art.push((await s.screenshot({ type: 'jpeg', quality: 90 })).toString('base64'));
await p.setContent(`<html lang="en"><title>Hermoon</title><style>@page{size:1080px 1352px;margin:0}*{margin:0}div{position:relative;width:1080px;height:1352px;overflow:hidden;break-after:page}div:last-child{break-after:auto}img{display:block;width:1080px;height:1352px}a{position:absolute;left:340px;top:930px;width:400px;height:80px}</style>${art.map((a, i) => `<div><img alt="${words[i].replace(/"/g, '')}" src="data:image/jpeg;base64,${a}">${i === art.length - 1 ? '<a href="https://hermoon.pages.dev" aria-label="hermoon.pages.dev"></a>' : ''}</div>`).join('')}</html>`); await p.waitForTimeout(400);
await p.pdf({ tagged: true,  path: process.argv[2] ?? `${D}/Hermoon.pdf`, width: '1080px', height: '1352px', printBackground: true }); await b.close(); rmSync(`${D}/page.html`);
