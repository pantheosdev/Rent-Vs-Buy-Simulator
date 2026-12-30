/** Uses a website in Safari on a simulated iPhone, with real taps, the real keyboard and pictures of every step.
 * Usage: node test.mjs <address> <device id> <folder for the pictures> [only the steps that start with one of these words] */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { remote } from 'webdriverio';
import { now, record, summary } from './film.mjs';

const [address, device, folder, only = ''] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const phone = await remote({
  hostname: '127.0.0.1',
  port: 4723,
  logLevel: 'error',
  connectionRetryTimeout: 600_000,
  capabilities: {
    platformName: 'iOS',
    browserName: 'Safari',
    'appium:automationName': 'XCUITest',
    'appium:udid': device,
    'appium:noReset': true,
    'appium:newCommandTimeout': 300,
    'appium:wdaLaunchTimeout': 600_000,
    'appium:wdaConnectionTimeout': 600_000,
    'appium:simulatorStartupTimeout': 180_000,
    'appium:webviewConnectTimeout': 120_000,
  },
});
/** Somebody else's answers: a home of $500,000 against a rent of $2,100. */
const LINK =
  '#s=WzE0LHsidW5pbnN1cmVkIjo0Ljc5LCJpbnN1cmVkIjo0LjQxLCJvd24iOltdLCJob21lIjpudWxsfSw1MDAwMDAsMTAwMDAwLCJFbHNld2hlcmUgaW4gT250YXJpbyIsdHJ1ZSxmYWxzZSxmYWxzZSwiMjAyNi0xMi0yNiIsbnVsbCw0Ljc5LDI1LDUsbnVsbCwwLG51bGwsbnVsbCwwLDMuNiwwLDUsbnVsbCxudWxsLG51bGwsMjUwMCwxMDAwLG51bGwsMTUwMCwyMTAwLHRydWUsMzAsbnVsbCw2LDE1MDAsMTAsMy4xLDMuMSw2LjEsMi4xLG51bGwsbnVsbCxudWxsLDEwMCwyLDAsMCwxNTAwLDAsMCwzMCxudWxsLDAsMCwxMCwxNSwyMCxudWxsLG51bGwsZmFsc2UsbnVsbCxudWxsLG51bGwsbnVsbCxmYWxzZSxudWxsLG51bGwsMCxudWxsLGZhbHNlXQ';
const found = [];
let round = '';
let shots = 0;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let tab = null;
async function tabs() {
  const all = await phone.getContexts();
  return all.map((c) => c.id ?? c).filter((c) => c.startsWith('WEBVIEW'));
}
async function toPage() {
  const all = await tabs();
  await phone.switchContext(all.includes(tab) ? tab : all.at(-1));
}
/** A Safari that starts again can bring back its old tab. The one to test is in sight and has the right address. */
async function findTab(way, search = '') {
  tab = null;
  const started = Date.now();
  for (let i = 0; i < 60; i++) {
    for (const one of (await tabs()).reverse()) {
      await phone.switchContext(one);
      // Until the new page is there, Safari still shows the old one, which looks the same but does nothing.
      const isIt = (path, after) =>
        location.pathname === path && location.search === after && document.visibilityState === 'visible';
      if (await phone.execute(isIt, way, search).catch(() => false)) {
        console.log(`${way}${search} is there after ${Math.round((Date.now() - started) / 1000)} seconds`);
        return (tab = one);
      }
    }
    await wait(2_000);
  }
  throw new Error(`no tab shows ${way}`);
}
const web = async (what, ...values) => {
  await toPage();
  const answer = await phone.execute(what, ...values);
  await phone.switchContext('NATIVE_APP');
  return answer;
};
async function picture(name) {
  const file = `${folder}/${String(++shots).padStart(2, '0')}-${round}-${name}.png`;
  execFileSync('xcrun', ['simctl', 'io', device, 'screenshot', file], { stdio: 'ignore' });
}
async function step(name, what) {
  if (only && !only.split(' ').some((word) => name.startsWith(word))) return;
  try {
    const said = await what();
    console.log(`${round} ${name}: ${JSON.stringify(said ?? 'ok')}`);
  } catch (error) {
    found.push(`${round} ${name}: ${error.message.split('\n')[0]}`);
    console.log(`${round} ${name}: PROBLEM ${error.message.split('\n')[0]}`);
  }
  await picture(name).catch(() => {});
}
const must = (right, what) => {
  if (!right) throw new Error(what);
};
/** Finds a thing on the screen the way VoiceOver does, by its name, and touches it with a finger. */
async function touch(label, kind = '*') {
  const text = label.replaceAll("'", "\\'");
  const type = kind === '*' ? '' : ` AND type == 'XCUIElementType${kind}'`;
  const named = (how) => phone.$$(`-ios predicate string:label ${how} '${text}'${type}`).getElements();
  const all = [...(await named('==')), ...(await named('BEGINSWITH'))];
  const { height: end } = await phone.getWindowRect();
  const seen = [];
  for (const thing of all) {
    const { x, y, width, height } = await phone.getElementRect(thing.elementId);
    seen.push([x, y, width, height].map(Math.round));
    if (![x, y, width, height].every(Number.isFinite) || Math.max(x, y) > 5_000) continue; // still moving
    if (width < 2 || height < 2 || y < 20 || (kind !== 'Key' && y + height > end - 60)) continue; // not under Safari's own buttons
    await phone.execute('mobile: tap', { x: x + width / 2, y: y + height / 2 });
    return { x, y, width, height };
  }
  throw new Error(`"${label}" cannot be found on the screen: ${JSON.stringify(seen)} of ${end}`);
}
/** Taps until it answers. The simulated phone is slow and misses a tap now and then, which must stay visible in the report. */
async function touchUntil(ready, label, kind, value) {
  for (let tap = 1; tap <= 3; tap++) {
    await touch(label, kind).catch((error) => {
      if (tap === 3) throw error;
      console.log(`Tap ${tap}: ${error.message.split('\n')[0]}`);
    });
    for (let i = 0; i < 12; i++) {
      await wait(500);
      if (await web(ready, value)) return tap;
    }
    console.log(`NO ANSWER to tap ${tap} on "${label}"`);
  }
  return 0;
}
const middle = (css) =>
  web((s) => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), css).then(() => wait(700));

