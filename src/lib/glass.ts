import * as THREE from 'three';
import petalA from '../assets/bloom/petalA.webp';
import petalB from '../assets/bloom/petalB.webp';
import petalC from '../assets/bloom/petalC.webp';

/**
 * The 3D part of Today: glass balls that bend whatever is behind them, and camellia petals falling through the scene.
 * A web page can't be read back as a picture, so `paint` is given a copy of what sits behind the glass.
 * Each frame the petals are drawn onto that copy, and every ball then looks through it.
 */
THREE.ColorManagement.enabled = false; // everything here is already in screen colours, like the page around it

const BALL_V = `varying vec2 q; void main() { q = position.xy * 2.6; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const BALL_F = `
uniform sampler2D behind; uniform vec2 size, middle, lean; uniform vec2 radius; uniform vec3 tint; uniform float show, time, night;
varying vec2 q;
vec3 look(vec2 at, float blur) { return textureLod(behind, clamp(at / size, .002, .998), blur).rgb; }
void main() {
  float r = length(q), edge = fwidth(r);
  // A soft shadow under the ball, so it floats.
  float shade = (1. - smoothstep(.72, 1.28, length(q - vec2(.0, -.13)))) * mix(.3, .5, night);
  float inside = 1. - smoothstep(1. - edge, 1. + edge * .5, r);
  float d = min(r, .999), z = sqrt(1. - d * d);
  vec3 n = normalize(vec3(q + .025 * vec2(sin(q.y * 5. + time), cos(q.x * 5. + time * .8)), z));
  // Light leaving a thick ball: nearly straight through the middle, sharply inwards at the rim.
  float bend = .7 - 1.15 * pow(d, 5.), blur = mix(2.6, .4, smoothstep(.5, .92, d)), split = .07 * d * d * d;
  vec2 dir = n.xy * radius;
  vec3 c = vec3(look(middle + dir * (bend - split), blur).r, look(middle + dir * bend, blur).g, look(middle + dir * (bend + split), blur).b);
  c = mix(c, vec3(dot(c, vec3(.3, .59, .11))), -.25);
  // Milky in the middle, where the words are. Clear towards the rim.
  c = mix(c, tint, mix(.62, .1, smoothstep(.55, .97, d)));
  c *= 1. - .2 * smoothstep(.2, 1., -n.y * .8 + n.x * .35) * d;
  vec3 light = normalize(vec3(-.62 + lean.x * .5, .8 - lean.y * .5, .02));
  float shine = max(dot(reflect(vec3(0., 0., -1.), n), light), 0.);
  c += smoothstep(.965, .99, shine) * .85 + pow(shine, 18.) * .12;
  // The far side catches the light that came through, as a thin crescent.
  c += smoothstep(.8, .93, d) * (1. - smoothstep(.95, .995, d)) * smoothstep(.45, 1., dot(normalize(q + 1e-4), -normalize(light.xy))) * mix(.6, .4, night);
  c += pow(1. - z, 4.) * mix(.5, .28, night);
  gl_FragColor = vec4(mix(vec3(.13, .05, .18), c, inside), mix(shade, 1., inside) * show);
}`;

interface Fall { mesh: THREE.Mesh; vx: number; vy: number; spin: THREE.Vector3; phase: number }
export interface Look { night: boolean; tints: [string, string] }

function create() {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'size-full';
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0, 0);

  const picture = document.createElement('canvas');
  let map = new THREE.CanvasTexture(picture);
  const target = new THREE.WebGLRenderTarget(4, 4, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
  const air = new THREE.Scene(), glass = new THREE.Scene();
  const eye = new THREE.PerspectiveCamera(50, 1, 10, 3000), flat = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
  air.add(new THREE.HemisphereLight(0xffffff, 0xe6cdf2, 3.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-1, 1.4, 1.2); air.add(sun);

  // One curled petal: cupped across, and rolled back towards its tip.
  const shape = new THREE.PlaneGeometry(1, 1.4, 8, 10), at = shape.attributes.position;
  for (let i = 0; i < at.count; i++) { const x = at.getX(i), y = at.getY(i) + 0.7; at.setZ(i, x * x * 0.9 + y * y * 0.17); }
  shape.computeVertexNormals(); shape.center();
  const loader = new THREE.TextureLoader(), loading: Promise<unknown>[] = [];
  const skin = (src: string) => { let done = () => {}; loading.push(new Promise<void>((r) => { done = r; })); return loader.load(src, () => done(), undefined, () => done()); };
  const skins = [petalA, petalB, petalC].map((src) => new THREE.MeshLambertMaterial({ map: skin(src), side: THREE.DoubleSide, transparent: true, alphaTest: 0.35, depthWrite: false, forceSinglePass: true }));

  let w = 1, h = 1;
  const petals: Fall[] = Array.from({ length: 7 }, (_, i) => {
    const mesh = new THREE.Mesh(shape, skins[i % 3]), size = 22 + ((i * 7) % 5) * 5;
    mesh.scale.setScalar(size); air.add(mesh);
    return { mesh, vx: 0, vy: 0, spin: new THREE.Vector3(0.35 + (i % 3) * 0.2, 0.3 + (i % 4) * 0.14, 0.2 - (i % 2) * 0.4), phase: i * 1.7 };
  });
  const place = (f: Fall, top: boolean) => {
    f.mesh.position.set((Math.random() - 0.5) * w * 1.1, top ? h / 2 + 60 + Math.random() * 160 : (Math.random() - 0.3) * h, -140 + Math.random() * 280);
    f.vx = f.vy = 0;
  };

  const plane = new THREE.PlaneGeometry(1, 1);
  const balls = Array.from({ length: 6 }, (_, i) => {
    const m = new THREE.Mesh(plane, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, vertexShader: BALL_V, fragmentShader: BALL_F, uniforms: {
      behind: { value: target.texture }, size: { value: new THREE.Vector2() }, middle: { value: new THREE.Vector2() }, lean: { value: new THREE.Vector2() }, radius: { value: new THREE.Vector2() },
      tint: { value: new THREE.Color() }, show: { value: 0 }, time: { value: i * 2 }, night: { value: 0 },
    } }));
    m.visible = false; glass.add(m);
    return m;
  });

  const face = { x: 0, y: 0, r: 0 };
  const finger = { x: 0, y: 0, near: false };
  let raf = 0, last = 0, skip = false, moved = 0, trace = '';

  function render() {
    air.background = map; renderer.setRenderTarget(target); renderer.render(air, eye);
    air.background = null; renderer.setRenderTarget(null); renderer.render(air, eye);
    renderer.autoClear = false; renderer.render(glass, flat); renderer.autoClear = true;
  }

  // If a phone can't keep up, the scene gets a little softer instead of jerky.
  let sharp = 2, slow = 0;
  const watch = (gap: number) => {
    slow = gap > 40 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow < 20 || sharp <= 1) return;
    slow = 0; sharp -= 0.5; renderer.setPixelRatio(Math.min(devicePixelRatio, sharp)); renderer.setSize(w, h, false);
  };

  function draw(host: HTMLElement, buttons: HTMLElement[], lean: () => [number, number], dt: number, still: boolean) {
    const box = host.getBoundingClientRect(), [lx, ly] = lean();
    balls.forEach((b, i) => {
      const el = buttons[i];
      b.visible = !!el;
      if (!el) return;
      const e = el.getBoundingClientRect(), u = b.material.uniforms;
      const x = e.left - box.left + e.width / 2, y = h - (e.top - box.top + e.height / 2);
      b.position.set(x, y, 0); b.scale.set(e.width * 1.3, e.height * 1.3, 1);
      u.middle.value.set(x, y); u.radius.value.set(e.width / 2, e.height / 2); u.size.value.set(w, h); u.lean.value.set(lx * 0.9, ly * 0.9);
      u.show.value = THREE.MathUtils.smoothstep(e.width / el.offsetWidth, 0.22, 0.6);
      if (!still) u.time.value += dt * 0.9;
    });
    for (const f of petals) {
      const m = f.mesh; m.visible = !still;
      if (still) continue;
      f.phase += dt;
      if (finger.near) { const dx = m.position.x - finger.x, dy = m.position.y - finger.y, d = Math.hypot(dx, dy); if (d < 90 && d > 1) { const k = (1 - d / 90) * 900 * dt; f.vx += (dx / d) * k; f.vy += (dy / d) * k; } }
      f.vx *= 1 - Math.min(1, dt * 1.6); f.vy *= 1 - Math.min(1, dt * 1.6);
      m.position.x += (Math.sin(f.phase * 0.9) * 16 + lx * 40 + f.vx) * dt;
      m.position.y += (-24 - Math.cos(f.phase * 1.8) * 9 + f.vy) * dt;
      const fast = 1 + Math.hypot(f.vx, f.vy) / 60;
      m.rotation.set(Math.sin(f.phase * (0.7 + f.spin.x)) * 0.85, Math.sin(f.phase * (0.6 + f.spin.y) + 1) * 0.8, m.rotation.z + f.spin.z * dt * fast);
      const fx = m.position.x - face.x, fy = m.position.y - face.y, fd = Math.hypot(fx, fy) || 1;
      if (fd < face.r) { const k = (1 - fd / face.r) * 420 * dt; f.vx += (fx / fd || 1) * k; f.vy += (fy / fd) * k * 0.4; }
      if (m.position.y < -h / 2 - 90) place(f, true);
    }
    render();
  }

  return {
    canvas,
    /** Builds the shaders ahead of time, so the first frame doesn't stutter. */
    warm: async () => { await Promise.all(loading); await renderer.compileAsync(glass, flat); await renderer.compileAsync(air, eye); },
    /** `art` draws everything that sits behind the glass, in the page's own pixels. */
    paint(width: number, height: number, flower: { x: number; y: number; r: number }, art: (c: CanvasRenderingContext2D) => void, look: Look) {
      const first = w === 1, sized = width !== w || height !== h;
      w = width; h = height;
      Object.assign(face, { x: flower.x - w / 2, y: h / 2 - flower.y, r: flower.r });
      if (sized) {
        renderer.setPixelRatio(Math.min(devicePixelRatio, sharp)); renderer.setSize(w, h, false);
        target.setSize(Math.round(w * 1.5), Math.round(h * 1.5));
        picture.width = Math.round(w * 1.5); picture.height = Math.round(h * 1.5);
        map.dispose(); map = new THREE.CanvasTexture(picture); // a texture can't change size once it is in use
        eye.aspect = w / h; eye.position.z = 1000; eye.fov = THREE.MathUtils.radToDeg(2 * Math.atan(h / 2000)); eye.updateProjectionMatrix();
        flat.right = w; flat.top = h; flat.updateProjectionMatrix();
      }
      if (first) petals.forEach((f) => place(f, false));
      const c = picture.getContext('2d')!; c.setTransform(1.5, 0, 0, 1.5, 0, 0); c.clearRect(0, 0, w, h); art(c);
      map.needsUpdate = true;
      balls.forEach((b, i) => { b.material.uniforms.tint.value.set(look.tints[i % 2]); b.material.uniforms.night.value = look.night ? 1 : 0; });
      skins.forEach((s) => s.color.set(look.night ? 0xb9a6c6 : 0xffffff));
      trace = '';
      // Draw once now, out of sight, so every picture is already on the graphics chip when the flower has opened.
      balls.forEach((b) => { b.visible = true; });
      render();
    },
    start(host: HTMLElement, buttons: () => HTMLElement[], lean: () => [number, number], still: boolean) {
      const touch = (e: PointerEvent) => { const b = host.getBoundingClientRect(); finger.x = e.clientX - b.left - w / 2; finger.y = h / 2 - (e.clientY - b.top); finger.near = true; moved = performance.now(); };
      const away = () => { finger.near = false; };
      addEventListener('pointermove', touch, { passive: true }); addEventListener('pointerdown', touch, { passive: true });
      addEventListener('pointerup', away); addEventListener('pointercancel', away);
      last = performance.now();
      let before = last;
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        watch(now - before); before = now;
        if (document.querySelector('dialog[open]')) { last = now; return; } // nothing to see behind a pop-up
        const list = buttons(), here = list.map((b) => { const r = b.getBoundingClientRect(); return `${r.left.toFixed(1)},${r.top.toFixed(1)},${r.width.toFixed(1)}`; }).join();
        if (here !== trace) { trace = here; moved = now; } else if (still) return;
        // Full speed while something moves, half speed while only petals drift. It saves battery and looks the same.
        skip = !skip;
        if (skip && now - moved > 900) return;
        draw(host, list, lean, Math.min(0.05, (now - last) / 1000), still); last = now;
      };
      raf = requestAnimationFrame(tick);
      return () => { cancelAnimationFrame(raf); removeEventListener('pointermove', touch); removeEventListener('pointerdown', touch); removeEventListener('pointerup', away); removeEventListener('pointercancel', away); };
    },
  };
}
export type Glass = ReturnType<typeof create>;

let made: Promise<Glass | null> | undefined;
/** One for the whole visit. Null when this device can't draw it, and the ordinary glass buttons stay. */
export const getGlass = () => (made ??= (async () => { try { const g = create(); await g.warm(); return g; } catch { return null; } })());
