// First screen: the question, the team walks together, the answer.
// scene.js calls step() on every frame and places the picture; this file owns the two clocks (intro and walk),
// the headline lines and the one-scroll trigger.
window.hitlGather = (() => {
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const layer = $(".gather");
  const stage = $(".stage");
  const foot = $(".hero-foot");
  const plate = $(".gather-plate");
  const set = $(".gather-set");
  const startImage = $(".gather-start");
  const endImage = $(".gather-end");
  const canvas = $(".gather-film");
  const film = canvas.getContext("2d");
  const question = $$(".question .m > i");
  const answer = $(".answer");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  const COUNT = 60;
  const WALK = { from: .12, length: 1.6 };   // seconds on the walk timeline
  const END = 2.65;
  const walkEnd = WALK.from + WALK.length;
  // Seconds. The logo settles first (CSS), then the headline, the people rise from below, the bottom row closes.
  const INTRO = { lines: [.3, .42], line: .75, people: .5, rise: 1.5, foot: 1 };
  const introEnd = INTRO.lines[1] + INTRO.line;

  const clamp = value => Math.min(1, Math.max(0, value));
  const out = value => 1 - (1 - clamp(value)) ** 4;
  const into = value => clamp(value) ** 3;
  const smooth = value => (value = clamp(value)) < .5 ? 4 * value ** 3 : 1 - (2 - 2 * value) ** 3 / 2;

  const api = { wake() {}, step, place, dim, release, get walk() { return clamp((u - WALK.from) / WALK.length); }, get distance() { return stage.clientHeight * .9; } };
  let intro = 0;       // headline clock
  let people = 0;      // people clock, waits for the picture
  let ready = false;   // the first picture is decoded
  let u = 0;           // walk clock: 0 = apart, END = together
  let goal = 0;
  let last = 0;
  let shown = -1;
  let settledAt = -1e4;
  let started = false;

  const frames = new window.FrameSequence({
    count: COUNT, behind: 8, ahead: 28, every: 6,   // only the part of the walk that comes next stays decoded
    src: i => "assets/gather/f" + String(i).padStart(2, "0") + ".avif",
    onload: () => api.wake()
  });

  // The two o's of "loop" as one infinity ribbon, matched to Instrument Serif's x-height and contrast.
  (() => {
    const C = { x: 408, y: -250, a: 352, b: 255, thick: 86, thin: 22 };
    const strip = (t0, t1, grow = 0) => {
      const left = [], right = [], n = 120;
      for (let i = 0; i <= n; i++) {
        const t = t0 + (t1 - t0) * i / n;
        const x = C.x + C.a * Math.sin(t), y = C.y - C.b * Math.sin(2 * t);
        let dx = C.a * Math.cos(t), dy = -2 * C.b * Math.cos(2 * t);
        const k = Math.hypot(dx, dy);
        dx /= k; dy /= k;
        const w = (C.thin + (C.thick - C.thin) * Math.abs(dy) ** 3.4) / 2 + grow;
        left.push([x - dy * w, y + dx * w]);
        right.unshift([x + dy * w, y - dx * w]);
      }
      return "M" + left.concat(right).map(p => p.map(v => v.toFixed(1)).join()).join("L") + "Z";
    };
    const q = Math.PI / 2;
    $("#loop-over").setAttribute("d", strip(-q - .02, q + .02));
    $("#loop-under").setAttribute("d", strip(q - .02, 3 * q + .02));
    $("#loop-gap").setAttribute("d", strip(-.3, .3, 18));
  })();

  function shift(element, y) {
    element.style.transform = y ? "translateY(" + y + "%)" : "";
    element.style.visibility = Math.abs(y) >= 120 ? "hidden" : "visible";
  }

  function draw() {
    const wanted = Math.round(clamp((u - WALK.from) / WALK.length) * (COUNT - 1));
    if (frames.center >= 0) frames.seek(wanted);
    const k = frames.nearest(wanted);
    if (k >= 0 && k !== shown) {
      film.drawImage(frames.bitmaps[k], 0, 0, canvas.width, canvas.height);
      shown = k;
    }
    // Sharp still → film on the first step, film → sharp still as they stop. Never fully 0: the browser keeps the picture decoded.
    const filmReady = k >= 0;
    startImage.style.opacity = filmReady ? Math.max(.001, 1 - clamp((u - WALK.from) / .07)) : 1 - clamp(u / walkEnd);
    endImage.style.opacity = filmReady ? Math.max(.001, clamp((u - walkEnd + .06) / .2)) : clamp(u / walkEnd);

    question.forEach((line, i) => shift(line, u > 0
      ? -120 * into((u - [0, .16][i]) / .34)
      : 120 * (1 - out((intro - INTRO.lines[i]) / INTRO.line))));
    answer.querySelectorAll(".m").forEach(m => shift(m.firstElementChild, 120 * (1 - out((u - m.dataset.in) / .55))));
    // "We are." stands alone in the centre, then moves aside for the rest of its line.
    const [a, b] = answer.querySelector(".ln").children;
    const aside = (b.offsetLeft + b.offsetWidth - a.offsetLeft - a.offsetWidth) / 2;
    a.style.transform = "translateX(" + aside * (1 - smooth((u - b.dataset.in + .34) / .5)) + "px)";
  }

  // Returns true while something still moves.
  function step(now) {
    if (!started) return false;
    const dt = Math.min(50, Math.max(0, now - last)) / 1000;
    last = now;
    const hurry = goal ? 4 : 1;   // the visitor already scrolls: finish the entrance quickly
    if (reduced.matches) {
      intro = people = 99;
      u = goal;
    } else {
      intro += dt * hurry;
      if (ready && intro >= INTRO.people) people += dt * hurry;
      const late = scrollY > api.distance + 8 ? 3 : 1;
      if (people >= INTRO.rise * .6) u = goal > u ? Math.min(goal, u + dt * late) : Math.max(goal, u - dt * 1.35);
    }
    if (u >= END) { if (settledAt < 0) settledAt = now; }
    else settledAt = -1;
    if (people >= INTRO.foot) foot.classList.add("is-in");
    draw();
    return intro < introEnd || people < INTRO.rise || u !== goal || u >= END && now - settledAt < 350;
  }

  // unit: CSS pixels per pixel of the 1920 × 1080 picture; x, y: its top left corner when the team stands together.
  function place(x, y, unit, width, height) {
    const rise = 1 - out(people / INTRO.rise);
    // Standing apart they need more room than a narrow screen has: start smaller, come closer while walking.
    const room = Math.min(1, 1.12 * width / (1382 * unit));
    const near = room + (1 - room) * smooth(api.walk);
    const zoom = near * (1 + .07 * rise);
    const bottom = y + 1080 * unit;
    const size = unit * zoom;
    const center = x + 960 * unit;
    set.style.transform = "translate3d(" + (center - 960 * size) + "px," + (bottom - 1080 * size + height * .1 * rise) + "px,0) scale(" + size + ")";
    layer.style.setProperty("--dark", (1 - smooth(people / INTRO.rise / .75)).toFixed(3));
    plate.style.transform = "translate3d(calc(-50% + " + (center - width / 2).toFixed(2) + "px),0,0) scale(" + Math.min(1, 1200 * unit * near / height) + ")";   // the studio keeps the scale of the people's picture
  }

  // How much of this layer covers the light scene; wanted: 1 = all of it.
  function dim(wanted, now, gone) {
    const settle = settledAt < 0 ? 1 : 1 - clamp((now - settledAt) / 300);
    const cover = reduced.matches ? wanted : Math.max(wanted, settle);
    layer.style.opacity = Math.max(.001, cover);
    layer.style.visibility = gone && cover < .01 ? "hidden" : "";
    return cover;
  }

  function release(gone) {
    if (gone && frames.center >= 0) { frames.release(); shown = -1; }
    else if (gone === false && frames.center < 0 && ready) {
      if (u >= END) [frames.behind, frames.ahead] = [28, 8];
      frames.seek(Math.round(api.walk * (COUNT - 1)));
    }
  }

  // ---------- one scroll plays the walk, the opposite scroll plays it back ----------
  let lastWheel = -1e4;
  let turn = scrollY > 4 ? scrollY : 0;   // furthest point since the direction changed
  function head(to) {
    goal = to;
    [frames.behind, frames.ahead] = to ? [8, 28] : [28, 8];
    const lenis = window.hitlLenis;
    // The page travels with the walk, so one turn of the wheel is enough. Touch, keys and the scrollbar stay native.
    if (lenis && !reduced.matches && performance.now() - lastWheel < 600) {
      const y = to ? Math.ceil(api.distance) : 0;
      if (to ? scrollY < y : scrollY > y) lenis.scrollTo(y, { duration: to ? 2.3 : 1.7, lock: true, force: true });
    }
    api.wake();
  }
  function onScroll() {
    const y = scrollY;
    if (!goal) {
      turn = Math.min(turn, y);   // only a move down starts the walk, not the way back to the top
      if (y - turn > 4) { turn = y; head(END); }
      return;
    }
    turn = Math.max(turn, y);
    if (y < api.distance - 4 && (turn - y > 24 || y <= 4)) { turn = y; head(0); }
  }
  addEventListener("wheel", () => { lastWheel = performance.now(); }, { passive: true, capture: true });
  addEventListener("scroll", onScroll, { passive: true });

  if (scrollY > 4) {   // reload in the middle of the page
    goal = u = END;
    intro = people = 99;
  }
  const picture = u ? endImage : startImage;
  Promise.race([
    Promise.allSettled([picture.decode(), plate.decode()]),
    new Promise(done => setTimeout(done, 4000))
  ]).then(() => {
    ready = true;
    frames.seek(0);
    api.wake();
  });
  Promise.race([document.fonts.ready, new Promise(done => setTimeout(done, 1500))]).then(() => {
    started = true;
    last = performance.now();
    api.wake();
  });
  return api;
})();