const measure = () =>
  web(() => {
    const box = (e) => e && (({ top, bottom, left, right }) => ({ top, bottom, left, right }))(e.getBoundingClientRect());
    const v = visualViewport;
    return {
      inner: [innerWidth, innerHeight],
      seen: { top: v.offsetTop, height: v.height, scale: v.scale },
      wide: document.documentElement.scrollWidth - innerWidth,
      active: document.activeElement?.id,
      field: box(document.activeElement),
      bar: box(document.querySelector('.rob-now')),
      scroll: scrollY,
    };
  });

/** A new Mac is slow, and the first page can take a minute. */
async function untilReady() {
  for (let i = 0; i < 45; i++) {
    // Somebody new sees the welcome first. Everything but its own step looks around with the example.
    const isThere = await web(() => (document.querySelector('.rob-skip')?.click(), !!document.querySelector('#q-price') && !!document.querySelector('[role=slider]'))).catch(() => false);
    if (isThere) return wait(2_000);
    await wait(2_000);
  }
  throw new Error('the page does not open');
}
/** Safari shows a tip about its own menu over the page once, on every new phone. It stays until its cross is touched. */
async function closeTip() {
  const source = await phone.getPageSource();
  if (!source.includes('View Bookmarks')) return;
  const { width, height } = await phone.getWindowRect();
  await phone.execute('mobile: tap', { x: width * 0.914, y: height * 0.734 });
  await wait(1_500);
  console.log('The tip of Safari is', (await phone.getPageSource()).includes('View Bookmarks') ? 'still there' : 'gone');
}

/** A phone that has just started can lose the first address it gets. Then it gets it again, and the report says so. */
async function open(way, search) {
  for (let turn = 1; ; turn++) {
    await toPage();
    await phone.url(`${address}${way}${search}`).catch((error) => console.log('NO ANSWER', error.message.split('\n')[0]));
    try {
      return await findTab(way, search);
    } catch (error) {
      console.log(`NO ANSWER to address ${turn}: ${error.message}. Open: ${JSON.stringify(await tabs())}`);
      if (turn === 3) throw error;
    }
  }
}

