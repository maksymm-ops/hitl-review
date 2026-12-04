(() => {
  // Scroll behaviour after the opening scene (scene.js still owns the hero).
  // One rAF-throttled pass per scroll frame reads a few rects and writes CSS variables and
  // state classes; the layouts and transitions themselves live in page.css.

  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const wide = matchMedia("(min-width: 861px)");
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const lerp = (from, to, t) => from + (to - from) * t;
  const smooth = t => t * t * (3 - 2 * t);
  const span = (value, from, to) => clamp((value - from) / (to - from)); // 0 → 1 between two marks

  let vw = innerWidth;
  let vh = innerHeight;
  let pinned = false;

  // ---------- smooth scrolling ----------
  const lenis = window.Lenis ? new window.Lenis({ autoRaf: true, lerp: .1 }) : null;
  window.hitlLenis = lenis;   // gather.js moves the page along with the walk

  function scrollToY(y) {
    if (lenis) lenis.scrollTo(y);
    else scrollTo({ top: y, behavior: reduced.matches ? "auto" : "smooth" });
  }

  // ---------- elements ----------
  const track = $(".scroll-track");
  const nav = $("#site-nav");
  const act = $(".act");
  const actPin = $(".act-pin");
  const steps = $$("[data-step]");
  const stations = $$(".loop-station");
  let stepActive = -1;
  let actLive = null;
  // Scroll distances are measured in viewport heights from the start of the pinned scene.
  const ACT = {
    closeFrom: .25, closeTo: .95,   // the paper closes into the circle
    liveFrom: 1.06
  };
  // Where each step moves in; between these marks it stands still. The first one always completes forward.
  const STEPS = [[1, 1.42, 0], [1.8, 2.4, 1], [2.8, 3.4, 1]];
  const flow = { at: null, ahead: true, scroll: 0, moved: 0, time: 0 };
  const fly = $(".loop-fly");
  const flyContext = fly.getContext("2d");

  // The steps are driven by the scroll itself: the faster the wheel, the faster they pass.
  // When the scroll stops halfway, the step finishes its move the same way, so nothing is left cut in two.
  function followScroll(s, now) {
    const dt = Math.min(50, now - flow.time) / 1000;
    flow.time = now;
    if (s !== flow.scroll) {
      flow.ahead = s > flow.scroll;
      flow.scroll = s;
      flow.moved = now;
    }
    const move = STEPS.find(([from, to]) => s > from && s < to);
    const resting = now - flow.moved > 180;
    let target = s;
    if (flow.at === null || Math.abs(flow.at - s) > 1.2) flow.at = s;        // arriving from far away: no catching up
    else if (resting && move) {
      const done = (s - move[0]) / (move[1] - move[0]);
      target = move[!move[2] || done > (flow.ahead ? .12 : .88) ? 1 : 0];
    } else if (!resting) target = flow.ahead ? Math.max(s, flow.at) : Math.min(s, flow.at);   // never against the wheel
    flow.at += (target - flow.at) * (1 - Math.exp(-dt * (resting ? 5 : 16)));
    if (Math.abs(target - flow.at) < .0004) flow.at = target;
    if (flow.at !== target || (move && !resting)) requestUpdate();
    return flow.at;
  }

  function updateAct(now) {
    if (!pinned) return;
    const rect = act.getBoundingClientRect();
    if (rect.top > vh || rect.bottom < 0) return;
    const s = clamp(-rect.top, 0, rect.height - vh) / vh;
    const at = followScroll(s, now);
    window.hitlDevice?.update(at);
    const r0 = Math.min(vh * .28, vw * .2);
    const full = Math.hypot(vw, vh) / 2 + 2;
    const style = actPin.style;

    style.setProperty("--iris", lerp(full, r0, smooth(span(s, ACT.closeFrom, ACT.closeTo))).toFixed(1) + "px");
    style.setProperty("--paper-o", (1 - smooth(span(s, .95, 1.1))).toFixed(3));
    style.setProperty("--say-o", (1 - smooth(span(s, .9, 1.05))).toFixed(3));
    style.setProperty("--ui-o", smooth(span(s, 1, 1.15)).toFixed(3));
    style.setProperty("--ring-o", smooth(span(s, .92, 1.02)).toFixed(3));

    // 0 → 1 while a step comes in; the loop goes one third of the orbit with each change.
    const passed = STEPS.map(([from, to]) => smooth(span(at, from, to)));
    const turn = passed[1] + passed[2];
    style.setProperty("--fly", (turn * 120).toFixed(2) + "deg");
    style.setProperty("--arc", (turn * 120).toFixed(2));
    style.setProperty("--fly-o", smooth(span(s, 1, 1.12)).toFixed(3));

    steps.forEach((step, index) => {
      const p = (index + 1 < steps.length ? passed[index + 1] : 0) - (1 - passed[index]);   // -1 waiting, 0 in place, 1 gone
      step.style.setProperty("--p", p.toFixed(4));
      step.style.setProperty("--near", clamp(1 - Math.abs(p) * 2.1).toFixed(3));
      step.classList.toggle("is-shown", Math.abs(p) < .999);
    });

    const live = s >= ACT.liveFrom;
    if (live !== actLive) {
      actLive = live;
      act.classList.toggle("is-live", live);
    }
    const active = (passed[1] >= .5) + (passed[2] >= .5);
    if (active !== stepActive) {
      stepActive = active;
      steps.forEach((step, index) => step.classList.toggle("is-active", index === active));
      stations.forEach((station, index) => station.classList.toggle("is-on", index <= active));
    }
  }

  // The same small sun that carries the light around the team (orb.js).
  window.hitlOrb(flyContext, fly.width / 2, fly.height / 2, fly.width * .1);

  // The short text on the right starts level with the "Focus" row on the left.
  function levelSteps() {
    for (const step of steps) {
      const spec = $(".spec", step), text = $(".step-text", step), row = $("dt", spec);
      text.style.top = "";
      if (!pinned) continue;
      const line = element => parseFloat(getComputedStyle(element).lineHeight);
      const rowTop = spec.offsetTop + row.offsetTop - (row.offsetParent === spec ? 0 : spec.offsetTop);
      text.style.top = Math.round(rowTop + (line(row) - line(text)) / 2) + "px";
    }
  }

  // ---------- in-page links ----------
  for (const link of $$('a[href^="#"]')) {
    link.addEventListener("click", event => {
      const hash = link.getAttribute("href");
      let y = 0;
      if (link.dataset.jump !== "top") {
        const target = $(hash);
        if (!target) return;
        y = target.getBoundingClientRect().top + scrollY;
        // inside the pinned act these are moments, not places
        if (pinned && hash === "#how-it-works") y += vh * 1.6;
        if (pinned && hash === "#problem") y += vh * .4;
      }
      event.preventDefault();
      scrollToY(Math.round(y));
    });
  }

  // ---------- frame loop ----------
  let queued = 0;

  function update(now) {
    queued = 0;
    updateAct(now);
    nav.classList.toggle("is-visible", track.getBoundingClientRect().bottom < vh * 1.45);
  }

  function requestUpdate() {
    if (!queued) queued = requestAnimationFrame(update);
  }

  function measure() {
    vw = innerWidth;
    vh = innerHeight;
    const next = wide.matches && !reduced.matches && vh >= 560;
    if (next !== pinned) {
      pinned = next;
      root.classList.toggle("is-pinned", pinned);
      stepActive = -1;
      actLive = null;
      if (!pinned) {
        act.classList.remove("is-live");
        flow.at = null;
        for (const name of ["--iris", "--paper-o", "--say-o", "--ui-o", "--ring-o", "--fly", "--arc", "--fly-o"]) {
          actPin.style.removeProperty(name);
        }
      }
    }
    levelSteps();
    requestUpdate();
  }

  addEventListener("scroll", requestUpdate, { passive: true });
  addEventListener("resize", measure, { passive: true });
  addEventListener("load", measure);
  reduced.addEventListener("change", measure);
  document.fonts?.ready.then(measure);
  measure();
})();

