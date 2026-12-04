// Quick Scan scanner as a live 3D object (draft).
// Replaces the first .step-art image on wide, pinned layouts; the WebP stays as the fallback.
// All materials are generated here, because a page opened from disk cannot load image files into WebGL.
// assets/three-lite.min.js is three 0.187.0 bundled by esbuild (source and rebuild command: design/three-lite-entry.js).
(() => {
  const act = document.querySelector(".act");
  const image = document.querySelector(".step-art");
  if (!act || !image || !("IntersectionObserver" in window)) return;

  const root = document.documentElement;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const span = (v, a, b) => clamp((v - a) / (b - a));
  const smooth = t => t * t * (3 - 2 * t);
  const TAU = Math.PI * 2;

  // Face layout in device units: the front circle has radius 1.
  const CHORD = -.325;                       // the straight lower edge of the screen
  const RADAR = { x: 0, y: .135, rings: [.24, .44, .64] };
  const DOTS = [[-.18, .535], [.44, .127], [-.5, -.05], [-.16, -.18]];
  const KNOB = { x: -.33, y: -.6, r: .175, h: .2 };
  const BUTTON = { x: .27, y: -.6, r: .115 };
  // Scroll marks follow STEPS in page.js: step one is in place at 1.42, step two comes in from 1.8 to 2.4.
  const MARK = { in: 1.0, settled: 1.42, leave: 1.8, gone: 2.2 };
  const REST_YAW = -.41;

  // Building the scanner blocks the page for about 0.25 s, so it waits until the paper hides the moving studio.
  const brief = document.querySelector(".brief");
  let started = false, near = false;
  const start = () => {
    if (started || !near || !root.classList.contains("is-pinned") || brief && !brief.classList.contains("is-paper")) return;
    started = true;
    watcher.disconnect();
    paper.disconnect();
    const script = document.createElement("script");
    script.src = "assets/three-lite.min.js";
    script.onload = () => {
      try { build(window.THREE); } catch (error) { console.warn("3D scanner unavailable, keeping the image.", error); }
    };
    document.head.append(script);
  };
  const paper = new MutationObserver(start);
  if (brief) paper.observe(brief, { attributeFilter: ["class"] });
  const watcher = new IntersectionObserver(entries => {
    near = entries.at(-1).isIntersecting;
    start();
  }, { rootMargin: "120% 0px" });
  watcher.observe(act);

  function build(T) {
    const canvas = document.createElement("canvas");
    canvas.className = "step-art step-device";
    canvas.setAttribute("aria-hidden", "true");
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(15, 1, .1, 30);
    camera.position.set(0, 0, 8.75);

    // ---------- generated textures ----------
    const paint = (size, draw) => {
      const surface = document.createElement("canvas");
      surface.width = surface.height = size;
      draw(surface.getContext("2d"), size);
      return surface;
    };
    const texture = (surface, color = false) => {
      const map = new T.CanvasTexture(surface);
      map.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
      map.anisotropy = maxAniso;
      return map;
    };
    const grain = texture(paint(512, (g, size) => {
      const data = g.createImageData(size, size);
      for (let i = 0; i < data.data.length; i += 4) {
        const v = 128 + (Math.random() - .5) * 110;
        data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
        data.data[i + 3] = 255;
      }
      g.putImageData(data, 0, 0);
    }));
    grain.wrapS = grain.wrapT = T.RepeatWrapping;
    grain.repeat.set(1.1, 1.1);
    const fine = grain.clone(); // around the lathed shell
    fine.repeat.set(12, 2);
    // Turned metal: the light breaks into a few wedges around the centre.
    const turned = texture(paint(512, (g, size) => {
      const wedge = g.createConicGradient(.5, size / 2, size / 2);
      [[0, "#34343a"], [.1, "#77777d"], [.2, "#303036"], [.42, "#26262a"], [.55, "#5c5c62"], [.68, "#2a2a2f"], [1, "#34343a"]]
        .forEach(([at, color]) => wedge.addColorStop(at, color));
      g.fillStyle = wedge;
      g.fillRect(0, 0, size, size);
      g.lineWidth = 1;
      for (let r = 3; r < size / 2; r += 2) {
        g.strokeStyle = "rgba(" + (Math.random() > .5 ? "255,255,255" : "0,0,0") + "," + (Math.random() * .09).toFixed(3) + ")";
        g.beginPath();
        g.arc(size / 2, size / 2, r, 0, TAU);
        g.stroke();
      }
    }), true);

    // ---------- studio reflections ----------
    const studio = new T.Scene();
    const panel = (color, power, w, h, x, y, z) => {
      const mesh = new T.Mesh(new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power), side: T.DoubleSide }));
      mesh.position.set(x, y, z);
      mesh.lookAt(0, 0, 0);
      studio.add(mesh);
    };
    studio.add(new T.Mesh(new T.SphereGeometry(12, 24, 16), new T.MeshBasicMaterial({ color: "#09090a", side: T.BackSide })));
    panel("#fff6ef", 9, 2.2, 5, -5, 3.6, 3.4);   // key, upper left
    panel("#ffffff", 4, 5, .8, 0, 6, 1);         // thin overhead strip
    panel("#fff1ea", .16, 1.8, 7, -6, -1, 4.4);  // dim fill so the left rim never goes black
    // The side wall of the turned device looks back past the camera axis, so its lights stand behind it.
    panel("#e9ecff", 1.5, 2.2, 3.4, 5.4, 3.2, -4);
    panel("#ff1236", 7, 3.6, 3, 5, -3.2, -3.4);  // the burgundy spill of the page
    panel("#ff1236", 4, 2, 2, 4.4, -4.6, 1.4);
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(studio, .025).texture;
    pmrem.dispose();

    const key = new T.DirectionalLight("#fff4ea", 2.1);
    key.position.set(-2.4, 3.1, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: 1, far: 9 });
    key.shadow.bias = -.0006;
    key.shadow.normalBias = .012;
    key.shadow.radius = 5;
    scene.add(key);
    const spill = new T.PointLight("#ff1638", 9, 5);
    spill.position.set(1.9, -1.5, .5);
    scene.add(spill);

    // ---------- materials ----------
    const shell = new T.MeshPhysicalMaterial({ color: "#56565c", metalness: .9, roughness: .4, roughnessMap: fine });
    const plate = new T.MeshStandardMaterial({ color: "#1b1b1d", metalness: .25, roughness: .68, bumpMap: grain, bumpScale: 1.1 });
    const dark = new T.MeshStandardMaterial({ color: "#0b0b0c", metalness: .5, roughness: .6 });
    const metal = new T.MeshStandardMaterial({ color: "#37373c", metalness: .95, roughness: .3 });
    const cap = new T.MeshStandardMaterial({ map: turned, metalness: .75, roughness: .4 });
    const lamp = new T.MeshBasicMaterial({ color: "#fff3e2", toneMapped: false });

    // ---------- geometry ----------
    const device = new T.Group();
    scene.add(device);
    const add = (geometry, material, parent = device, x = 0, y = 0, z = 0, shadow = true) => {
      const mesh = new T.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = shadow;
      parent.add(mesh);
      return mesh;
    };
    // A turned part facing +z. Each [radius, z, round] corner gets a small fillet that can catch a highlight.
    const turn = (corners, segments = 160) => {
      const points = [];
      corners.forEach(([r, z, round = 0], index) => {
        const here = new T.Vector2(r, z);
        const before = corners[index - 1];
        const after = corners[index + 1];
        if (!round || !before || !after) { points.push(here); return; }
        const from = here.clone().add(new T.Vector2(before[0] - r, before[1] - z).setLength(round));
        const to = here.clone().add(new T.Vector2(after[0] - r, after[1] - z).setLength(round));
        for (let i = 0; i <= 6; i++) {
          const t = i / 6;
          points.push(new T.Vector2(
            (1 - t) * (1 - t) * from.x + 2 * t * (1 - t) * r + t * t * to.x,
            (1 - t) * (1 - t) * from.y + 2 * t * (1 - t) * z + t * t * to.y));
        }
      });
      return new T.LatheGeometry(points, segments).rotateX(Math.PI / 2);
    };
    // The part of a circle above or below the chord.
    const segment = (radius, chord, upper) => {
      const a = Math.asin(chord / radius);
      const shape = new T.Shape();
      if (upper) shape.absarc(0, 0, radius, a, Math.PI - a, false);
      else shape.absarc(0, 0, radius, Math.PI - a, TAU + a, false);
      shape.closePath();
      return shape;
    };

    add(turn([[0, -.5], [.86, -.5, .06], [.975, -.4, .1], [1, -.06, .05], [1, .03, .016], [.94, .042, .008], [.934, .03]]), shell);
    add(turn([[.934, .031], [.926, -.05]]), dark);
    add(new T.CircleGeometry(.94, 96), dark, device, 0, 0, -.045);
    add(new T.ExtrudeGeometry(segment(.912, CHORD - .016, false),
      { depth: .03, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 4, curveSegments: 96 }), plate, device, 0, 0, -.034);

    const screenShape = new T.ShapeGeometry(segment(.915, CHORD, true), 96);
    const screen = new T.MeshPhysicalMaterial({
      color: "#050506", roughness: .16, metalness: 0, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: .6
    });
    // The radar picture is computed on the graphics card, inside the glass material: no texture uploads per frame.
    const radar = {
      uBeam: { value: 0 },
      uPing: { value: 2 },
      uDots: { value: DOTS.map(([x, y]) => new T.Vector3(x, y, 0)) } // z is the brightness
    };
    screen.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, radar);
      shader.vertexShader = "varying vec2 vFace;\n" + shader.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vFace = position.xy;");
      shader.fragmentShader = `
        varying vec2 vFace;
        uniform float uBeam;
        uniform float uPing;
        uniform vec3 uDots[${DOTS.length}];
        float stroke(float d, float w) { float aa = fwidth(d); return 1. - smoothstep(w, w + aa * 1.4, abs(d)); }
        float disc(float d, float r) { return 1. - smoothstep(r, r + fwidth(d) * 1.4, d); }
        vec3 radarPicture() {
          vec2 p = vFace - vec2(${RADAR.x.toFixed(3)}, ${RADAR.y.toFixed(3)});
          float r = length(p);
          vec3 c = vec3(0.);
          ${RADAR.rings.map(ring => `c += vec3(1., .98, .96) * .034 * stroke(r - ${ring.toFixed(3)}, .0012);`).join(" ")}
          vec2 dir = vec2(cos(uBeam), -sin(uBeam));      // the beam turns clockwise
          float along = dot(p, dir);
          float across = p.x * dir.y - p.y * dir.x;      // positive on the side the beam has just left
          float behind = atan(-across, along);           // angle between this point and the beam
          behind = behind < 0. ? behind + 6.2831853 : behind;
          float fan = behind < .95 ? pow(1. - behind / .95, 1.5) : 0.;
          c += vec3(1., .96, .92) * .12 * fan * smoothstep(0., .02, r);
          if (along > 0.) c += vec3(1., .985, .96) * .9 * stroke(across, .0016);
          float wave = max(0., 1. - uPing);
          c += vec3(1., .5, .56) * wave * .9 * stroke(r - uPing * 1.12, .002 + .009 * wave);
          c += vec3(1., .9, .78) * (disc(r, .0105) + .35 * exp(-r * r * 1400.));
          for (int i = 0; i < ${DOTS.length}; i++) {
            float d = distance(vFace, uDots[i].xy);
            float power = uDots[i].z;
            c += vec3(1., .93, .84) * (.1 + .9 * power) * disc(d, .008 + .005 * power);
            c += vec3(1., .74, .54) * .6 * power * exp(-d * d * 900.);
          }
          return c;
        }
      ` + shader.fragmentShader.replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += radarPicture() * 1.25;");
    };
    add(screenShape, screen, device, 0, 0, -.012);

    // Knob: a knurled skirt made of real diamonds, then a smooth turned cap.
    const knob = new T.Group();
    knob.position.set(KNOB.x, KNOB.y, .006);
    device.add(knob);
    const skirt = new T.CylinderGeometry(KNOB.r, KNOB.r, KNOB.h * .62, 528, 30, true);
    const ridge = v => Math.abs((v - Math.floor(v)) * 2 - 1);
    const spot = skirt.attributes.position;
    for (let i = 0; i < spot.count; i++) {
      const x = spot.getX(i), y = spot.getY(i), z = spot.getZ(i);
      const around = Math.atan2(z, x) / TAU * 44;
      const along = y / (KNOB.h * .62) * 5;
      const lift = Math.min(ridge(around + along), ridge(around - along));
      const r = KNOB.r - .011 + .022 * Math.min(lift, .62);
      spot.setXYZ(i, x / KNOB.r * r, y, z / KNOB.r * r);
    }
    skirt.computeVertexNormals();
    add(skirt.rotateX(Math.PI / 2), metal, knob, 0, 0, KNOB.h * .31);
    add(turn([[KNOB.r * 1.0, KNOB.h * .6], [KNOB.r * .98, KNOB.h * .66, .004], [KNOB.r * .82, KNOB.h * .7, .004], [KNOB.r * .8, KNOB.h, .012], [0, KNOB.h]], 96), metal, knob);
    add(new T.CircleGeometry(KNOB.r * .73, 64), cap, knob, 0, 0, KNOB.h + .0012);
    add(new T.CircleGeometry(.013, 24), lamp, knob, -KNOB.r * .52, 0, KNOB.h + .0026, false);
    add(turn([[KNOB.r * 1.16, 0], [KNOB.r * 1.1, .008, .003], [KNOB.r * 1.02, .004]], 96), dark, device, KNOB.x, KNOB.y, .004);

    // Button: a recessed ring with a smooth face.
    add(turn([[BUTTON.r * 1.22, 0], [BUTTON.r * 1.18, .012, .004], [BUTTON.r * 1.08, .012, .004], [BUTTON.r * 1.06, -.01]], 96), metal, device, BUTTON.x, BUTTON.y, .003);
    add(new T.CircleGeometry(BUTTON.r * 1.1, 64), dark, device, BUTTON.x, BUTTON.y, .005);
    const button = new T.Group();
    button.position.set(BUTTON.x, BUTTON.y, 0);
    device.add(button);
    add(turn([[BUTTON.r, 0], [BUTTON.r, .034, .012], [0, .03]], 96), metal, button);
    add(new T.CircleGeometry(.014, 24), lamp, button, 0, 0, .0345, false);

    // ---------- radar state: dots flare when the beam or the pulse reaches them, then fade ----------
    function updateRadar(beam, ping) {
      radar.uBeam.value = beam % TAU;
      radar.uPing.value = Math.min(ping, 2);
      for (const dot of radar.uDots.value) {
        const x = dot.x - RADAR.x, y = dot.y - RADAR.y;
        const passed = (((beam - Math.atan2(-y, x)) % TAU) + TAU) % TAU;
        const reach = Math.hypot(x, y) / 1.12;
        const pinged = ping >= reach ? Math.max(0, 1 - (ping - reach) * 1.1) : 0;
        dot.z = Math.max(.12, Math.exp(-passed * .75), pinged);
      }
    }

    // ---------- state ----------
    const state = { s: 0, drag: 0, dragTo: 0, idle: 0, press: 0, pressTo: 0, ping: 2, tiltX: 0, tiltY: 0, toX: 0, toY: 0 };
    let held = null;
    let frame = 0;
    let last = 0;

    function resize() {
      const size = canvas.clientWidth;
      if (!size) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      renderer.setSize(size, size, false);
    }

    function visible() {
      return root.classList.contains("is-pinned") && !document.hidden && state.s > .9 && state.s < 2.4;
    }

    function draw(time) {
      frame = 0;
      const dt = last ? Math.min((time - last) / 1000, .05) : 1 / 60;
      last = time;
      const follow = rate => 1 - Math.exp(-dt * rate);
      state.drag = lerp(state.drag, state.dragTo, follow(14));
      state.press = lerp(state.press, state.pressTo, follow(state.pressTo ? 30 : 12));
      state.tiltX = lerp(state.tiltX, state.toX, follow(5));
      state.tiltY = lerp(state.tiltY, state.toY, follow(5));
      state.idle += dt * (held === "knob" ? 0 : .42);
      state.ping += dt / 1.3;

      const arrive = smooth(span(state.s, MARK.in, MARK.settled));
      const leave = smooth(span(state.s, MARK.leave, MARK.gone));
      const turnBy = span(state.s, MARK.in, MARK.gone) * 2.6 + state.drag;
      device.rotation.y = lerp(-1.25, REST_YAW, arrive) - leave * .95 + state.tiltX * .16;
      device.rotation.x = .04 + (1 - arrive) * .18 + state.tiltY * .11;
      knob.rotation.z = -turnBy;
      button.position.z = -.02 * state.press;
      updateRadar(-.47 + turnBy + state.idle, state.ping);
      renderer.render(scene, camera);
      if (visible()) frame = requestAnimationFrame(draw);
      else last = 0;
    }

    function wake() {
      if (!frame && visible()) frame = requestAnimationFrame(draw);
    }

    // ---------- hands on ----------
    const ray = new T.Raycaster();
    const pointer = new T.Vector2();
    const centre = new T.Vector3();
    const toRay = event => {
      const box = canvas.getBoundingClientRect();
      pointer.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2);
      ray.setFromCamera(pointer, camera);
    };
    const under = event => {
      toRay(event);
      if (ray.intersectObject(knob, true).length) return "knob";
      if (ray.intersectObject(button, true).length) return "button";
      return null;
    };
    const aroundKnob = event => {
      const box = canvas.getBoundingClientRect();
      knob.getWorldPosition(centre).project(camera);
      return Math.atan2(event.clientY - (box.top + (1 - centre.y) / 2 * box.height),
        event.clientX - (box.left + (centre.x + 1) / 2 * box.width));
    };
    let grip = 0;
    canvas.addEventListener("pointerdown", event => {
      held = under(event);
      if (!held) return;
      event.preventDefault();
      canvas.setPointerCapture(event.pointerId);
      if (held === "knob") grip = aroundKnob(event);
      else { state.pressTo = 1; state.ping = 0; }
      canvas.style.cursor = held === "knob" ? "grabbing" : "pointer";
    });
    canvas.addEventListener("pointermove", event => {
      if (held === "knob") {
        const angle = aroundKnob(event);
        let step = angle - grip;
        if (step > Math.PI) step -= TAU;
        if (step < -Math.PI) step += TAU;
        state.dragTo += step;
        grip = angle;
      } else if (!held) {
        const over = under(event);
        canvas.style.cursor = over === "knob" ? "grab" : over ? "pointer" : "";
      }
    });
    const release = () => {
      held = null;
      state.pressTo = 0;
      canvas.style.cursor = "";
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse" || held) return;
      state.toX = event.clientX / innerWidth * 2 - 1;
      state.toY = event.clientY / innerHeight * 2 - 1;
    }, { passive: true });

    canvas.addEventListener("webglcontextlost", () => {
      image.parentElement.classList.remove("has-device");
      canvas.remove();
      window.hitlDevice = null;
    });
    document.addEventListener("visibilitychange", wake);
    addEventListener("resize", () => { resize(); wake(); }, { passive: true });

    // page.js reports the scroll position of the pinned act, in viewport heights.
    window.hitlDevice = {
      update(s) { state.s = s; wake(); },
      state
    };

    image.after(canvas);
    image.parentElement.classList.add("has-device");
    resize();
    state.s = clamp(-act.getBoundingClientRect().top / innerHeight, 0, 9);
    draw(performance.now());
  }
})();
