// The small sun that carries the light around the team and later travels along the orbit of the steps.
// Painted once into a sprite, so a frame costs one drawImage. hitlOrb(context, x, y, radius, heading): heading = where it flies, radians.
(() => {
  const SIZE = 384, R = SIZE / 3;      // the sprite is 1.5 radii around the centre
  const sprite = Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE });
  const c = sprite.getContext("2d");
  const blob = (x, y, r, stops) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(([at, color]) => g.addColorStop(at, color));
    c.fillStyle = g;
    c.fillRect(0, 0, SIZE, SIZE);
  };
  c.translate(SIZE / 2, SIZE / 2);
  c.translate(-SIZE / 2, -SIZE / 2);
  const m = SIZE / 2;
  // body: hot on the side it flies to, cooling into rose behind
  blob(m + R * .34, m - R * .06, R * 1.5, [[0, "#fffaf2"], [.2, "#ffeedd"], [.42, "#ffc3a6"], [.64, "#f88487"], [.84, "#cf3f68"], [1, "#8a1840"]]);
  // a slightly uneven surface, so it is a star and not a button
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  c.globalCompositeOperation = "soft-light";
  for (let i = 0; i < 46; i++) {
    const a = random() * Math.PI * 2, d = Math.sqrt(random()) * R, r = R * (.12 + .26 * random());
    blob(m + Math.cos(a) * d, m + Math.sin(a) * d, r, i % 2 ? [[0, "#ffffff8c"], [1, "#ffffff00"]] : [[0, "#6a0a2c80"], [1, "#6a0a2c00"]]);
  }
  // soft edge
  c.globalCompositeOperation = "destination-in";
  blob(m, m, R * 1.24, [[0, "#000"], [.66, "#000"], [.78, "#000000b8"], [.88, "#00000040"], [1, "#0000"]]);
  c.globalCompositeOperation = "source-over";

  window.hitlOrb = (context, x, y, radius, heading = 0) => {
    const size = radius * 3;
    context.save();
    context.translate(x, y);
    context.rotate(heading);
    context.drawImage(sprite, -size / 2, -size / 2, size, size);
    context.restore();
  };
})();
