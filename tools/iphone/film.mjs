/** Watches the film "Watch your 10 years" from inside the page. Each function runs there, so it can use nothing from outside. */

/** Writes down every frame from now on: when it was, which year it shows and how tall both towers are. */
export function record() {
  const seen = (window.filmSeen = []);
  const turn = (window.filmTurn = (window.filmTurn ?? 0) + 1);
  // An eye of its own on the film: when it does not start, this says whether Safari ever told the page that it is in sight.
  window.filmEye?.disconnect();
  const told = (window.filmTold = []);
  window.filmEye = new IntersectionObserver((all) => all.forEach((e) => told.push(Math.round(e.intersectionRatio * 100) / 100)), { threshold: 0.6 });
  window.filmEye.observe(document.querySelector('.rob-stage').parentElement);
  const look = () => {
    if (window.filmTurn !== turn) return;
    const towers = [...document.querySelectorAll('.rob-has')].map((e) => e.getBoundingClientRect().height);
    seen.push([performance.now(), Number(document.querySelector('.rob-year b').textContent), ...towers]);
    requestAnimationFrame(look);
  };
  look();
}

/** What was seen since then. */
export function summary() {
  const seen = window.filmSeen;
  const moved = (one, i) => i > 0 && (one[1] !== seen[i - 1][1] || Math.abs(one[2] - seen[i - 1][2]) > 0.01);
  const moving = seen.filter(moved);
  const during = moving.length ? seen.filter((one) => one[0] >= moving[0][0] && one[0] <= moving.at(-1)[0]) : [];
  const gaps = during.slice(1).map((one, i) => one[0] - during[i][0]);
  return {
    years: seen.map((one) => one[1]).filter((year, i, all) => year !== all[i - 1]), // each time another one stood there
    last: seen.at(-1)[1],
    looks: seen.length, // frames that Safari drew at all
    told: window.filmTold,
    frames: moving.length, // in which something moved
    seconds: moving.length ? Math.round((moving.at(-1)[0] - moving[0][0]) / 100) / 10 : 0,
    slowest: Math.round(Math.max(0, ...gaps)), // milliseconds between two frames while it runs
    shrinks: during.slice(1).filter((one, i) => one[2] < during[i][2] - 0.5 || one[3] < during[i][3] - 0.5).length,
  };
}

/** What stands there now. */
export function now() {
  const line = document.querySelector('#film');
  return {
    year: Number(document.querySelector('.rob-year b').textContent),
    stay: Number(line.max),
    button: document.querySelector('.rob-film button').textContent.trim(),
    says: document.querySelector('#film-text').textContent.trim().replace(/\s+/g, ' '),
    page: scrollY,
    wide: document.documentElement.scrollWidth - innerWidth,
  };
}
