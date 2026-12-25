/**
 * Real refraction for glass that floats over a photograph: the picture bends around the rim, as it does in a thick lens.
 * Only Chromium can bend a backdrop. Everywhere else, iPhone included, the CSS frosted glass is used as it is.
 */
const NS = 'http://www.w3.org/2000/svg';
const canBend = 'chrome' in window && CSS.supports('backdrop-filter', 'url(#x)');

/** Red and green say how far to look sideways and down. The middle is flat, the rim looks inwards. */
function rimMap(w: number, h: number, r: number, rim: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2, qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
    const corner = qx > 0 && qy > 0, len = Math.hypot(qx, qy) || 1;
    const depth = r - (corner ? len : Math.max(qx, qy));
    const t = Math.min(1, Math.max(0, 1 - depth / rim)), push = 1 - Math.sqrt(1 - t * t);
    const nx = corner ? qx / len : qx > qy ? 1 : 0, ny = corner ? qy / len : qx > qy ? 0 : 1;
    img.data[i] = 128 - Math.sign(px) * nx * push * 127; img.data[i + 1] = 128 - Math.sign(py) * ny * push * 127; img.data[i + 2] = 128; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

export function startLenses() {
  if (!canBend) return;
  const defs = document.createElementNS(NS, 'svg');
  defs.setAttribute('aria-hidden', 'true'); defs.style.cssText = 'position:absolute;width:0;height:0';
  document.body.append(defs);
  const made = new Set<string>(), seen = new WeakSet<Element>();

  const fit = (el: HTMLElement) => {
    const w = el.offsetWidth, h = el.offsetHeight;
    if (w < 8 || h < 8) return;
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
    const id = `lens-${w}-${h}-${Math.round(r)}`;
    if (!made.has(id)) {
      made.add(id);
      const rim = Math.min(26, Math.max(10, Math.min(w, h) * 0.36));
      const f = document.createElementNS(NS, 'filter');
      for (const [k, v] of Object.entries({ id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) f.setAttribute(k, String(v));
      f.innerHTML = `<feImage href="${rimMap(w, h, r, rim)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="${Math.round(rim * 3.2)}" xChannelSelector="R" yChannelSelector="G"/>`;
      defs.append(f);
    }
    el.style.setProperty('--lens', `url(#${id})`);
  };
  const sizes = new ResizeObserver((es) => es.forEach((e) => fit(e.target as HTMLElement)));
  let queued = false;
  const scan = () => {
    queued = false;
    // On a card there is no picture to bend, so those buttons need no lens.
    document.querySelectorAll<HTMLElement>('.glass, .key').forEach((el) => { if (!seen.has(el) && !el.parentElement!.closest('.sheet, dialog, .glass')) { seen.add(el); sizes.observe(el, { box: 'border-box' }); } });
  };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan); } }).observe(document.getElementById('root')!, { childList: true, subtree: true });
  scan();
}
