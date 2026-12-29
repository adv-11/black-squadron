const duration = 860;

export function launchHyperspace(form: HTMLFormElement | null) {
  const view = form?.ownerDocument.defaultView;
  if (
    !form ||
    !view ||
    form.ownerDocument.hidden ||
    !form.querySelector("[data-interceptor]") ||
    view.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;

  const { width, height } = form.getBoundingClientRect();
  if (!width || !height) return;
  const canvas = form.ownerDocument.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return;
  const scale = Math.min(2, view.devicePixelRatio);
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.launchTrails = "";
  canvas.className = "pointer-events-none absolute inset-0 z-10 size-full rounded-2xl";
  form.querySelector("[data-launch-trails]")?.remove();
  form.append(canvas);
  context.scale(scale, scale);
  context.lineCap = "round";
  const dark = view.getComputedStyle(form).colorScheme === "dark";
  const stars = Array.from({ length: Math.min(440, Math.round(width * 0.52)) }, (_, i) => {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.04 + Math.sqrt(Math.random()) * 0.65;
    return {
      x: Math.cos(angle) * width * radius,
      y: Math.sin(angle) * height * radius,
      depth: 0.58 + Math.random() * 2.4,
      size: 0.35 + Math.random() ** 3 * 1.1,
      color: i % 13 === 0 ? (dark ? "#ff465b" : "#b70628") : dark ? "#f4f8ff" : "#15151b",
    };
  });
  let start: number | undefined;
  const draw = (now: number) => {
    start ??= now;
    const t = (now - start) / duration;
    if (t >= 1 || !canvas.isConnected || form.ownerDocument.hidden) {
      canvas.remove();
      return;
    }
    const visibility = Math.min(1, t * 6, (1 - t) * 3.5);
    const travel = 2.32 * t * t;
    const shutter = 0.003 + 0.59 * Math.sin(Math.PI * t) ** 3;
    context.clearRect(0, 0, width, height);
    context.fillStyle = dark ? "#040407" : "#f8f7f3";
    context.globalAlpha = visibility * 0.84;
    context.fillRect(0, 0, width, height);
    const cx = width * 0.5;
    const cy = height * 0.48;
    for (const star of stars) {
      const z = star.depth - travel;
      if (z + shutter <= 0.05) continue;
      const tail = 1 / (z + shutter);
      if (Math.abs(star.x * tail) > cx + 1 || Math.abs(star.y * tail) > height * 0.53) continue;
      const head = 1 / Math.max(0.04, z);
      const depth = Math.min(1, head * 0.7);
      context.strokeStyle = star.color;
      context.lineWidth = star.size * (0.58 + depth);
      context.globalAlpha = visibility * (0.32 + depth * 0.68);
      context.beginPath();
      context.moveTo(cx + star.x * tail, cy + star.y * tail);
      context.lineTo(cx + star.x * head, cy + star.y * head);
      context.stroke();
      if (depth > 0.55 && shutter > 0.1 && star.size > 0.65) {
        context.lineWidth *= 3.6;
        context.globalAlpha *= 0.14;
        context.stroke();
      }
    }
    view.requestAnimationFrame(draw);
  };
  view.requestAnimationFrame(draw);
}