// Headlines marked data-lines rise line by line out of a mask, like the first screen; anything marked data-reveal
// eases in the first time it enters the screen. data-after="id" waits for the lines of that headline.
(() => {
  const texts = [...document.querySelectorAll("[data-lines]")];
  const items = [...document.querySelectorAll("[data-reveal]")];
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    [...texts, ...items].forEach(item => item.classList.add("is-in"));
    return;
  }

  // Lines are taken from the browser's own wrapping, and taken again when the width changes.
  const plain = new Map(texts.map(text => [text, text.textContent.trim()]));
  function split(text) {
    if (!text.offsetParent) return;               // the light copy is not shown on small screens
    const words = plain.get(text).split(" ");
    text.classList.remove("is-split");
    text.replaceChildren(...words.flatMap((word, index) => {
      const piece = document.createElement("span");
      piece.textContent = word;
      return index ? [" ", piece] : [piece];
    }));
    const lines = [];
    let top = null;
    [...text.children].forEach((piece, index) => {
      if (top === null || Math.abs(piece.offsetTop - top) > 4) {
        lines.push([]);
        top = piece.offsetTop;
      }
      lines.at(-1).push(words[index]);
    });
    text.replaceChildren(...lines.flatMap((line, index) => {
      const mask = document.createElement("span");
      const inner = document.createElement("span");
      mask.className = "line";
      mask.style.setProperty("--i", index);
      inner.textContent = line.join(" ");
      mask.append(inner);
      return index ? [" ", mask] : [mask];
    }));
    text.classList.add("is-split");
  }
  let width = innerWidth;
  const splitAll = () => texts.forEach(split);
  addEventListener("resize", () => {
    if (innerWidth === width) return;
    width = innerWidth;
    splitAll();
  }, { passive: true });

  // On wide screens the second section waits, pinned, under the paper that covers the studio: its text comes in
  // on the spot and leaves again on the way back. scene.js reports how far the paper is (0 → 1).
  const brief = document.querySelector(".brief");
  const briefItems = [...brief.querySelectorAll("[data-lines], [data-reveal]")];
  const held = target => brief.contains(target) && document.documentElement.classList.contains("is-pinned");
  let briefOn = false;
  window.hitlPaper = fade => {
    brief.classList.toggle("is-paper", fade >= .999);
    const on = fade > (briefOn ? .75 : .93);
    if (on === briefOn) return;
    briefOn = on;
    brief.classList.toggle("is-on", on);
    if (document.documentElement.classList.contains("is-pinned")) briefItems.forEach(item => item.classList.toggle("is-in", on));
  };

  const shownAt = {};
  const watcher = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || held(target)) continue;
      const { after } = target.dataset;
      if (after) {
        const own = parseFloat(target.style.getPropertyValue("--d")) || 0;
        const passed = (performance.now() - (shownAt[after] ?? performance.now())) / 1000;
        target.style.setProperty("--d", Math.max(own - passed, own - .45, 0).toFixed(2) + "s");
      }
      if (target.id) shownAt[target.id] = performance.now();
      target.classList.add("is-in");
      watcher.unobserve(target);
    }
  }, { threshold: .12, rootMargin: "0px 0px -4% 0px" });
  (document.fonts?.ready ?? Promise.resolve()).then(() => {
    splitAll();
    [...texts, ...items].forEach(item => watcher.observe(item));
  });
})();