async function use(name, way, dark) {
  round = name;
  execFileSync('xcrun', ['simctl', 'ui', device, 'appearance', dark ? 'dark' : 'light']);
  tab = null;
  await open(way, '');
  await untilReady();
  // Every round starts from the example, not from what the round before left behind.
  await web(() => localStorage.clear());
  await open(way, `?${Date.now()}`);
  await untilReady();
  await closeTip();
  await phone.execute('mobile: tap', { x: 3, y: 60 }).catch(() => {});
  // The first screen, the list of all cities, and a city chosen there with a finger.
  await step('welcome', async () => {
    await web(() => localStorage.clear());
    await open(way, `?${Date.now()}`);
    for (let i = 0; i < 30 && !(await web(() => !!document.querySelector('#w-place')).catch(() => false)); i++) await wait(1_000);
    const first = await web(() => ({
      wide: document.documentElement.scrollWidth - innerWidth,
      tell: document.querySelector('.rob-tell').getBoundingClientRect().bottom,
      inner: innerHeight,
      buttons: [...document.querySelectorAll('.rob-welcome form button')].map((e) => e.textContent.trim()),
    }));
    must(first.wide <= 0, `the welcome is ${first.wide} too wide`);
    await picture('welcome-first');
    const chosen = await web(() => document.querySelector('#w-place option').textContent.trim());
    await touch(chosen).catch((error) => console.log(`${round} list of places: ${error.message}`));
    await wait(1_500);
    await picture('welcome-places');
    await web(() => document.activeElement?.blur());
    await phone.execute('mobile: tap', { x: 3, y: 90 }).catch(() => {});
    await wait(1_000);
    await web(() => [...document.querySelectorAll('.rob-welcome form button')].at(-1).scrollIntoView({ block: 'center', behavior: 'instant' })); // on a small phone it is under Safari's own bar
    await wait(900);
    must(await touchUntil(() => !!document.querySelector('li button'), first.buttons.at(-1), 'Button'), 'the list of cities does not open');
    await wait(1_000);
    await picture('cities');
    const list = await web(() => ({
      wide: document.documentElement.scrollWidth - innerWidth,
      rows: document.querySelectorAll('li button').length,
      second: document.querySelectorAll('li .rob-name b')[1].textContent.trim(),
    }));
    must(list.wide <= 0 && list.rows === 18, `the list: ${JSON.stringify(list)}`);
    await web(() => document.querySelectorAll('li button')[1].scrollIntoView({ block: 'center', behavior: 'instant' }));
    await wait(700);
    must(await touchUntil(() => !!document.querySelector('#q-place'), list.second, 'Button'), `${list.second} does not open`);
    await wait(3_000);
    const after = await web(() => {
      const place = document.querySelector('#q-place');
      return { place: place.selectedOptions[0].textContent.trim(), scroll: scrollY, title: document.querySelector('h1').textContent };
    });
    must(after.place === list.second && after.scroll < 5, `it opens ${JSON.stringify(after)}`);
    await picture('city-opened');
    await web(() => localStorage.clear());
    await open(way, `?${Date.now()}`);
    await untilReady();
    return { first, list, after };
  });
  const words = await web(() => {
    const text = (e) => e?.textContent.trim().replace(/\s+/g, ' ');
    return {
      title: text(document.querySelector('h1')),
      price: text(document.querySelector('label[for=q-price]')),
      see: text(document.querySelector('.rob-now a')),
      tabs: [...document.querySelectorAll('[role=tab]')].map(text),
      chart: document.querySelector('[role=slider]')?.getAttribute('aria-label'),
      pdf: text([...document.querySelectorAll('button')].find((b) => /PDF/.test(b.textContent))),
    };
  });
  console.log(name, JSON.stringify(words));

  await step('top', async () => {
    const m = await measure();
    must(m.wide <= 0, `the page is ${m.wide} too wide`);
    return m;
  });
  // The answer stands first, then the home with its price and rent. All other questions come last, and the bar leads there and back.
  await step('answer-first', async () => {
    const text = (id) => web((i) => document.querySelector(i)?.textContent.trim().replace(/\s+/g, ' '), id);
    const begin = await web(() => {
      const at = (css) => Math.round(document.querySelector(css).getBoundingClientRect().bottom);
      return {
        wide: document.documentElement.scrollWidth - innerWidth,
        inner: innerHeight,
        answer: at('header .rob-odds'),
        place: at('#k-place'),
        price: at('#k-price'),
        bar: Math.round(document.querySelector('.rob-now').getBoundingClientRect().top),
      };
    });
    must(begin.wide <= 0, `the page is ${begin.wide} too wide`);
    must(begin.answer < begin.bar, `the answer is under the bar: ${JSON.stringify(begin)}`);
    await picture('answer-first-top');

    const down = await text('.rob-now a');
    const isDown = () => Math.abs(document.getElementById('answers').getBoundingClientRect().top) < 150;
    must(await touchUntil(isDown, down, 'Link'), 'the bar does not lead to the questions');
    await wait(1_200);
    await picture('answer-first-questions');
    const up = await text('.rob-now a');
    must(up !== down, `the bar still says ${up}`);
    must(await touchUntil(() => scrollY < 60, up, 'Link'), 'the bar does not lead back to the answer');
    await wait(1_200);

    // A new price, typed under the answer with the number pad.
    const title = await web(() => document.querySelector('.rob-odds').textContent);
    await middle('#k-price');
    const old = await web(() => document.querySelector('#k-price').value);
    // The same way as in the step "keyboard", which works: by its name, and the phone is asked for the keyboard before the page is.
    for (let tap = 0; tap < 2 && !(await phone.isKeyboardShown()); tap++) {
      await touch(words.price, 'TextField');
      for (let i = 0; i < 6 && !(await phone.isKeyboardShown()); i++) await wait(1_000);
    }
    must(await phone.isKeyboardShown(), 'no keyboard');
    await wait(1_500);
    const active = await web(() => document.activeElement.id);
    await picture('answer-first-keyboard');
    must(active === 'k-price', `a tap on the price goes to "${active}"`);
    for (const key of '700000') await touch(key, 'Key');
    await wait(800);
    await web(() => document.activeElement.blur());
    await wait(2_500);
    const typed = await web(() => [document.querySelector('#k-price').value, document.querySelector('#q-price').value]);
    must(typed.every((one) => one.replace(/\D/g, '') === '700000'), `the two boxes say ${typed}, before ${old}`);
    must((await web(() => document.querySelector('.rob-odds').textContent)) !== title, 'the answer does not change');

    // The two bars grow year by year when the button is pressed.
    await middle('.rob-foot button');
    await wait(11_000); // they play once by themselves
    const end = await text('.rob-foot p');
    const play = await text('.rob-foot button');
    await touch(play, 'Button');
    await wait(1_500);
    const during = await text('.rob-foot p');
    await picture('answer-first-playing');
    await wait(11_000);
    const again = await text('.rob-foot p');
    must(during !== end && again === end, `playing: ${JSON.stringify([end, during, again])}`);
    const wide = await web(() => document.documentElement.scrollWidth - innerWidth);
    must(wide <= 0, `the page is ${wide} too wide at the end`);
    return { begin, typed, during, end };
  });
  // The film starts by itself when it comes into sight, runs once from the first day to the last, and stays there.
  await step('film-starts', async () => {
    const before = await web(now);
    must(before.year === before.stay, `it stands at year ${before.year} before anybody sees it`);
    await web(record);
    await web(() => document.querySelector('.rob-stage').scrollIntoView({ block: 'center', behavior: 'instant' }));
    await wait(9_000); // no pictures yet: they slow the phone down
    const seen = await web(summary);
    const after = await web(now);
    const { years } = seen;
    const report = JSON.stringify({ seen, after });
    must(seen.frames > 0, `it does not start: ${report}`);
    must(years[0] === before.stay && years[1] <= 1, `it does not start at the beginning: ${report}`);
    must(years.slice(2).every((year, i) => year > years[i + 1]), `it goes back or starts twice: ${report}`);
    must(seen.last === before.stay && !seen.shrinks, `it does not grow to its end: ${report}`);
    must(seen.frames > 40, `it jumps instead of moving: ${report}`);
    must(after.button === before.button && after.says === before.says, `it ends somewhere else: ${report}`);
    must(after.wide <= 0, `the page is ${after.wide} too wide`);
    return seen;
  });
  // Only when the film alone is tested: four fresh openings, to see how often it does not start, and whether a small move helps.
  if (only.split(' ').includes('film')) {
    await step('film-again', async () => {
      const all = [];
      for (let i = 0; i < 4; i++) {
        await open(way, `?${Date.now()}`);
        await untilReady();
        await web(record);
        await web(() => document.querySelector('.rob-stage').scrollIntoView({ block: 'center', behavior: 'instant' }));
        await wait(9_000);
        const { frames, looks, told } = await web(summary);
        const one = { frames, looks, told };
        if (!frames) {
          await web(() => scrollBy(0, 20));
          await wait(3_000);
          one.afterMove = (await web(summary)).frames;
        }
        console.log(`${round} opening ${i + 1}: ${JSON.stringify(one)}`);
        all.push(one);
      }
      must(all.every((one) => one.frames > 0), `it did not start every time: ${JSON.stringify(all)}`);
      return all;
    });
  }
  // A finger starts it again, stops it on the way, and lets it go on from there.
  await step('film-button', async () => {
    await middle('.rob-film .rob-controls'); // on a small phone the bar at the bottom covered them
    for (let k = 0, last = ''; k < 15; k++) {
      const { year, button } = await web(now); // it starts by itself when it comes into sight
      if (last === `${year} ${button}`) break;
      last = `${year} ${button}`;
      await wait(1_500);
    }
    const rest = await web(now);
    const { x, y, width, height } = await touch(rest.button, 'Button');
    const press = () => phone.execute('mobile: tap', { x: x + width / 2, y: y + height / 2 });
    let stopped = null;
    // What reaches the page: a tap the phone loses is the phone's fault, a tap the page does not answer is the page's.
    await web(() => {
      window.robTaps = [];
      const note = (e) => window.robTaps.push([e.type, Math.round(performance.now()), e.target.textContent.trim().slice(0, 8)]);
      for (const kind of ['touchstart', 'touchend', 'touchcancel', 'click']) document.addEventListener(kind, note, { capture: true, passive: true });
    });
    // One tap right after the start: on a slow Mac two taps can be more than 5 seconds apart, and by then the film is over.
    for (let i = 0; i < 6 && !stopped; i++) {
      for (let k = 0; k < 10 && (await web(now)).button !== rest.button; k++) await wait(1_000);
      await web(() => document.querySelector('.rob-film .rob-controls button').click()); // started without a finger
      await press();
      const here = await web(now);
      const taps = await web(() => window.robTaps.splice(0));
      console.log(`${round} two taps: ${JSON.stringify([here.year, here.button, taps])}`);
      if (here.button === rest.button && here.year < here.stay) stopped = here;
    }
    must(stopped, 'a finger cannot stop it on its way');
    await wait(1_500);
    const still = await web(now);
    must(still.year === stopped.year && still.says === stopped.says, `it goes on after Stop: ${JSON.stringify([stopped, still])}`);
    await picture('film-stopped');
    await web(record);
    await press();
    await wait(9_000);
    const seen = await web(summary);
    const report = JSON.stringify([stopped, seen]);
    must(seen.years[0] === stopped.year && seen.last === stopped.stay && !seen.shrinks, `it does not go on from there: ${report}`);
    await press();
    for (let i = 1; i <= 4; i++) await picture(`film-runs-${i}`);
    await wait(6_000);
    return { stopped, seen };
  });
  // The line under it follows a finger to any year, and the page stays where it is.
  await step('film-line', async () => {
    await middle('.rob-film .rob-controls');
    const before = await web(now);
    const name = await web(() => document.querySelector('label[for=film]').textContent.trim().slice(0, 12)); // its value may follow
    let place = null;
    for (const one of await phone.$$(`-ios predicate string:type == 'XCUIElementTypeSlider'`).getElements()) {
      if (!String(await one.getAttribute('label')).startsWith(name)) continue;
      const rect = await phone.getElementRect(one.elementId);
      if (rect.width > 60 && rect.y > 0 && rect.y < (await phone.getWindowRect()).height) place = rect;
    }
    must(place, `the line "${name}" cannot be found`);
    const y = place.y + place.height / 2;
    const at = (share) => place.x + 12 + share * (place.width - 24);
    await phone.execute('mobile: dragFromToForDuration', { duration: 0.3, fromX: at(1), fromY: y, toX: at(0.4), toY: y });
    await wait(1_500);
    const after = await web(now);
    const report = JSON.stringify([before, after, place]);
    must(Math.abs(after.year - 0.4 * after.stay) <= 1, `the year does not follow the finger: ${report}`);
    must(after.says !== before.says, `the sentence does not follow: ${report}`);
    must(Math.abs(after.page - before.page) < 5, `the page moves while dragging: ${report}`);
    return after;
  });
  // A city brings its typical home, and "Elsewhere" brings the estimate back.
  await step('city', async () => {
    const go = async (city) => {
      await web((name) => {
        const place = document.querySelector('#q-place');
        place.value = [...place.options].find((o) => o.textContent.trim() === name).value;
        place.dispatchEvent(new Event('change', { bubbles: true }));
      }, city);
      await wait(2_500);
      return web(() => ['price', 'down', 'rent'].map((name) => document.querySelector(`#q-${name}`).value.replace(/\D/g, '')).join());
    };
    const first = await web(() => document.querySelector('#q-place').selectedOptions[0].textContent.trim());
    const london = await go('London');
    await picture('london');
    must(london === '464000,92800,2410', `London has ${london}`);
    const back = await go(first);
    must(back === '480000,96000,2250', `the estimate is ${back}`);
    return { london, back };
  });
  await step('keyboard', async () => {
    await middle('#q-price');
    await touch(words.price, 'TextField');
    for (let i = 0; i < 4 && !(await phone.isKeyboardShown()); i++) await wait(1_000);
    // On a new phone the very first touch only closes a tip of Safari. The French round, which comes later, gets no second touch.
    if (name === 'english-light' && !(await phone.isKeyboardShown())) {
      console.log('The first touch did not open the keyboard. Trying once more.');
      await touch(words.price, 'TextField');
    }
    for (let i = 0; i < 6 && !(await phone.isKeyboardShown()); i++) await wait(1_000);
    must(await phone.isKeyboardShown(), 'no keyboard');
    await wait(1_000);
    const m = await measure();
    must(m.active === 'q-price', `selected: ${m.active}`);
    must(Math.abs(m.seen.scale - 1) < 0.01, `the page zooms to ${m.seen.scale}`);
    must(m.field.top >= m.seen.top - 1 && m.field.bottom <= m.seen.top + m.seen.height + 1, `the field is hidden: ${JSON.stringify(m)}`);
    must(m.bar.top >= m.field.bottom || m.bar.bottom <= m.field.top, `the bar covers the field: ${JSON.stringify(m)}`);
    return m;
  });
  await step('typed', async () => {
    for (const key of '950000') await touch(key, 'Key');
    await wait(800);
    const value = await web(() => document.querySelector('#q-price').value);
    must(value.replace(/\D/g, '') === '950000', `the field says ${value}`);
    return value;
  });
  await step('keyboard-closed', async () => {
    await web(() => document.activeElement.blur());
    await wait(1_500);
    const now = await web(() => [document.querySelector('h1').textContent, document.querySelector('#q-price').value]);
    must(now[0] !== words.title, 'the answer does not change');
    return now;
  });
  await step('down-follows', async () => {
    const down = await web(() => document.querySelector('#q-down').value);
    must(down.replace(/\D/g, '') === '190000', `20% of $950,000 is not ${down}`);
    return down;
  });
  // A small down payment, a condo, another price and back again: 20% and every result must be the same as before.
  await step('there-and-back', async () => {
    const press = async (css, which) => {
      await web((s, n) => [...document.querySelectorAll(s)].at(n).click(), css, which);
      await wait(1_500);
    };
    const price = async (amount) => {
      await web((v) => {
        const field = document.querySelector('#q-price');
        field.focus();
        field.value = v;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
        field.blur();
      }, amount);
      await wait(1_500);
    };
    const read = () =>
      web(() => [document.querySelector('h1').textContent.trim(), ...['price', 'down', 'rent'].map((n) => document.querySelector(`#q-${n}`).value), document.querySelector('.rob-sweet')?.textContent.trim()]);
    await wait(2_000);
    const before = await read();
    await press('.rob-ask .rob-row button', 1); // Condo
    await price('500000');
    await press('.rob-downs button', 0);
    const away = await read();
    await press('.rob-ask .rob-row button', 0); // House
    await price('950000');
    await press('.rob-downs button', -1);
    await wait(2_000);
    const after = await read();
    must(away[2].replace(/\D/g, '') === '25000', `the least of $500,000 is not ${away[2]}`);
    must(JSON.stringify(after) === JSON.stringify(before), `before ${before}, after ${after}`);
    return { away, after };
  });
  // The page says at which rent the other side wins. Typed in, it must.
  await step('promise', async () => {
    const rent = async (amount) => {
      await web((v) => {
        const field = document.querySelector('#q-rent');
        field.focus();
        field.value = v;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
        field.blur();
      }, amount);
      await wait(3_000);
    };
    // The title of the tips names the side that is behind.
    const read = () =>
      web(() => [
        document.querySelector('.rob-tips h2').textContent.trim(),
        document.querySelector('#s-rent-text').textContent.trim(),
        document.querySelector('#q-rent').value,
      ]);
    const before = await read();
    const said = before[1].replace(/\D/g, '');
    must(said.length >= 3, `no rent is named: ${before[1]}`);
    await rent(said);
    const other = await read();
    await rent(before[2].replace(/\D/g, ''));
    const after = await read();
    must(other[0] !== before[0], `${before[1]}, but typed in the same side wins`);
    must(JSON.stringify(after) === JSON.stringify(before), `before ${before}, after ${after}`);
    return { before, other };
  });
  // A slip of the finger in one box bothers only that box, an amount in words is understood, and a save tells what was typed.
  await step('typing', async () => {
    const price = async (amount) => {
      await web((v) => {
        const field = document.querySelector('#q-price');
        field.focus();
        field.value = v;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
        field.blur();
      }, amount);
      await wait(2_000);
    };
    const complaints = () => web(() => [...document.querySelectorAll('.rob-problem')].map((x) => x.id));
    const before = await web(() => document.querySelector('#q-price').value);
    await price('-750000');
    const wrong = await complaints();
    await price('1.2 million');
    const read = await web(() => document.querySelector('#q-price').value);
    const left = await complaints();
    await price(before.replace(/\D/g, ''));
    const saved = await web(() => JSON.parse(localStorage.getItem('rent-or-buy')).own);
    must(JSON.stringify(wrong) === '["q-price-problem"]', `these complain: ${wrong}`);
    must(read.replace(/\D/g, '') === '1200000' && !left.length, `read as ${read}, ${left}`);
    must(Array.isArray(saved) && !saved.length, `saved as typed: ${saved}`);
    return { wrong, read, saved };
  });
  // The assumptions are behind one line, which opens with a finger.
  await step('assumptions', async () => {
    const title = await web(() => {
      const fold = document.querySelector('.rob-ask details');
      fold.scrollIntoView({ block: 'center', behavior: 'instant' });
      return fold.querySelector('summary span').firstChild.textContent.trim();
    });
    await wait(900);
    await touchUntil(() => document.querySelector('.rob-ask details').open, title);
    await wait(1_000);
    const m = await web(() => [
      document.querySelector('.rob-ask details').open,
      document.querySelector('#q-home_growth_pct').getBoundingClientRect().height,
      document.documentElement.scrollWidth - innerWidth,
    ]);
    must(m[0] && m[1] > 20, `it does not open with a finger: ${m}`);
    must(m[2] <= 0, `${m[2]} too wide`);
    return m;
  });
  await step('date', async () => {
    await web(() => {
      document.querySelectorAll('details').forEach((d) => (d.open = true));
    });
    await wait(1_000);
    await web(() => {
      const isNew = [...document.querySelectorAll('label:has(input[type=checkbox])')]
        .find((e) => /new|neu(f|ve)/i.test(e.textContent))?.querySelector('input');
      if (isNew && !isNew.checked) isNew.click();
    });
    await wait(800);
    const there = await web(() => {
      const date = document.querySelector('input[type=date]');
      date?.scrollIntoView({ block: 'center' });
      const label = date && document.querySelector(`label[for="${date.id}"]`)?.textContent.trim();
      return date ? [date.id, date.value, label, date.scrollWidth, date.clientWidth] : null;
    });
    must(there, 'the date cannot be found');
    await wait(800);
    const [, , label] = there;
    await touch(label);
    await wait(1_500);
    return there;
  });
  await phone.execute('mobile: tap', { x: 5, y: 120 }).catch(() => {});
  await wait(800);
  // Not a citizen: the page changes "First-time buyer" along, and gives an answer instead of an error. The way back too.
  await step('not-a-citizen', async () => {
    const boxes = (press) => {
      const box = (words) => [...document.querySelectorAll('label')].find((e) => words.test(e.textContent))?.querySelector('input');
      const abroad = box(/citizen|citoyen/i);
      if (press) abroad.scrollIntoView({ block: 'center', behavior: 'instant' });
      if (press) abroad.click();
      return [abroad.checked, box(/First-time buyer|Premier achat/).checked, document.querySelectorAll('.rob-problem').length];
    };
    const tick = async (press) => {
      if (press) await web(boxes, true);
      await wait(1_200);
      return web(boxes, false);
    };
    const before = await tick(false);
    const abroad = await tick(true);
    must(abroad[0] && !abroad[1] && !abroad[2], `ticked: ${abroad}`);
    const back = await tick(true);
    must(String(back) === String(before), `back again: ${back}, before ${before}`);
    return { before, abroad, back };
  });
  await step('see-result', async () => {
    await web(() => {
      document.activeElement.blur();
      document.querySelector('#q-price').scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    await wait(1_200);
    const link = await web(() => document.querySelector('.rob-now a').textContent.trim());
    await touchUntil(() => Math.abs(document.getElementById('result').getBoundingClientRect().top) < 150, link, 'Link');
    await wait(1_000);
    const top = await web(() => document.getElementById('result').getBoundingClientRect().top);
    must(Math.abs(top) < 150, `the result is at ${top}`);
    return top;
  });
  await step('chart', async () => {
    await middle('[role=slider]');
    const before = await web(() => [document.querySelector('.rob-read').textContent, scrollY]);
    const rect = await web(() => {
      const { left, top, width, height } = document.querySelector('[role=slider]').getBoundingClientRect();
      return { left, top, width, height };
    });
    const thing = await phone.$(`-ios predicate string:label == '${words.chart.replaceAll("'", "\\'")}'`);
    const place = await phone.getElementRect(thing.elementId);
    const y = place.y + place.height / 2;
    await phone.execute('mobile: dragFromToForDuration', {
      duration: 0.2, fromX: place.x + place.width * 0.5, fromY: y, toX: place.x + place.width * 0.75, toY: y,
    });
    await wait(800);
    const after = await web(() => [document.querySelector('.rob-read').textContent, scrollY]);
    must(after[0] !== before[0], 'dragging along the chart reads nothing');
    must(Math.abs(after[1] - before[1]) < 5, 'the page moves while dragging along the chart');
    return { said: after[0], rect, place };
  });
  // What it takes for the other side to win: the line follows the finger, and so does the answer.
  await step('tipping-point', async () => {
    await middle('#s-home_growth_pct');
    const look = () => web(() => {
      const line = document.querySelector('#s-home_growth_pct');
      return { share: (line.value - line.min) / (line.max - line.min), value: line.value, field: document.querySelector('#q-home_growth_pct').value, page: scrollY };
    });
    const before = await look();
    // Several lines look alike, and Safari's own bars move them. So it is the one with this name.
    const named = (name) => String(name).startsWith('Home price growth') || String(name).startsWith('Hausse du prix');
    let place = null;
    for (const one of await phone.$$(`-ios predicate string:type == 'XCUIElementTypeSlider'`).getElements()) {
      const rect = await phone.getElementRect(one.elementId);
      const name = await one.getAttribute('label');
      if (rect.width > 100 && named(name) && (!place || rect.y > 0)) place = { ...rect, name };
    }
    must(place, 'the line cannot be found');
    const thumb = 24;
    const at = (share) => place.x + thumb / 2 + share * (place.width - thumb);
    const y = place.y + place.height / 2;
    await phone.execute('mobile: dragFromToForDuration', { duration: 0.3, fromX: at(before.share), fromY: y, toX: at(before.share + 0.25), toY: y });
    await wait(2_000);
    const after = await look();
    must(Number(after.value) > Number(before.value) + 1, `the line does not move: ${JSON.stringify([before, after, place])}`);
    must(after.field !== before.field, 'the answer does not follow');
    must(Math.abs(after.page - before.page) < 60, 'the page moves while dragging');
    return { before, after };
  });
  // A finger that only scrolls the page may start on a line, also right on its handle. No answer may change.
  await step('scroll-over-line', async () => {
    const answers = () => web(() => [...document.querySelectorAll('.rob-ask input')].map((e) => [e.id, e.value].join()).join(';'));
    const seen = [];
    for (const share of [null, 0.8]) {
      await middle('#s-home_growth_pct');
      const line = await web(() => {
        const e = document.querySelector('#s-home_growth_pct');
        return { share: (e.value - e.min) / (e.max - e.min), page: scrollY };
      });
      const named = (name) => String(name).startsWith('Home price growth') || String(name).startsWith('Hausse du prix');
      let place = null;
      for (const one of await phone.$$(`-ios predicate string:type == 'XCUIElementTypeSlider'`).getElements()) {
        const rect = await phone.getElementRect(one.elementId);
        if (rect.width > 100 && rect.y > 0 && named(await one.getAttribute('label'))) place = rect;
      }
      must(place, 'the line cannot be found');
      const before = await answers();
      const x = place.x + 12 + (share ?? line.share) * (place.width - 24);
      const y = place.y + place.height / 2;
      await phone.execute('mobile: dragFromToForDuration', { duration: 0.05, fromX: x, fromY: y, toX: x, toY: y - 160 });
      await wait(2_000);
      const moved = Math.abs((await web(() => scrollY)) - line.page);
      seen.push({ at: share ?? 'handle', moved });
      must((await answers()) === before, `scrolling changed an answer: ${JSON.stringify(seen)}`);
    }
    return seen;
  });
  for (const [i, tab] of words.tabs.entries())
    await step(`tab-${i + 1}`, async () => {
      await web(() => document.querySelector('[role=tablist]').scrollIntoView({ behavior: 'instant' }));
      await wait(700);
      await touchUntil((i) => document.querySelectorAll('[role=tab]')[i].ariaSelected === 'true', tab, undefined, i);
      await wait(700);
      const m = await web(() => [
        document.querySelector('[role=tab][aria-selected=true]').textContent.trim(),
        document.documentElement.scrollWidth - innerWidth,
      ]);
      must(m[0] === tab, `opens ${m[0]}`);
      must(m[1] <= 0, `${m[1]} too wide`);
      return m;
    });
  // Slid with a finger, the wide table shows what is to the right, and the year stays where it is.
  await step('table', async () => {
    await middle('.rob-scroll tbody tr');
    const look = () => web(() => {
      const table = [...document.querySelectorAll('.rob-scroll')].find((e) => e.checkVisibility?.() ?? e.offsetParent);
      const [year, buy] = table.querySelectorAll('thead th');
      return { moved: table.scrollLeft, year: year.getBoundingClientRect().left, name: buy.textContent.trim(), page: scrollY };
    });
    const before = await look();
    const thing = await phone.$(`-ios predicate string:label == '${before.name.replaceAll("'", "\\'")}'`);
    const place = await phone.getElementRect(thing.elementId);
    const y = place.y + place.height * 2.5;
    const fromX = place.x + place.width + 90;
    await phone.execute('mobile: dragFromToForDuration', { duration: 0.1, fromX, fromY: y, toX: fromX - 180, toY: y });
    await wait(1_500);
    const after = await look();
    must(after.moved > before.moved + 40, `the table does not slide: ${JSON.stringify([before, after, place])}`);
    must(Math.abs(after.year - before.year) < 2, `the year slides away: ${JSON.stringify([before, after])}`);
    return { before, after };
  });
  // In the chart of every year, the break-even label stays off the amounts, and a line behind it stops at its edge.
  await step('year-chart', async () => {
    await web(() => document.querySelector('#tab-summary').click());
    await wait(1_000);
    await web(() => document.querySelectorAll('.rob-views .rob-row button')[1].click()); // what you have
    await wait(1_000);
    await middle('svg .rob-halo');
    const look = await web(() => {
      const label = [...document.querySelectorAll('svg .rob-halo')].find((e) => e.getBoundingClientRect().width);
      const [box, axis] = [label, label.closest('svg').querySelector('line')].map((e) => e.getBoundingClientRect());
      return { words: label.textContent.trim(), left: box.left, axis: axis.left, edge: parseFloat(getComputedStyle(label).strokeWidth) };
    });
    must(look.left >= look.axis - 1 && look.edge >= 8, `the label is in the way: ${JSON.stringify(look)}`);
    return look;
  });
  // The question for people who own already opens with a finger, and fits.
  await step('owner', async () => {
    await web(() => document.querySelector('#tab-what_if').click());
    await wait(1_000);
    const title = await web(() => {
      const fold = [...document.querySelectorAll('details.rob-fold')].find((f) => /Already own|Déjà propri/.test(f.textContent));
      fold.scrollIntoView({ block: 'center', behavior: 'instant' });
      fold.dataset.test = 'owner';
      return fold.querySelector('h2').textContent.trim();
    });
    await wait(900);
    await touchUntil(() => document.querySelector('details[data-test=owner]').open, title);
    await wait(1_200);
    const m = await web(() => {
      const fold = document.querySelector('details[data-test=owner]');
      return { open: fold.open, bars: fold.querySelectorAll('.rob-case').length, wide: document.documentElement.scrollWidth - innerWidth };
    });
    must(m.open, 'it does not open with a finger');
    must(m.bars >= 3 && m.wide <= 0, JSON.stringify(m));
    return m;
  });
  await step('down-payment', async () => {
    await web(() => document.querySelector('#tab-summary').click());
    await wait(1_000);
    const m = await web(() => {
      const least = document.querySelector('.rob-downs button');
      least.click();
      const part = [...document.querySelectorAll('.rob-asked > details')].find((f) => /best way to buy|meilleure façon d.acheter/.test(f.querySelector('h2')?.textContent));
      part.open = true;
      part.scrollIntoView({ behavior: 'instant' });
      return [least.getAttribute('aria-pressed') === 'true', part.querySelectorAll('li').length, document.documentElement.scrollWidth - innerWidth];
    });
    await wait(1_500);
    must(m[1] >= 3, `the down payments do not show: ${m}`);
    must(m[2] <= 0, `${m[2]} too wide`);
    return m;
  });
  await step('swipe-down', async () => {
    await phone.execute('mobile: swipe', { direction: 'up' });
    await wait(1_500);
    const m = await measure();
    must(Math.abs(m.bar.bottom - m.inner[1]) < 2, `the bar floats: ${JSON.stringify(m)}`);
    return m;
  });
  // The moon or the sun at the top changes the look, and touching it again brings the old one back.
  await step('look-button', async () => {
    await web(() => scrollTo({ top: 0, behavior: 'instant' }));
    await wait(900);
    const now = () => web(() => [
      getComputedStyle(document.body).backgroundColor,
      document.querySelector('header button[aria-label]').getAttribute('aria-label'),
    ]);
    const before = await now();
    await touch(before[1], 'Button');
    await wait(1_200);
    const after = await now();
    await picture('look-changed');
    must(after[0] !== before[0], `nothing changes: ${JSON.stringify([before, after])}`);
    await touch(after[1], 'Button');
    await wait(1_200);
    const back = await now();
    must(back[0] === before[0], `it does not go back: ${JSON.stringify([before, back])}`);
    return { before, after };
  });
  // The island has only an estimate, so a price and a rent are entered there.
  await step('charlottetown', async () => {
    await web(() => {
      const place = document.querySelector('#q-place');
      place.value = [...place.options].find((o) => o.textContent.trim() === 'Charlottetown').value;
      place.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await wait(900);
    await web(() => {
      for (const [box, amount] of [['#q-price', '371400'], ['#q-down', '74280'], ['#q-rent', '1973']]) {
        const input = document.querySelector(box);
        input.value = amount;
        for (const event of ['input', 'change', 'blur']) input.dispatchEvent(new Event(event, { bubbles: true }));
      }
    });
    await wait(2_500);
    await picture('charlottetown');
    const m = await web(() => [
      document.querySelector('#q-price').value,
      document.querySelector('header, .rob-top, main').parentElement.textContent.match(/371.400/g)?.length ?? 0,
      document.querySelector('h1').textContent.trim(),
      document.documentElement.scrollWidth - innerWidth,
    ]);
    must(m[0].replace(/\D/g, '') === '371400', `the price is ${m[0]}`);
    must(m[1] >= 1, `the headline is about another home: ${m}`);
    must(m[3] <= 0, `${m[3]} too wide`);
    return m;
  });
  // A link from somebody else shows their answers, and one touch brings the own ones back. Half a link says so.
  await step('link', async () => {
    const price = () => web(() => document.querySelector('#q-price').value.replace(/\D/g, ''));
    const mine = await price();
    await web((hash) => (location.hash = hash), LINK);
    await wait(3_000);
    const theirs = await price();
    must(theirs === '500000', `the link shows ${theirs}`);
    const back = await web(() => {
      const button = document.querySelector('.rob-kept button');
      button?.scrollIntoView({ block: 'center', behavior: 'instant' });
      return button?.textContent.trim();
    });
    must(back, 'the own answers are not kept');
    await wait(900);
    await picture('link-kept');
    const wide = await web(() => document.documentElement.scrollWidth - innerWidth);
    must(wide <= 0, `${wide} too wide`);
    must(await touchUntil(() => !document.querySelector('.rob-kept'), back, 'Button'), 'the button does not answer');
    const again = await price();
    must(again === mine, `their own price was ${mine} and is ${again}`);
    await web((hash) => (location.hash = hash), LINK.slice(0, 40));
    await wait(1_500);
    const broken = await web(() => document.querySelector('.rob-kept')?.textContent.trim());
    must(broken, 'half a link says nothing');
    must((await price()) === mine, 'half a link changes the answers');
    return { mine, theirs, back, broken };
  });
  // Whoever enters their cash reads that closing costs come on top. The down payment stays.
  await step('cash', async () => {
    const enter = async (amount) => {
      await web((v) => {
        const field = document.querySelector('#q-cash');
        field.focus();
        field.value = v;
        for (const event of ['input', 'change']) field.dispatchEvent(new Event(event, { bubbles: true }));
        field.blur();
      }, amount);
      await wait(2_500);
      return web(() => [document.querySelector('#q-down').value, document.querySelector('.rob-ask').textContent.match(/(Closing costs of about|Les frais d'achat d'environ)[^.]*\./)?.[0]]);
    };
    const [before] = await enter('');
    const [down, line] = await enter('90000');
    await middle('#q-cash');
    await picture('closing-costs');
    must(line, 'no word on closing costs');
    must(!(await web(() => document.querySelector('.rob-kept'))), 'half a link is still mentioned after a change');
    must(down === before, `the down payment was ${before} and is ${down}`);
    await enter('');
    return { down, line };
  });
  await step('pdf', async () => {
    await web(() => [...document.querySelectorAll('button')].find((b) => /PDF/.test(b.textContent)).scrollIntoView({ block: 'center', behavior: 'instant' }));
    await wait(900);
    await touch(words.pdf, 'Button');
    await wait(5_000);
    let source = await phone.getPageSource();
    const read = (text) => [...text.matchAll(/<XCUIElementType(?:Button|Alert|StaticText)[^>]*? label="([^"]{1,80})"[^>]*visible="true"/g)].map((m) => m[1]);
    const names = read(source);
    const asked = names.find((n) => /^(Download|Télécharger)$/.test(n));
    if (asked) {
      await picture('pdf-asked');
      await touch(asked, 'Button');
      await wait(4_000);
    }
    const pages = await phone.getContexts().then((all) => JSON.stringify(all));
    const left = await web(() => [location.href, document.contentType, !!document.querySelector('h1'), history.length]);
    console.log('after the PDF', pages, JSON.stringify(left), JSON.stringify(names.slice(0, 40)));
    await picture('pdf-after');
    must(left[2], `the app is gone, the page shows ${left[1]}`);
    const menu = /(rent-or-buy|louer-ou-acheter), PDF|PDF Document|Markup/; // it opens slowly on a busy Mac
    for (let i = 0; i < 5 && !menu.test(source); i++) {
      await wait(3_000);
      source = await phone.getPageSource();
    }
    must(menu.test(source), 'no menu to save the file');
    for (const close of await phone.$$(`-ios predicate string:label == 'Close' AND type == 'XCUIElementTypeButton'`).getElements()) {
      const { x, y, width, height } = await phone.getElementRect(close.elementId);
      if (width > 1 && y > 100) await phone.execute('mobile: tap', { x: x + width / 2, y: y + height / 2 });
    }
    await wait(1_500);
    return { asked, pdf: names.filter((n) => /pdf|download/i.test(n)).slice(0, 8) };
  });
}

try {
  await use('english-light', '/', false);
  // The menu that saves the PDF stays open over the page, so the second round gets a Safari of its own.
  await phone.execute('mobile: terminateApp', { bundleId: 'com.apple.mobilesafari' }).catch(() => {});
  await phone.reloadSession();
  await use('french-dark', '/fr/', true);
} catch (error) {
  found.push(`stopped: ${error.message.split('\n')[0]}`);
  await picture('stopped').catch(() => {});
}
await phone.deleteSession().catch(() => {});
writeFileSync(`${folder}/problems.txt`, found.join('\n') || 'No problems');
console.log(found.length ? `${found.length} PROBLEMS\n${found.join('\n')}` : 'NO PROBLEMS');
process.exitCode = found.length ? 1 : 0;
