'use strict';

/* ---------- The scope: a simulated muscle signal driving a robotic arm ---------- */

(function () {
  const canvas = document.querySelector("[data-scope]");
  const button = document.querySelector("[data-contract]");
  const level = document.querySelector("[data-level]");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const SAMPLES = 420;
  const signal = new Float32Array(SAMPLES);
  let head = 0;
  let w = 0, h = 0, dpr = 1;

  let effort = 0;      // smoothed muscle activation, 0..1
  let drive = 0;       // what the visitor is asking for, 0..1
  let holding = false;
  let lastMove = 0;
  let running = false;
  let visible = true;

  function gauss() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.round(rect.width * dpr);
    h = Math.round(rect.height * dpr);
    canvas.width = w;
    canvas.height = h;
    draw();
  }

  function step() {
    // Moving the cursor gives short bursts; holding gives a sustained contraction
    const idle = performance.now() - lastMove > 140;
    const target = holding ? 1 : (idle ? 0 : drive);
    effort += (target - effort) * (target > effort ? 0.12 : 0.05);
    drive *= 0.92;

    // EMG looks like noise whose amplitude follows muscle effort
    for (let k = 0; k < 4; k++) {
      signal[head] = 0.035 * gauss() + effort * 0.42 * gauss();
      head = (head + 1) % SAMPLES;
    }
  }

  function draw() {
    if (!w) return;
    ctx.clearRect(0, 0, w, h);

    const pad = 20 * dpr;
    const traceH = h * 0.5;
    const mid = pad + traceH / 2;

    // Instrument grid
    ctx.strokeStyle = "rgba(238, 242, 244, 0.07)";
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    for (let x = pad; x <= w - pad + 1; x += (w - 2 * pad) / 10) { ctx.moveTo(x, pad); ctx.lineTo(x, pad + traceH); }
    for (let y = pad; y <= pad + traceH + 1; y += traceH / 4) { ctx.moveTo(pad, y); ctx.lineTo(w - pad, y); }
    ctx.stroke();

    // Envelope
    ctx.strokeStyle = "rgba(238, 242, 244, 0.35)";
    ctx.setLineDash([4 * dpr, 6 * dpr]);
    const env = effort * 0.42 * 2.2 + 0.07;
    ctx.beginPath();
    ctx.moveTo(pad, mid - env * traceH / 2);
    ctx.lineTo(w - pad, mid - env * traceH / 2);
    ctx.moveTo(pad, mid + env * traceH / 2);
    ctx.lineTo(w - pad, mid + env * traceH / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Trace, newest sample on the right
    ctx.strokeStyle = "#f0a04b";
    ctx.lineWidth = 1.6 * dpr;
    ctx.beginPath();
    for (let i = 0; i < SAMPLES; i++) {
      const v = signal[(head + i) % SAMPLES];
      const x = pad + (i / (SAMPLES - 1)) * (w - 2 * pad);
      const y = mid - Math.max(-1, Math.min(1, v)) * traceH / 2;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Robotic arm: shoulder lifts and elbow flexes with effort
    const baseX = w * 0.18, baseY = h - pad * 1.2;
    const upper = h * 0.2, fore = h * 0.17;
    const shoulder = -0.25 - effort * 0.75;
    const elbow = shoulder - (0.35 + effort * 1.15);
    const ex = baseX + Math.cos(shoulder) * upper, ey = baseY + Math.sin(shoulder) * upper;
    const wx = ex + Math.cos(elbow) * fore, wy = ey + Math.sin(elbow) * fore;

    ctx.strokeStyle = "rgba(238, 242, 244, 0.85)";
    ctx.lineCap = "round";
    ctx.lineWidth = 10 * dpr;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY); ctx.lineTo(ex, ey); ctx.lineTo(wx, wy);
    ctx.stroke();

    // Gripper closes as effort rises
    const open = 0.7 - effort * 0.55;
    ctx.lineWidth = 5 * dpr;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      const a = elbow + side * open;
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + Math.cos(a) * h * 0.06, wy + Math.sin(a) * h * 0.06);
    }
    ctx.stroke();

    // Base and joints
    ctx.fillStyle = "#1a2c45";
    ctx.strokeStyle = "rgba(238, 242, 244, 0.85)";
    ctx.lineWidth = 2.5 * dpr;
    for (const [x, y, r] of [[baseX, baseY, 11], [ex, ey, 8], [wx, wy, 6]]) {
      ctx.beginPath();
      ctx.arc(x, y, r * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(238, 242, 244, 0.85)";
    ctx.fillRect(baseX - 30 * dpr, baseY + 9 * dpr, 60 * dpr, 4 * dpr);

    // Signal flows from the sensor to the arm's controller
    ctx.strokeStyle = "rgba(240, 160, 75, 0.45)";
    ctx.lineWidth = 1.5 * dpr;
    ctx.setLineDash([2 * dpr, 6 * dpr]);
    ctx.lineDashOffset = -performance.now() / 40 * dpr;
    ctx.beginPath();
    ctx.moveTo(w - pad, pad + traceH + 14 * dpr);
    ctx.lineTo(w - pad, baseY);
    ctx.lineTo(baseX + 36 * dpr, baseY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (level) level.textContent = Math.round(effort * 100) + "%";
  }

  function loop() {
    if (!running) return;
    step();
    draw();
    requestAnimationFrame(loop);
  }
  function start() {
    if (running || reduceMotion || !visible || document.hidden) return;
    running = true;
    requestAnimationFrame(loop);
  }
  function stop() { running = false; }

  canvas.addEventListener("pointermove", (e) => {
    const speed = Math.hypot(e.movementX || 0, e.movementY || 0);
    drive = Math.min(1, drive + speed / 60);
    lastMove = performance.now();
    if (reduceMotion) { effort = Math.min(1, drive); step(); draw(); }
  });

  function press(on) {
    holding = on;
    if (button) button.setAttribute("aria-pressed", String(on));
    if (reduceMotion) { effort = on ? 1 : 0; for (let i = 0; i < SAMPLES / 4; i++) step(); draw(); }
  }
  canvas.addEventListener("pointerdown", () => press(true));
  if (button) {
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("pointerdown", (e) => { e.preventDefault(); press(true); });
    button.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); press(true); } });
    button.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") press(false); });
    button.addEventListener("blur", () => press(false));
  }
  window.addEventListener("pointerup", () => press(false));
  window.addEventListener("pointercancel", () => press(false));

  new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting;
    if (visible) start(); else stop();
  }).observe(canvas);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); else start(); });
  new ResizeObserver(resize).observe(canvas);

  // Quiet baseline at load; with reduced motion, show one still frame
  for (let i = 0; i < SAMPLES / 4; i++) step();
  start();
})();


/* ---------- Projects: filter and expand ---------- */

(function () {
  const list = document.querySelector("[data-projects]");
  if (!list) return;
  const items = Array.from(list.querySelectorAll(".project"));
  const filters = Array.from(document.querySelectorAll("[data-filter]"));
  const count = document.querySelector("[data-count]");

  items.forEach((item) => {
    const head = item.querySelector(".project-head");
    const body = item.querySelector(".project-body");
    const id = "p-" + Math.random().toString(36).slice(2, 8);
    body.id = id;
    head.setAttribute("aria-controls", id);
    head.addEventListener("click", () => {
      const open = head.getAttribute("aria-expanded") === "true";
      head.setAttribute("aria-expanded", String(!open));
      body.hidden = open;
    });
  });

  filters.forEach((btn) => {
    btn.addEventListener("click", () => {
      const tag = btn.dataset.filter;
      filters.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      let shown = 0;
      items.forEach((item) => {
        const match = tag === "all" || item.dataset.tags.split(" ").includes(tag);
        item.hidden = !match;
        if (match) shown++;
      });
      count.textContent = shown + (shown === 1 ? " project" : " projects");
    });
  });
})();
