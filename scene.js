(() => {
  const track = document.querySelector(".scroll-track");
  const stage = document.querySelector(".stage");
  const canvas = document.querySelector("#scene");
  const view = canvas.getContext("2d");
  const heroCopy = document.querySelector(".hero-copy");
  const gather = window.hitlGather;
  const opening = document.querySelector(".opening");
  const humans = document.querySelector(".humans");
  // Each name follows the light: it passes Tom first, then Kimberly, then John (angles of the ribbon tip).
  const credits = [...document.querySelectorAll(".credit")].map((element, index) =>
    ({ element, from: [3.75, 3.25, 2.75][index], to: [4.8, 4.3, 3.8][index] }));
  const overheadShot = document.querySelector(".overhead-shot");
  const overheadImage = overheadShot.querySelector("img");
  const riseCanvas = document.querySelector(".studio-rise");
  const riseView = riseCanvas.getContext("2d");
  // The same frame, tiny and stretched past its edges: the studio goes on around the footage when the camera is far away.
  const riseRoom = document.querySelector(".studio-room");
  const roomView = riseRoom.getContext("2d");
  const dip = document.querySelector(".studio-dip");
  // The first frame is the centered 2400 × 1350 crop at y=146 of the 2560 × 1920 portrait.
  const riseCrop = { top: 146 / 1920, width: 2400 / 1920, height: 1350 / 1920 };
  const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  // Five exposures of one portrait: the back light never changes, the front light is added person by person.
  // at: ribbon tip angle, so every face lights up as the light passes it (right → front → left).
  const lightFrames = [
    { at: 1.1, file: "01-back.avif" },
    { at: 2, file: "02-side.avif" },
    { at: 2.95, file: "03-quarter.avif" },
    { at: 4.3, file: "04-front.avif" },
    // Registered in-betweens carry the photographed edges into the camera-rise pose.
    { at: 5.19, file: "04-shift-1.avif", priority: "low" },
    { at: 6.08, file: "04-shift-2.avif", priority: "low" },
    { at: 6.97, file: "04-shift-3.avif", priority: "low" },
    { at: 7.86, file: "06-top-clean.webp", priority: "low" }
  ].map(frame => {
    const image = new Image();
    if (frame.priority) image.fetchPriority = frame.priority;
    // Decoded once, off the main thread; drawing an <img> would decode it inside a scroll frame.
    image.addEventListener("load", () => createImageBitmap(image, matchMedia("(max-width: 700px)").matches ? { resizeWidth: 1440, resizeQuality: "high" } : undefined)
      .catch(() => image).then(picture => { frame.picture = picture; requestRender(); }));
    image.src = "assets/lighting-" + frame.file;
    return frame;
  });

  const photoLayer = document.createElement("canvas");
  const photo = photoLayer.getContext("2d");
  const ribbonLayer = document.createElement("canvas");
  const ribbon = ribbonLayer.getContext("2d");
  ribbonLayer.className = "light-stream";
  ribbonLayer.setAttribute("aria-hidden", "true");
  canvas.after(ribbonLayer);
  const layers = [canvas, photoLayer, ribbonLayer];
  const camera = { x: 0, y: 0, targetX: 0, targetY: 0, lastFrame: 0 };
  const orbit = { length: 2.55, turn: Math.PI * 2 };
  // Scroll progress → ribbon tip angle. The pass in front of the cast (π/2 to 3π/2) gets the most scroll.
  const tipPath = [[.05, 0], [.2, Math.PI * .5], [.62, Math.PI * 1.5], [.86, orbit.turn + orbit.length]];
  // The team cut out of the studio plates (.tmp/codex-light/plates.py): the light passes behind it.
  const castMask = new Image();
  castMask.src = "assets/team-mask.webp";
  castMask.addEventListener("load", requestRender);

  const PULL = .2;   // how much smaller the group gets on top of the footage
  let width = 0;
  let height = 0;
  let density = 1;
  let pending = 0;
  let riseForPass = null;
  let riseShown = -1;
  let film = 0, filmTime = 0;   // the footage follows the scroll with a little weight
  const footage = window.hitlRise;
  const rise = new window.FrameSequence({
    count: footage.count, file: footage.file, behind: 10, ahead: 22, every: 36, onload: requestRender
  });

  function clamp(value, min = 0, max = 1) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(start, end, fraction) {
    return start + (end - start) * fraction;
  }

  function ease(start, end, value) {
    const t = clamp((value - start) / (end - start));
    return t * t * (3 - 2 * t);
  }

  function ribbonTip(progress) {
    if (progress <= tipPath[0][0]) return 0;
    const next = tipPath.findIndex(([at]) => at > progress);
    if (next < 0) return tipPath.at(-1)[1];
    // Monotone cubic: the light changes speed between the marks without a visible kick.
    const slope = i => (tipPath[i + 1][1] - tipPath[i][1]) / (tipPath[i + 1][0] - tipPath[i][0]);
    const tangent = i => i === 0 || i === tipPath.length - 1 ? 0 : 2 / (1 / slope(i - 1) + 1 / slope(i));
    const [x0, y0] = tipPath[next - 1];
    const [x1, y1] = tipPath[next];
    const h = x1 - x0;
    const t = (progress - x0) / h;
    return (2 * t ** 3 - 3 * t ** 2 + 1) * y0 + (t ** 3 - 2 * t ** 2 + t) * h * tangent(next - 1)
      + (3 * t ** 2 - 2 * t ** 3) * y1 + (t ** 3 - t ** 2) * h * tangent(next);
  }

  function paintBackdrop(offsetX, offsetY) {
    const wall = view.createLinearGradient(0, 0, 0, height * .2);   // darkens like the top of the first screen, so the studio has no band above it
    wall.addColorStop(0, "#141415");
    wall.addColorStop(1, "#0f0c0f");
    view.fillStyle = wall;
    view.fillRect(0, 0, width, height);
    const x = width * .91 + offsetX;
    const y = height * 1.08 + offsetY;
    const radius = Math.max(width * .72, height * .55);
    const spill = view.createRadialGradient(x, y, 0, x, y, radius);
    spill.addColorStop(0, "#700a366b");
    spill.addColorStop(.42, "#700a3625");
    spill.addColorStop(1, "#700a3600");
    view.fillStyle = spill;
    view.fillRect(0, 0, width, height);
  }

  function drawStudioFrame(photo, image, x, y, photoWidth, photoHeight) {
    const sample = 54;
    if (x > 0) {
      photo.save();
      photo.translate(x + 1, y);
      photo.scale(-1, 1);
      photo.drawImage(image, 0, 0, sample, image.height, 0, 0, x + 1, photoHeight);
      photo.restore();
    }
    const right = width - x - photoWidth;
    if (right > 0) {
      photo.save();
      photo.translate(width, y);
      photo.scale(-1, 1);
      photo.drawImage(image, image.width - sample, 0, sample, image.height,
        0, 0, right + 1, photoHeight);
      photo.restore();
    }
    photo.drawImage(image, x, y, photoWidth, photoHeight);
  }

  // Where the 4:3 studio plates sit inside the 1920 × 1080 gathering picture (measured on both stills, .tmp/rise/align.py).
  const gatherFit = { x: 375, y: 347.5, height: 876.4 };

  function studioPlacement(zoom, mobile, offsetX, offsetY, ratio) {
    // At zoom 0 the cast stands exactly where the gathering ends (see gatherFit).
    const restHeight = mobile ? width * 1.045 : Math.min(height * .7303, width * .94);
    const photoHeight = mobile ? width * lerp(1.045, 1.42, zoom)
      : Math.min(height * lerp(.7303, 1.42, zoom), width * lerp(.94, 1.29, zoom));
    const photoWidth = photoHeight * ratio;
    const headY = lerp(height - .6648 * restHeight, height * (mobile ? .19 : .135), zoom);
    return {
      x: (width - photoWidth) / 2 + offsetX,
      y: headY - .171 * photoHeight + offsetY,
      width: photoWidth,
      height: photoHeight
    };
  }

  // Every exposure has the same viewpoint and the same fixed backlighting.
  function drawExposure(layer, available, exposure, { x, y, width: photoWidth, height: photoHeight }) {
    const lower = available.findLast(frame => frame.at <= exposure) ?? available[0];
    const upper = available.find(frame => frame.at > exposure) ?? lower;
    const mix = upper === lower ? 0 : clamp((exposure - lower.at) / (upper.at - lower.at));   // straight: no pause at each picture
    layer.clearRect(0, 0, width, height);
    drawStudioFrame(layer, lower.picture, x, y, photoWidth, photoHeight);
    if (mix > 0) {
      layer.globalAlpha = mix;
      drawStudioFrame(layer, upper.picture, x, y, photoWidth, photoHeight);
      layer.globalAlpha = 1;
    }
  }

  function paintPlate(zoom, tip, mobile, offsetX, offsetY, opacity) {
    const available = lightFrames.filter(frame => frame.picture);
    if (!available.length) return;

    const ratio = available[0].picture.width / available[0].picture.height;
    const placement = studioPlacement(zoom, mobile, offsetX, offsetY, ratio);
    const { y, height: photoHeight } = placement;
    const bottom = y + photoHeight;

    drawExposure(photo, available, tip, placement);

    // Extend the photographed wall across the viewport while leaving the cast at the intended scale.
    photo.globalCompositeOperation = "destination-in";
    const curtains = photo.createLinearGradient(0, y, 0, bottom);
    curtains.addColorStop(0, "#fff0");
    curtains.addColorStop(.135, "#fff");
    curtains.addColorStop(.84, "#fff");
    curtains.addColorStop(1, bottom < height + 8 ? "#fff0" : "#fff");
    photo.fillStyle = curtains;
    photo.fillRect(0, 0, width, height);
    photo.globalCompositeOperation = "source-over";

    view.save();
    view.globalAlpha = opacity;
    view.drawImage(photoLayer, 0, 0, photoLayer.width, photoLayer.height, 0, 0, width, height);
    view.restore();
    return placement;
  }

  function ribbonReach(plate) {
    return Math.min(width * .448, plate.width * .425);
  }

  // A twisted bundle: offset is the fibre's distance from the axis, radius its half-width.
  // The translucent outer passes feather the travelling highlight along the curved path.
  const filaments = [
    // Offset, radius, phase around the axis, colour, opacity.
    [0, 42, 0, "#abc9ff", .009], [0, 36, 0, "#abc9ff", .014],
    [0, 30, 0, "#bddaff", .020], [0, 25, 0, "#c8ddfa", .027],
    [0, 21, 0, "#dce6f2", .036], [0, 17, 0, "#ece9db", .052],
    [0, 13, 0, "#f2eccf", .072], [0, 9, 0, "#fff5db", .12],
    [.86, .65, .35, "#bcd2ff", .68], [.72, 1.1, 2.45, "#ccdeff", .75],
    [.97, .44, 3.40, "#ddecff", .65], [.60, 2.1, 4.65, "#f8eaca", .74],
    [.56, 1.55, .82, "#e1faff", .90], [.74, .65, 5.85, "#fff7e2", .81],
    [.40, 1.9, 3.32, "#faefce", .74], [.26, 2.8, 1.75, "#e1f4ff", .85],
    [.14, 2.2, 4.10, "#ffffff", 1], [.90, .44, 1.12, "#d6ebff", .63]
  ];

  function drawStreamArc(from, to, tip, plate, time, front) {
    if (to <= from) return;
    const reach = ribbonReach(plate);
    const slope = Math.min(plate.height * .1, height * .1);
    const rise = Math.min(plate.height * .078, height * .083);
    const scale = Math.min(1.16, Math.max(.43, width / 1440));
    const steps = Math.max(2, Math.ceil((to - from) * 40));
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const angle = lerp(from, to, i / steps);
      const sin = Math.sin(angle), cos = Math.cos(angle);
      const life = clamp(1 + (angle - tip) / orbit.length);
      const envelope = Math.sin(Math.PI * life) ** .68
        * ease(0, .13, angle) * (1 - ease(orbit.turn - .13, orbit.turn, angle));
      const tx = reach * cos, ty = slope * cos + rise * sin;
      const length = Math.hypot(tx, ty) || 1;
      const nx = -ty / length, ny = tx / length;
      const phase = life * 6.8 - time;
      const pulse = (.5 + .5 * Math.cos(phase)) ** 2;
      const depth = (1 - cos) / 2;
      const size = envelope * scale * (.42 + .97 * depth);
      const twist = life * 7.6 + angle * .42 - time * .46;
      const drift = size * (4 * Math.sin(twist) + 2 * Math.sin(phase * 1.5));
      points.push({
        x: plate.x + plate.width / 2 + reach * sin + nx * drift,
        y: plate.y + plate.height * .47 + slope * sin - rise * cos + ny * drift,
        nx, ny, size, twist, pulse
      });
    }
    ribbon.globalCompositeOperation = "lighter";
    for (const [offset, radius, phase, color, opacity] of filaments) {
      ribbon.fillStyle = color;
      ribbon.globalAlpha = opacity * (front ? 1 : .80);
      ribbon.beginPath();
      const reverse = [];
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const winding = p.twist + phase;
        const spread = 13 + 13 * p.pulse;
        const center = p.size * offset * spread * Math.sin(winding);
        const facing = offset ? .63 + .37 * Math.cos(winding) : 1;
        const half = p.size * radius * facing * (.48 + 1.08 * p.pulse);
        const x = p.x + p.nx * (center + half), y = p.y + p.ny * (center + half);
        if (i === 0) ribbon.moveTo(x, y);
        else ribbon.lineTo(x, y);
        reverse.push([p.x + p.nx * (center - half), p.y + p.ny * (center - half)]);
      }
      for (let i = reverse.length - 1; i >= 0; i--) ribbon.lineTo(...reverse[i]);
      ribbon.closePath();
      ribbon.fill();
    }
    ribbon.globalAlpha = 1;
    ribbon.globalCompositeOperation = "source-over";
  }

  function cutCast(layer, plate) {
    if (!castMask.naturalWidth) return;
    layer.save();
    layer.globalCompositeOperation = "destination-out";
    layer.drawImage(castMask, plate.x, plate.y, plate.width, plate.height);
    layer.restore();
  }

  let streamPlate = null, streamTip = 0, streamFrame = 0;
  function paintStream(now) {
    streamFrame = 0;
    ribbon.clearRect(0, 0, width, height);
    if (!streamPlate || document.hidden) return;
    const from = Math.max(0, streamTip - orbit.length);
    const to = Math.min(orbit.turn, streamTip);
    const side = Math.PI / 2;
    const time = now * .0024;
    drawStreamArc(from, Math.min(to, side), streamTip, streamPlate, time, false);
    drawStreamArc(Math.max(from, 3 * side), to, streamTip, streamPlate, time, false);
    if (from < side || to > 3 * side) cutCast(ribbon, streamPlate);
    drawStreamArc(Math.max(from, side), Math.min(to, 3 * side), streamTip, streamPlate, time, true);
    streamFrame = requestAnimationFrame(paintStream);
  }

  function updateStream(tip, plate) {
    const active = plate && tip > 0 && tip < orbit.turn + orbit.length;
    streamTip = tip;
    streamPlate = active ? plate : null;
    if (active && !streamFrame) streamFrame = requestAnimationFrame(paintStream);
    if (!active && streamFrame) {
      cancelAnimationFrame(streamFrame);
      streamFrame = 0;
      ribbon.clearRect(0, 0, width, height);
    }
  }

  function updateCamera(time, enabled) {
    if (!enabled) {
      camera.x = camera.y = camera.targetX = camera.targetY = camera.lastFrame = 0;
      return;
    }

    const dx = camera.targetX - camera.x;
    const dy = camera.targetY - camera.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < .05) {
      camera.x = camera.targetX;
      camera.y = camera.targetY;
      camera.lastFrame = 0;
      return;
    }

    // Match the smooth scroll damping over a 60 Hz frame, including on faster displays.
    const frame = 1000 / 60;
    const elapsed = camera.lastFrame ? Math.min(time - camera.lastFrame, frame * 2) : frame;
    const blend = 1 - Math.pow(.9, elapsed / frame);
    camera.x = lerp(camera.x, camera.targetX, blend);
    camera.y = lerp(camera.y, camera.targetY, blend);
    camera.lastFrame = time;
    requestRender();
  }

  function followScroll(target, time, snap) {
    const elapsed = filmTime ? Math.min(time - filmTime, 50) : 1000 / 60;
    film = snap ? target : lerp(film, target, 1 - Math.exp(-elapsed / 110));
    if (Math.abs(target - film) < .0002) film = target;
    filmTime = film === target ? 0 : time;
    if (filmTime) requestRender();
    return film;
  }

  // Draws the moment between two frames: both are first moved to the same camera position, so nothing doubles or steps.
  function drawFilm(index, part) {
    const put = (picture, step, alpha) => {
      const zoom = Math.exp((footage.zoom[index + 1] ?? 0) * step);
      const w = riseCanvas.width, h = riseCanvas.height;
      riseView.globalAlpha = alpha;
      riseView.drawImage(picture, w / 2 * (1 - zoom) + (footage.x[index + 1] ?? 0) * step,
        h / 2 * (1 - zoom) + (footage.y[index + 1] ?? 0) * step, w * zoom, h * zoom);
    };
    put(rise.bitmaps[index], part, 1);
    if (part > 0) put(rise.bitmaps[index + 1], part - 1, part);
    riseView.globalAlpha = 1;
  }

  function updateRise(progress, dissolve, reduced) {
    // Decode early, so even a quick scroll finds the frames ready; let go of them only back at the first screen.
    if (reduced || progress < .15) {
      if (rise.center >= 0 && (reduced || progress < .03)) rise.release();
      riseShown = -1;
      riseForPass = null;
      riseCanvas.style.opacity = riseRoom.style.opacity = 0;
      return false;
    }
    const playStart = .14;
    // The camera starts from rest: the first fifth of the way only gathers speed.
    const t = clamp((dissolve - playStart) / (1 - playStart)), soft = .2;
    const playhead = (footage.count - 1) * (t < soft ? t * t / (2 * soft) : t - soft / 2) / (1 - soft / 2);
    const index = Math.floor(playhead);
    if (index !== rise.center && rise.center >= 0) [rise.behind, rise.ahead] = index > rise.center ? [10, 22] : [22, 10];
    rise.seek(index);

    // Pick a visual for this scroll pass before the dissolve starts, even on a slow connection.
    if (dissolve === 0) riseForPass = null;
    else if (!riseForPass && (riseForPass === null || dissolve < .08)) riseForPass = Boolean(rise.bitmaps[0]);
    if (riseForPass === false || !rise.bitmaps[0]) {
      riseCanvas.style.opacity = riseRoom.style.opacity = 0;
      return false;
    }

    // A late decode must not move the camera past the requested frame and then back.
    // The canvas retains its pixels even when the previous bitmap has been released.
    const shown = Math.floor(riseShown);
    const step = Math.sign(index - shown);
    let next = index;
    while (next !== shown && !rise.bitmaps[next]) next -= step;
    if (rise.bitmaps[next]) {
      const part = next === index && rise.bitmaps[next + 1] ? playhead - next : 0;
      if (next + part !== riseShown) drawFilm(next, part);
      riseShown = next + part;
    }
    // Switch surfaces on the shared still, before either the footage or its crop starts moving.
    riseCanvas.style.opacity = dissolve >= .075 ? 1 : 0;
    riseRoom.style.opacity = ease(.15, .23, dissolve).toFixed(3);
    return true;
  }

  function positionRise(dissolve, mobile) {
    const portrait = studioPlacement(1, mobile, 0, 0, 4 / 3);
    const ratio = riseCrop.width / riseCrop.height;
    const departure = ease(.20, .93, dissolve);
    const narrow = width <= height;
    const endWidth = narrow ? width * 1.24 : Math.max(width, height * ratio);
    const startWidth = portrait.height * riseCrop.width;
    // The footage never grows; on top of its own retreat the whole picture keeps getting smaller.
    const baseWidth = lerp(startWidth, Math.min(startWidth, endWidth), departure);
    const filmWidth = baseWidth * (1 - PULL * ease(.16, 1.04, dissolve));
    const scale = filmWidth / riseCanvas.width;
    const baseTop = lerp(portrait.y + portrait.height * riseCrop.top,
      narrow ? .49 * height - endWidth / ratio / 2 : (height - baseWidth / ratio) / 2, departure);
    // Until the shoes are in the picture its lower edge stays down, later the group settles in the middle.
    const hold = lerp(1, .5, ease(.35, .9, dissolve));
    const left = (width - filmWidth) / 2;
    const top = baseTop + (baseWidth - filmWidth) / ratio * hold;
    riseCanvas.style.transform = "translate3d(" + left + "px," + top + "px,0) scale(" + scale + ")";
    // On tall screens the footage ends at the belts for a while: there it fades into the dark instead of going on below.
    const tall = width < height * 1.1;
    riseRoom.style.display = tall ? "none" : "";
    riseCanvas.style.setProperty("--rise-foot", tall ? "76%" : "94%");
    if (dissolve > .14 && !tall) paintRoom(left, top, filmWidth, filmWidth / ratio);
  }

  function paintRoom(left, top, filmWidth, filmHeight) {
    const w = riseRoom.width, h = riseRoom.height, kx = w / width, ky = h / height;
    const W = riseCanvas.width, H = riseCanvas.height, edge = 8;
    const x = [0, left * kx, (left + filmWidth) * kx, w], y = [0, top * ky, (top + filmHeight) * ky, h];
    const sx = [[0, edge], [0, W], [W - edge, edge]], sy = [[0, edge], [0, H], [H - edge, edge]];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      if (x[c + 1] <= x[c] || y[r + 1] <= y[r]) continue;
      roomView.drawImage(riseCanvas, sx[c][0], sy[r][0], sx[c][1], sy[r][1], x[c], y[r], x[c + 1] - x[c] + .5, y[r + 1] - y[r] + .5);
    }
  }

  function render(time) {
    pending = 0;
    if (!width || !height) return;
    const reduced = motionPreference.matches;
    const travel = track.offsetHeight - stage.offsetHeight;
    // Keep the studio reveal at 2.2 viewport heights and give the dissolve the rest of the track.
    const dissolveDistance = !reduced && track.classList.contains("has-curtain")
      ? Math.max(0, travel - gather.distance - height * 2.2)
      : 0;
    const distance = travel - gather.distance - dissolveDistance;
    const scrolled = -track.getBoundingClientRect().top - gather.distance;
    const realProgress = clamp(scrolled / Math.max(1, distance));
    const scrolledOut = dissolveDistance ? clamp((scrolled - distance) / dissolveDistance) : 0;
    const now = time || performance.now();
    const dissolve = followScroll(scrolledOut, now, reduced || scrolledOut === 1 || realProgress < .5);
    if (!reduced && (realProgress > 0 || gather.walk > 0)) footage.load();   // early: the first pack has to arrive before the rise
    if (gather.step(now)) requestRender();
    gather.release(realProgress > .4 || (realProgress < .25 ? false : null));   // free the walk once the faces are lit, decode it again on the way back
    const useRise = updateRise(realProgress, dissolve, reduced);
    const fade = useRise ? ease(.64, .98, scrolledOut) : ease(.28, .94, scrolledOut);
    stage.style.setProperty("--paper-fade", fade.toFixed(3));
    window.hitlPaper?.(fade);   // page.js: the next section starts on this paper
    updateCamera(time, !reduced && finePointer.matches && width > 700 && realProgress < .48);
    if (stage.getBoundingClientRect().bottom <= 0) {
      updateStream(0, null);
      return;
    }

    const progress = reduced ? (realProgress < .35 ? 0 : 1) : realProgress;
    const mobile = width <= 700;
    const lift = reduced ? 0 : -height * .46 * ease(0, .42, progress);
    const pullback = ease(0, .52, dissolve);
    const zoom = ease(.035, .86, progress) - (useRise ? 0 : pullback * .36);
    const parallax = 1 - ease(.08, .46, realProgress);
    const offsetX = camera.x * parallax;
    const cover = gather.dim(1 - ease(.005, .09, progress), now, dissolve > 0);
    const offsetY = camera.y * parallax * (1 - cover);   // the gathering stands on the lower edge, so it only moves sideways
    const titleX = offsetX * .34;
    const titleY = lift + offsetY * .39;
    const openingOpacity = 1 - ease(.09, .32, progress);
    const tip = ribbonTip(progress);
    // With footage the names leave as the lights go down; the dip hides the portrait-to-video handoff.
    const teamOpacity = ease(credits[2].from, credits[2].from + .3, tip) * (1 - (useRise ? ease(0, .14, dissolve) : ease(.04, .31, dissolve)));
    // Focus pull instead of a blackout: the faces soften and dim slowly while the lens starts to rise, then sharpen again.
    const soften = useRise ? ease(.02, .17, dissolve) * (1 - ease(.27, .5, dissolve)) : 0;
    dip.style.opacity = (.4 * soften).toFixed(3);
    const blur = soften > .01 ? "blur(" + (Math.min(5, width * .0035) * soften).toFixed(2) + "px)" : "";
    canvas.style.filter = riseCanvas.style.filter = blur;
    const overheadReady = overheadImage.complete && overheadImage.naturalWidth > 0;
    const portraitOpacity = (useRise ? 1 - ease(.15, .23, dissolve) : overheadReady ? 1 - ease(.08, .28, dissolve) : 1);
    const cutaway = !useRise && overheadReady ? ease(.22, .49, dissolve) : 0;

    heroCopy.style.transform = "translate3d(" + titleX + "px," + titleY + "px,0)";
    opening.style.opacity = openingOpacity;
    opening.classList.toggle("is-visible", openingOpacity > .015);
    humans.style.opacity = teamOpacity;
    humans.classList.toggle("is-visible", teamOpacity > .035);
    for (const { element, from, to } of credits) {
      const shown = ease(from, to, tip);
      element.style.opacity = shown.toFixed(3);
      element.style.transform = shown < 1 ? "translate3d(0," + (21 * (1 - shown)).toFixed(1) + "px,0)" : "";
    }
    const scrim = ease(.32, .68, progress) * (useRise ? 1 - ease(.1, .28, dissolve) : 1);
    stage.style.setProperty("--scrim-opacity", scrim);
    overheadShot.style.opacity = cutaway;
    overheadImage.style.transform = "scale(" + lerp(1.15, 1, pullback) + ")";
    if (useRise) positionRise(dissolve, mobile);

    paintBackdrop(offsetX * .42, offsetY * .42);
    const plate = portraitOpacity > 0 && cover < 1 ? paintPlate(zoom, tip, mobile, offsetX, offsetY, portraitOpacity) : null;
    updateStream(tip, reduced ? null : plate);
    if (cover > .001) {
      const rest = studioPlacement(zoom, mobile, offsetX, offsetY, 4 / 3);
      const unit = rest.height / gatherFit.height;
      gather.place(rest.x - gatherFit.x * unit, rest.y - gatherFit.y * unit, unit, width, height);
    }
  }

  function requestRender() {
    if (!pending) pending = requestAnimationFrame(render);
  }

  function steerCamera(event) {
    if (!finePointer.matches || motionPreference.matches || width <= 700 || event.pointerType !== "mouse") return;
    const bounds = stage.getBoundingClientRect();
    camera.targetX = clamp((event.clientX - bounds.left) / width * 2 - 1, -1, 1) * 13;
    camera.targetY = clamp((event.clientY - bounds.top) / height * 2 - 1, -1, 1) * 8;
    requestRender();
  }

  function resetCamera() {
    camera.targetX = camera.targetY = 0;
    requestRender();
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    density = Math.min(devicePixelRatio || 1, 1.65);
    for (const layer of layers) {
      const scale = layer === ribbonLayer ? Math.min(density, 1) : density;   // the glow is soft anyway
      layer.width = Math.round(width * scale);
      layer.height = Math.round(height * scale);
      layer.getContext("2d").setTransform(scale, 0, 0, scale, 0, 0);
    }
    requestRender();
  }

  window.addEventListener("scroll", requestRender, { passive: true });
  window.addEventListener("resize", resize, { passive: true });
  window.addEventListener("blur", resetCamera);
  stage.addEventListener("pointermove", steerCamera, { passive: true });
  stage.addEventListener("pointerleave", resetCamera);
  overheadImage.addEventListener("load", requestRender);
  finePointer.addEventListener("change", resetCamera);
  motionPreference.addEventListener("change", requestRender);
  document.addEventListener("visibilitychange", requestRender);
  gather.wake = requestRender;
  resize();
})();
