// Three.js 3D cube viewer for 54-character facelet states.
// - Classic stickered speedcube: glossy black plastic body, bright rounded
//   stickers inset on each face, seams between cubies
// - Drag to orbit, wheel to zoom, double-click to reset view
// - Animates moves (including wide/slice/rotation turns) using moveRotation()
// - Single requestAnimationFrame loop drives camera easing and move turns,
//   so forward and backward steps animate at display refresh rate.
// - Active pieces (the "will move" set for the remaining algorithm) stay at
//   full brightness with a flush mint outline on the sticker edge while the
//   rest of the cube dims back; level and outline fade smoothly (~300 ms).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { FACE_ORDER, CORNER_DEFS, EDGE_DEFS, NORMAL } from '../core/cubeState.js';
import { outlineNeedsSeparation } from '../core/customization.js';
import { cubiesByHome, moveRotation } from '../app/model.js';

const AXES = ['x', 'y', 'z'];
// Sticker colours: white, red, green, yellow, orange, blue.
const CUBE_COLORS = {
  U: '#e9ecef', // white
  R: '#d22328', // red
  F: '#1a9e4f', // green
  D: '#f4cb1b', // yellow
  L: '#e5801b', // orange
  B: '#1f50c4', // blue
};
const CUBIE_SIZE = 1.0;
const CUBIE_RADIUS = 0.065;
const STICKER_SIZE = 0.828;
const STICKER_RADIUS = 0.095;
// Stickerless plastic tiles are flush to the cubie face and almost fill it,
// leaving just a narrow dark seam between neighbouring pieces.
const STICKERLESS_SIZE = 0.982;
const STICKERLESS_RADIUS = 0.082;
const HALF = CUBIE_SIZE / 2;
const STICKER_OFFSET = HALF + 0.003;
const STICKERLESS_OFFSET = HALF + 0.0012;
const RING_OFFSET = HALF + 0.0045;
const STICKERLESS_RING_OFFSET = HALF + 0.0027;
// A dark separator band tucked under the inner edge of the accent outline.
// It is only shown on faces where the chosen accent sits too close to the
// sticker colour (for example mint over the green face), keeping the accent
// colour intact while restoring outline contrast.
const RING_HALO_COLOR = 0x090b0d;
const RING_HALO_OFFSET_BELOW = 0.0004;
const HIGHLIGHT_COLOR = 0x3ecf8e;
const HIGHLIGHT_FADE_MS = 300;
const RING_INSET = 0.04;
// Frame-time clamp for rAF-driven motion: a slow frame or screenshot pause
// advances a turn by at most this much, so the slice never jumps mid-turn.
const MAX_FRAME_DT_MS = 40;
const BLACKOUT_STICKER_COLOR = 0x050607;
const BODY_BRIGHT = { color: 0x3c434b, roughness: 0.68, matteRoughness: 0.9 };
const BODY_DIM = { roughness: 0.78, matteRoughness: 0.96 };
const STICKER_BRIGHT_ROUGHNESS = 0.46;
const STICKER_DIM_ROUGHNESS = 0.66;
const STICKER_MATTE_ROUGHNESS = 0.86;
const STICKER_MATTE_DIM_ROUGHNESS = 0.94;
const RING_INSET_BASE = 0.04;
const DEFAULT_FINISH_DARKNESS = 70;
const DEFAULT_HIGHLIGHT_DIM = 38;

function parseHighlightColor(value, fallback = HIGHLIGHT_COLOR) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    try { return new THREE.Color(value); } catch (err) { /* fall through */ }
  }
  if (typeof value === 'string' && value.trim()) {
    try { return new THREE.Color(value.trim()); } catch (err) { /* fall through */ }
  }
  return new THREE.Color(fallback);
}
// Default speedcuber view: three-quarter from above-right so the top, front
// and right faces are visible (moves on U/F/R stay in view). Yellow-cross
// plans show white on top with green in front. White-cross plans are drawn
// turned 180 degrees around the front-back axis (z2): yellow on top, green in
// front, orange on the right - the standard algorithm/diagram frame.
const DEFAULT_ORBIT = { theta: 0.62, phi: 0.95, radius: 10.9 };
const MIN_RADIUS = 6.2;
const MAX_RADIUS = 14.5;
// Cursor tilt ("look at cursor") moves the preview camera around the default
// three-quarter angle toward the pointer: right/left turns the cube up to ~32°
// and top/bottom tilts it up to ~14°, while keeping U, F and R faces readable.
const LOOK_YAW_RANGE = 0.56;
const LOOK_PITCH_RANGE = 0.24;
const LOOK_THETA_MIN = 0.04;
const LOOK_THETA_MAX = 1.24;
const LOOK_PHI_MIN = 0.48;
const LOOK_PHI_MAX = 1.28;

function roundedRect(target, w, r) {
  const h = w / 2;
  target.moveTo(-h + r, -h);
  target.lineTo(h - r, -h);
  target.quadraticCurveTo(h, -h, h, -h + r);
  target.lineTo(h, h - r);
  target.quadraticCurveTo(h, h, h - r, h);
  target.lineTo(-h + r, h);
  target.quadraticCurveTo(-h, h, -h, h - r);
  target.lineTo(-h, -h + r);
  target.quadraticCurveTo(-h, -h, -h + r, -h);
  return target;
}

function roundedRectShape(w, r) {
  return roundedRect(new THREE.Shape(), w, r);
}

const _m4 = new THREE.Matrix4();
const _v = new THREE.Vector3();
function quaternionFromBases(local, world) {
  // R = W * L^T (orthonormal bases, columns = basis vectors).
  _m4.set(
    world[0][0] * local[0][0] + world[1][0] * local[1][0] + world[2][0] * local[2][0],
    world[0][0] * local[0][1] + world[1][0] * local[1][1] + world[2][0] * local[2][1],
    world[0][0] * local[0][2] + world[1][0] * local[1][2] + world[2][0] * local[2][2],
    0,
    world[0][1] * local[0][0] + world[1][1] * local[1][0] + world[2][1] * local[2][0],
    world[0][1] * local[0][1] + world[1][1] * local[1][1] + world[2][1] * local[2][1],
    world[0][1] * local[0][2] + world[1][1] * local[1][2] + world[2][1] * local[2][2],
    0,
    world[0][2] * local[0][0] + world[1][2] * local[1][0] + world[2][2] * local[2][0],
    world[0][2] * local[0][1] + world[1][2] * local[1][1] + world[2][2] * local[2][1],
    world[0][2] * local[0][2] + world[1][2] * local[1][2] + world[2][2] * local[2][2],
    0,
    0, 0, 0, 1,
  );
  const q = new THREE.Quaternion();
  q.setFromRotationMatrix(_m4);
  return q;
}

// Smooth cubic ease-in-out for turns (zero velocity at both ends).
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class CubeView {
  constructor(container, opts = {}) {
    this.container = container;
    this.onOrbit = opts.onOrbit || null;
    this.colorMap = opts.colorMap || CUBE_COLORS;
    this.cubeStyle = opts.cubeStyle === 'stickerless' ? 'stickerless' : 'stickered';
    const highlightOpts = opts.highlight && typeof opts.highlight === 'object' ? opts.highlight : {};
    const initialHighlight = highlightOpts.color === 'accent' ? opts.accentColor : highlightOpts.color;
    this.highlightColor = parseHighlightColor(initialHighlight, HIGHLIGHT_COLOR);
    this._ringThickness = Math.max(0.5, Math.min(2.5, Number(highlightOpts.thickness) || 1));
    this._dimLevel = Math.max(5, Math.min(80, Number(highlightOpts.dimLevel) || DEFAULT_HIGHLIGHT_DIM));
    const finishOpts = opts.finish && typeof opts.finish === 'object' ? opts.finish : {};
    this._finishDarkness = Math.max(0, Math.min(100, Number.isFinite(Number(finishOpts.darkness)) ? Number(finishOpts.darkness) : DEFAULT_FINISH_DARKNESS));
    this._gloss = finishOpts.gloss === undefined ? true : Boolean(finishOpts.gloss);
    this._accentColor = typeof opts.accentColor === 'string' ? opts.accentColor : null;
    this._paletteOverride = opts.palette && typeof opts.palette === 'object' ? opts.palette : null;
    // Preview viewer uses the same cube renderer with interaction off, an
    // optional pointer-driven cursor tilt, on-demand activation and framing.
    this.interactive = opts.interactive !== false;
    this.fixedFov = Number.isFinite(Number(opts.fov)) && Number(opts.fov) > 0 ? Number(opts.fov) : null;
    this._idleMotion = opts.idleMotion === 'tilt' ? 'tilt' : 'none';
    this._lookTarget = { x: 0, y: 0 };
    this._active = opts.active !== false;
    this._lastFrameNow = null;

    this._motionQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    this._reducedMotion = Boolean(this._motionQuery?.matches);
    this._onMotionPreferenceChange = (e) => {
      this._reducedMotion = Boolean(e.matches);
      if (this._reducedMotion && this._idleMotion === 'tilt') this._resetIdlePose();
      this._needsRender = true;
      this._kick();
    };

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    // Live rotated transforms must be depth-tested/sorted every frame; opaque
    // body and sticker materials write depth, transparent rings test against it.
    renderer.sortObjects = true;
    this.renderer = renderer;
    container.appendChild(renderer.domElement);
    renderer.domElement.classList.add('cube-canvas');
    if (this.interactive) {
      renderer.domElement.setAttribute('aria-label', '3D Rubik\'s cube view. Drag to rotate, scroll to zoom, double-click to reset the view.');
    } else {
      renderer.domElement.setAttribute('aria-hidden', 'true');
      renderer.domElement.style.pointerEvents = 'none';
    }

    const scene = new THREE.Scene();
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);

    // Studio rig attached to the camera so visible faces stay evenly lit at
    // every orbit angle, with a gentle top/front/right falloff so adjacent
    // faces read as separate planes while white stickers stay crisp.
    this.lightRig = new THREE.Group();
    scene.add(this.lightRig);
    this.lightRig.add(new THREE.HemisphereLight(0xffffff, 0x10151a, 0.78));
    const key = new THREE.DirectionalLight(0xfff5e8, 1.95);
    key.position.set(3.8, 6.4, 8.8);
    this.lightRig.add(key);
    const fill = new THREE.DirectionalLight(0xdbe8ff, 0.72);
    fill.position.set(-7.8, 2.0, 3.6);
    this.lightRig.add(fill);
    const low = new THREE.DirectionalLight(0xe4eeff, 0.3);
    low.position.set(-1.2, -8.2, 1.6);
    this.lightRig.add(low);
    const rim = new THREE.DirectionalLight(0xffffff, 0.42);
    rim.position.set(1.3, 0.3, -7.7);
    this.lightRig.add(rim);

    this.cubeRoot = new THREE.Group();
    scene.add(this.cubeRoot);
    this.cubeGroup = new THREE.Group();
    this.cubeRoot.add(this.cubeGroup);

    // Shared material palette. Every cubie owns cloned materials so its
    // brightness and accent outline can fade independently.
    this._refreshFinishColors();
    this.blackoutStickerColor = new THREE.Color(BLACKOUT_STICKER_COLOR);
    // 'dim' is the default soft dim used by the solver and non-F2L library
    // cases; 'blackout' is opt-in (F2L follow-along) and hides everything
    // except the highlighted pair.
    this._blackout = false;
    this.faceColors = {};
    for (const face of FACE_ORDER) {
      const custom = this._paletteOverride && typeof this._paletteOverride[face] === 'string' ? this._paletteOverride[face] : '';
      this.faceColors[face] = parseHighlightColor(custom, this.colorMap[face] || CUBE_COLORS[face]);
    }

    this.cubies = new Map(); // home key -> cubie record with own materials
    this.state = null;
    // Highlight set: cubie home keys that will still move in the remaining
    // algorithm. Non-empty => members stay bright with a mint edge ring while
    // everything else dims; empty => whole cube returns to full brightness.
    // Levels ease over HIGHLIGHT_FADE_MS so highlights peel off cleanly.
    this.highlight = new Set();
    this._highlightAnim = null;
    this._anim = null;
    this._buildCubies();

    // Camera orbit state (spherical around origin) with eased transitions.
    // `zoom` lets a small embedded viewer frame the cube tighter by shortening
    // the default camera radius without affecting wheel zoom limits.
    const baseOrbit = { ...DEFAULT_ORBIT };
    const zoom = Number(opts.zoom);
    if (Number.isFinite(zoom) && zoom > 0) baseOrbit.radius = DEFAULT_ORBIT.radius / zoom;
    this.baseOrbit = baseOrbit;
    this.orbit = { ...baseOrbit };
    this.targetOrbit = { ...baseOrbit };
    // Active pointer drag state lives on the instance so resetView() can end
    // an in-flight drag cleanly (e.g. when switching Trainer tabs mid-orbit).
    this._drag = { active: false, pointerId: null, lastX: 0, lastY: 0, el: null };
    // Whole-cube orientation: keep the cross being solved facing down by
    // default. `baseColor` is the colour on top at roll 0 (the solver and
    // trainer use white-up WCA states; the library uses yellow-up frames), and
    // `crossColor` selects which cross is being solved. A 180-degree roll
    // around the front-back axis (z2) flips top and bottom without changing
    // the front face. `crossFaceDown: false` flips the cube the other way so
    // the cross faces up.
    this.baseColor = opts.baseColor === 'yellow' ? 'yellow' : 'white';
    this.crossColor = opts.crossColor === 'white' || opts.crossColor === 'yellow' ? opts.crossColor : null;
    this.crossFaceDown = opts.crossFaceDown === undefined ? true : Boolean(opts.crossFaceDown);
    this.roll = this._targetRollForOrientation();
    this.targetRoll = this.roll;
    this.cubeRoot.rotation.x = 0;
    this.cubeRoot.rotation.z = this.roll;
    this._motionQuery?.addEventListener?.('change', this._onMotionPreferenceChange);
    this._applyCamera();
    if (this.interactive) this._bindPointer();

    this._needsRender = true;
    this._raf = 0;
    this._loop = this._loop.bind(this);
    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(container);
    this.resize();
    this._kick();
  }

  _refreshFinishColors() {
    const darkness = Math.max(0, Math.min(100, Number(this._finishDarkness ?? DEFAULT_FINISH_DARKNESS)));
    const scale = 1 - darkness / 100;
    this.bodyColor = new THREE.Color(BODY_BRIGHT.color).multiplyScalar(scale);
    const dimLevel = Math.max(5, Math.min(80, Number(this._dimLevel ?? DEFAULT_HIGHLIGHT_DIM))) / 100;
    // Body dim ratio tracks the sticker dim slider (about 0.67 at the default 38%).
    this.dimBodyColor = this.bodyColor.clone().multiplyScalar(0.5 + dimLevel * 0.45);
  }

  _ringInset() {
    const maxInset = Math.min(STICKER_SIZE, STICKERLESS_SIZE) / 2 - 0.12;
    return Math.max(0.012, Math.min(maxInset, RING_INSET_BASE * this._ringThickness));
  }

  _makeTileGeos(inset) {
    const ringShapeFor = (size, radius) => {
      // Outline ring: outer edge matches the tile exactly, with a rounded
      // hole leaving a clean accent border on the tile's rim.
      const shape = roundedRectShape(size, radius);
      shape.holes.push(roundedRect(
        new THREE.Path(),
        size - inset * 2,
        Math.max(0.02, radius - inset),
      ));
      return new THREE.ShapeGeometry(shape, 6);
    };
    // Separator halo sits just inside the accent ring's inner edge. Its width
    // scales gently with outline thickness so the contrast band stays modest.
    const haloWidth = Math.min(0.035, Math.max(0.012, inset * 0.45));
    const haloShapeFor = (size, radius) => {
      const outerSize = size - inset * 2;
      const outerRadius = Math.max(0.02, radius - inset);
      const shape = roundedRectShape(outerSize, outerRadius);
      shape.holes.push(roundedRect(
        new THREE.Path(),
        outerSize - haloWidth * 2,
        Math.max(0.02, outerRadius - haloWidth),
      ));
      return new THREE.ShapeGeometry(shape, 6);
    };
    return {
      stickered: {
        sticker: new THREE.ShapeGeometry(roundedRectShape(STICKER_SIZE, STICKER_RADIUS), 6),
        ring: ringShapeFor(STICKER_SIZE, STICKER_RADIUS),
        halo: haloShapeFor(STICKER_SIZE, STICKER_RADIUS),
        stickerOffset: STICKER_OFFSET,
        ringOffset: RING_OFFSET,
        haloOffset: RING_OFFSET - RING_HALO_OFFSET_BELOW,
      },
      stickerless: {
        sticker: new THREE.ShapeGeometry(roundedRectShape(STICKERLESS_SIZE, STICKERLESS_RADIUS), 6),
        ring: ringShapeFor(STICKERLESS_SIZE, STICKERLESS_RADIUS),
        halo: haloShapeFor(STICKERLESS_SIZE, STICKERLESS_RADIUS),
        stickerOffset: STICKERLESS_OFFSET,
        ringOffset: STICKERLESS_RING_OFFSET,
        haloOffset: STICKERLESS_RING_OFFSET - RING_HALO_OFFSET_BELOW,
      },
    };
  }

  _buildCubies() {
    const bodyGeo = new RoundedBoxGeometry(CUBIE_SIZE, CUBIE_SIZE, CUBIE_SIZE, 4, CUBIE_RADIUS);
    // Both tile styles share one cubie body; switching style swaps the tile
    // geometry and its height above the plastic without rebuilding the cube.
    this._tileGeos = this._makeTileGeos(this._ringInset());
    const metrics = this._tileGeos[this.cubeStyle];
    const zAxis = new THREE.Vector3(0, 0, 1);

    const addCubie = (key, localNormals) => {
      const group = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: this.bodyColor.clone(),
        roughness: BODY_BRIGHT.roughness,
        metalness: 0.0,
        transparent: false,
        depthTest: true,
        depthWrite: true,
      });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      group.add(body);
      // One ring material per cubie so its outline can fade independently.
      const ringMat = new THREE.MeshBasicMaterial({
        color: this.highlightColor.clone(),
        toneMapped: false,
        transparent: true,
        opacity: 0,
        depthTest: true,
        depthWrite: false,
      });
      // Dark separator halo used only on faces where the accent and sticker
      // hues are too close. Shares the ring fade so both appear together.
      const haloMat = new THREE.MeshBasicMaterial({
        color: RING_HALO_COLOR,
        toneMapped: false,
        transparent: true,
        opacity: 0,
        depthTest: true,
        depthWrite: false,
      });
      const stickers = [];
      const rings = [];
      const halos = [];
      for (const normal of localNormals) {
        const face = FACE_ORDER.find((f) => NORMAL[f].every((v, i) => v === normal[i]));
        const n = new THREE.Vector3(normal[0], normal[1], normal[2]);
        const q = new THREE.Quaternion().setFromUnitVectors(zAxis, n);
        const brightColor = this.faceColors[face].clone();
        const dimColor = brightColor.clone().multiplyScalar(this._dimLevel / 100);
        const blackoutColor = this.blackoutStickerColor;
        const stickerMat = new THREE.MeshStandardMaterial({
          color: brightColor.clone(),
          roughness: this._gloss ? STICKER_BRIGHT_ROUGHNESS : STICKER_MATTE_ROUGHNESS,
          metalness: 0.0,
          emissive: brightColor.clone().multiplyScalar(0.035),
          transparent: false,
          depthTest: true,
          depthWrite: true,
        });
        const sticker = new THREE.Mesh(metrics.sticker, stickerMat);
        sticker.position.copy(n).multiplyScalar(metrics.stickerOffset);
        sticker.quaternion.copy(q);
        group.add(sticker);
        const halo = new THREE.Mesh(metrics.halo, haloMat);
        halo.position.copy(n).multiplyScalar(metrics.haloOffset);
        halo.quaternion.copy(q);
        halo.renderOrder = 1;
        halo.visible = false;
        group.add(halo);
        const ring = new THREE.Mesh(metrics.ring, ringMat);
        ring.position.copy(n).multiplyScalar(metrics.ringOffset);
        ring.quaternion.copy(q);
        ring.renderOrder = 2;
        ring.visible = false;
        group.add(ring);
        stickers.push({ mesh: sticker, face, mat: stickerMat, brightColor, dimColor, blackoutColor, halo, needsHalo: false });
        rings.push(ring);
        halos.push(halo);
      }
      this.cubeGroup.add(group);
      this.cubies.set(key, {
        group, body, bodyMat, stickers, rings, halos, ringMat, haloMat, curPos: [0, 0, 0],
        curBright: 1, curRing: 0, fromBright: 1, fromRing: 0, targetBright: 1, targetRing: 0,
      });
    };

    for (let i = 0; i < 8; i++) {
      addCubie(`c${i}`, CORNER_DEFS[i].faces.map((f) => NORMAL[f]));
    }
    for (let i = 0; i < 12; i++) {
      addCubie(`e${i}`, EDGE_DEFS[i].faces.map((f) => NORMAL[f]));
    }
    for (let i = 0; i < 6; i++) addCubie(`m${i}`, [NORMAL[FACE_ORDER[i]]]);
    this._refreshRingSeparation();
  }

  _refreshRingSeparation() {
    const highlightHex = `#${this.highlightColor.getHexString()}`;
    for (const c of this.cubies.values()) {
      for (const s of c.stickers) {
        const stickerHex = `#${s.brightColor.getHexString()}`;
        s.needsHalo = outlineNeedsSeparation(highlightHex, stickerHex);
      }
    }
  }

  _applyCamera() {
    const { theta, phi, radius } = this.orbit;
    const sp = Math.sin(phi);
    this.camera.position.set(radius * sp * Math.sin(theta), radius * Math.cos(phi), radius * sp * Math.cos(theta));
    this.camera.lookAt(-0.12, -0.255, 0);
    // Carry the light rig with the camera so lighting never depends on which
    // side of the cube is facing the viewer.
    this.lightRig.position.copy(this.camera.position);
    this.lightRig.quaternion.copy(this.camera.quaternion);
  }

  _bindPointer() {
    const el = this.renderer.domElement;
    const drag = this._drag;
    drag.el = el;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      drag.active = true;
      drag.pointerId = e.pointerId;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      drag.el = el;
      try { el.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
      el.classList.add('dragging');
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      this.targetOrbit.theta -= dx * 0.0085;
      this.targetOrbit.phi = Math.max(0.22, Math.min(Math.PI - 0.22, this.targetOrbit.phi - dy * 0.0085));
      this._needsRender = true;
      this._kick();
      this.onOrbit?.();
    });
    const end = (e) => {
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      this._endDrag();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = Math.exp(e.deltaY * 0.0011);
      this.targetOrbit.radius = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, this.targetOrbit.radius * factor));
      this._needsRender = true;
      this._kick();
      this.onOrbit?.();
    }, { passive: false });
    el.addEventListener('dblclick', () => this.resetView());
  }

  /** Cancel an in-flight pointer orbit and release capture/classes. */
  _endDrag() {
    const drag = this._drag;
    if (!drag) return;
    const wasActive = drag.active;
    const el = drag.el;
    const pointerId = drag.pointerId;
    drag.active = false;
    drag.pointerId = null;
    if (el) {
      if (wasActive && pointerId !== null && pointerId !== undefined) {
        try { el.releasePointerCapture?.(pointerId); } catch { /* ignore */ }
      }
      el.classList.remove('dragging');
    }
  }

  /** Swing the camera to the opposite side (top view <-> bottom view). */
  flipView() {
    const t = this.targetOrbit;
    t.phi = Math.PI - t.phi;
    t.phi = Math.max(0.22, Math.min(Math.PI - 0.22, t.phi));
    this._needsRender = true;
    this._kick();
  }

  /** Target roll (0 or π) that puts the active cross on the requested face. */
  _targetRollForOrientation() {
    if (!this.crossColor) return 0;
    const crossOnTopAtRoll0 = this.crossColor === this.baseColor;
    const wantCrossOnTop = !this.crossFaceDown;
    return crossOnTopAtRoll0 !== wantCrossOnTop ? Math.PI : 0;
  }

  _updateOrientation({ snap = false } = {}) {
    const next = this._targetRollForOrientation();
    const changed = this.targetRoll !== next;
    this.targetRoll = next;
    if (snap) {
      this.roll = next;
      this.cubeRoot.rotation.x = 0;
      this.cubeRoot.rotation.z = this.roll;
      this._needsRender = true;
      this._kick();
    } else if (changed) {
      this._needsRender = true;
      this._kick();
    }
  }

  /** Colour shown on top at roll 0 ('white' WCA frame or 'yellow' library frame). */
  setBaseColor(color) {
    const next = color === 'yellow' ? 'yellow' : 'white';
    if (this.baseColor === next) return;
    this.baseColor = next;
    this._updateOrientation();
  }

  /** Flip the cube so the active cross faces down (default) or up. */
  setCrossFaceDown(on = true) {
    const next = Boolean(on);
    if (this.crossFaceDown === next) return;
    this.crossFaceDown = next;
    this._updateOrientation();
  }

  /**
   * Pick the active cross colour and roll the cube so it faces down (or up
   * when `crossFaceDown` is off). Changing colour also resets the camera;
   * keeping the same colour still re-checks the orientation.
   */
  setCrossColor(color) {
    const next = color === 'white' || color === 'yellow' ? color : null;
    const changed = this.crossColor !== next;
    this.crossColor = next;
    if (changed) this.resetView();
    else this._updateOrientation();
  }

  /**
   * Restore the canonical framing and orientation immediately: cancels any
   * active drag, clears zoom/orbit easing, resets cursor look, and snaps the
   * whole-cube roll to the current cross-face orientation (Settings > Cube
   * cross-face-down rule included).
   */
  resetView() {
    this._endDrag();
    const base = this.baseOrbit;
    for (const key of ['theta', 'phi', 'radius']) {
      this.orbit[key] = base[key];
      this.targetOrbit[key] = base[key];
    }
    this.targetRoll = this._targetRollForOrientation();
    this.roll = this.targetRoll;
    this.cubeRoot.rotation.x = 0;
    this.cubeRoot.rotation.z = this.roll;
    this._lookTarget.x = 0;
    this._lookTarget.y = 0;
    this._needsRender = true;
    this._applyCamera();
    if (this._active) {
      try {
        this.renderer.render(this.scene, this.camera);
        this._needsRender = false;
      } catch { /* renderer may be mid-teardown */ }
    }
  }

  /** Move the camera straight back to the canonical framing (no easing). */
  _resetIdlePose() {
    const base = this.baseOrbit;
    for (const key of ['theta', 'phi', 'radius']) {
      this.orbit[key] = base[key];
      this.targetOrbit[key] = base[key];
    }
    this._needsRender = true;
    this._kick();
  }

  /**
   * Point the preview cube at a normalized pointer position (-1..1 on each
   * axis; -1 is left/top, +1 is right/bottom). The camera eases toward the
   * resulting look angle while idleMotion is 'tilt'. Static mode ignores it.
   */
  setLookTarget(x = 0, y = 0) {
    const nx = Math.max(-1, Math.min(1, Number.isFinite(Number(x)) ? Number(x) : 0));
    const ny = Math.max(-1, Math.min(1, Number.isFinite(Number(y)) ? Number(y) : 0));
    if (this._lookTarget.x === nx && this._lookTarget.y === ny) return;
    this._lookTarget.x = nx;
    this._lookTarget.y = ny;
    this._needsRender = true;
    this._kick();
  }

  /** Reset the cursor look target and snap the camera to the canonical pose. */
  resetIdlePose() {
    this._lookTarget.x = 0;
    this._lookTarget.y = 0;
    this._resetIdlePose();
  }

  /**
   * Idle preview motion: 'none' holds the static three-quarter angle; 'tilt'
   * turns the cube toward the pointer target set by setLookTarget(). Reduced
   * motion (OS or app class) suppresses cursor tilt and holds the static pose.
   */
  setIdleMotion(mode = 'none') {
    const next = mode === 'tilt' ? 'tilt' : 'none';
    if (this._idleMotion === next) return;
    this._idleMotion = next;
    this._resetIdlePose();
  }

  /** Pause/resume the shared rAF loop while a preview is hidden. */
  setActive(active = true) {
    const next = active !== false;
    if (this._active === next) return;
    this._active = next;
    if (next) {
      this._lastFrameNow = null;
      this._needsRender = true;
      this._kick();
    } else {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    // Refresh the backing-store scale on resize (and when the window moves to
    // a different-DPI display) so the cube stays crisp but never wastes pixels.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the cube comfortably framed in narrow/wide containers.
    const minDim = Math.min(w, h);
    this.camera.fov = this.fixedFov || (minDim < 320 ? 41 : 34);
    this.camera.updateProjectionMatrix();
    this._needsRender = true;
    this._kick();
  }

  _kick() {
    if (!this._active || this._raf) return;
    this._raf = requestAnimationFrame(this._loop);
  }

  _loop(now) {
    this._raf = 0;
    if (!this._active) return;
    const dt = this._lastFrameNow === null ? 0 : Math.min(MAX_FRAME_DT_MS, Math.max(0, now - this._lastFrameNow));
    this._lastFrameNow = now;

    const o = this.orbit;
    const t = this.targetOrbit;
    let moved = false;
    const k = 0.24;

    const reduced = this._prefersReducedMotion();
    if (this._idleMotion === 'tilt') {
      if (!reduced && !this._anim) {
        // Cursor tilt: orbit offset from the default framing toward the
        // pointer (pointer right turns the front face right, pointer top
        // tilts it upward). The easing loop below smooths the motion.
        const base = this.baseOrbit;
        const lx = this._lookTarget.x;
        const ly = this._lookTarget.y;
        t.theta = Math.max(LOOK_THETA_MIN, Math.min(LOOK_THETA_MAX, base.theta - lx * LOOK_YAW_RANGE));
        t.phi = Math.max(LOOK_PHI_MIN, Math.min(LOOK_PHI_MAX, base.phi - ly * LOOK_PITCH_RANGE));
        t.radius = base.radius;
      } else if (reduced && !this._anim) {
        // Reduced motion holds the canonical static 3/4 pose.
        const base = this.baseOrbit;
        if (o.theta !== base.theta || o.phi !== base.phi || o.radius !== base.radius
          || t.theta !== base.theta || t.phi !== base.phi || t.radius !== base.radius) {
          o.theta = t.theta = base.theta;
          o.phi = t.phi = base.phi;
          o.radius = t.radius = base.radius;
          moved = true;
        }
      }
    }
    // Ease camera orbit toward the target.
    for (const key of ['theta', 'phi', 'radius']) {
      const d = t[key] - o[key];
      if (Math.abs(d) > 1e-4) {
        o[key] += d * k;
        moved = true;
      } else {
        // Draw the final snapped step too; otherwise the last painted frame
        // keeps a sub-1e-4 offset from the canonical pose.
        if (o[key] !== t[key]) moved = true;
        o[key] = t[key];
      }
    }
    // Ease the whole-cube roll that puts yellow or white on top.
    const rollDelta = this.targetRoll - this.roll;
    if (Math.abs(rollDelta) > 1e-4) {
      this.roll += rollDelta * k;
      this.cubeRoot.rotation.x = 0;
      this.cubeRoot.rotation.z = this.roll;
      moved = true;
    } else {
      if (this.roll !== this.targetRoll) moved = true;
      this.roll = this.targetRoll;
      this.cubeRoot.rotation.x = 0;
      this.cubeRoot.rotation.z = this.roll;
    }
    // Advance an in-flight move turn. The clock is anchored on the first
    // requestAnimationFrame callback (not inside the click handler), so the
    // first painted frame is exactly 0 degrees and the turn starts smoothly
    // on the following frame. Per-frame time is clamped so a render hiccup can
    // never teleport the slice halfway through the turn.
    let animating = false;
    const anim = this._anim;
    if (anim) {
      if (anim.t0 === null) {
        anim.t0 = now;
        anim.last = now;
        anim.elapsed = 0;
      } else {
        const dt = Math.min(MAX_FRAME_DT_MS, Math.max(0, now - anim.last));
        anim.last = now;
        anim.elapsed = Math.min(anim.dur, anim.elapsed + dt);
      }
      const raw = anim.dur > 0 ? Math.min(1, Math.max(0, anim.elapsed / anim.dur)) : 1;
      const eased = easeInOut(raw);
      anim.pivot.rotation[anim.axis] = anim.total * eased;
      anim.onProgress?.(eased);
      animating = true;
      if (raw >= 1) anim.finish(true, now);
    }
    const highlighting = this._stepHighlight(now);
    if (moved || animating || highlighting || this._needsRender) {
      this._applyCamera();
      this.renderer.render(this.scene, this.camera);
      this._needsRender = false;
    }
    if (
      this._anim || this._highlightAnim || this._needsRender
      || this.orbit.theta !== this.targetOrbit.theta
      || this.orbit.phi !== this.targetOrbit.phi
      || this.orbit.radius !== this.targetOrbit.radius
      || this.roll !== this.targetRoll
    ) {
      this._kick();
    }
  }

  /** Switch between a classic stickered cube and a stickerless plastic cube. */
  setCubeStyle(style = 'stickered') {
    const next = style === 'stickerless' ? 'stickerless' : 'stickered';
    if (this.cubeStyle === next) return;
    this.cubeStyle = next;
    this._applyTileGeometry();
  }

  _applyTileGeometry() {
    const metrics = this._tileGeos && this._tileGeos[this.cubeStyle];
    if (!metrics) return;
    for (const c of this.cubies.values()) {
      for (let i = 0; i < c.stickers.length; i++) {
        const mesh = c.stickers[i].mesh;
        const dir = _v.copy(mesh.position).normalize();
        mesh.geometry = metrics.sticker;
        mesh.position.copy(dir).multiplyScalar(metrics.stickerOffset);
        const ring = c.rings[i];
        if (ring) {
          ring.geometry = metrics.ring;
          ring.position.copy(dir).multiplyScalar(metrics.ringOffset);
        }
        const halo = c.stickers[i].halo;
        if (halo) {
          halo.geometry = metrics.halo;
          halo.position.copy(dir).multiplyScalar(metrics.haloOffset);
        }
      }
    }
    this._needsRender = true;
    this._kick();
  }

  /** Replace sticker colors (U/D/F/B/L/R hex strings) at runtime. */
  setFacePalette(palette) {
    if (!palette || typeof palette !== 'object') return;
    let changed = false;
    for (const face of FACE_ORDER) {
      const raw = palette[face];
      if (typeof raw !== 'string' || !raw.trim()) continue;
      let parsed;
      try {
        parsed = new THREE.Color(raw.trim());
      } catch (err) {
        continue;
      }
      if (!this.faceColors[face].equals(parsed)) {
        this.faceColors[face].copy(parsed);
        changed = true;
      }
    }
    if (!changed) return;
    for (const c of this.cubies.values()) {
      for (const s of c.stickers) {
        s.brightColor.copy(this.faceColors[s.face] || this.blackoutStickerColor);
        s.dimColor.copy(s.brightColor).multiplyScalar(this._dimLevel / 100);
      }
    }
    this._refreshRingSeparation();
    for (const c of this.cubies.values()) this._applyCubieHighlight(c);
    this._needsRender = true;
    this._kick();
  }

  /** Plastic / gap darkness (0..100) and gloss (true) vs matte (false) finish. */
  setFinish(finish = {}) {
    let changed = false;
    if (finish.darkness !== undefined) {
      const d = Number(finish.darkness);
      if (Number.isFinite(d)) {
        const next = Math.max(0, Math.min(100, d));
        if (next !== this._finishDarkness) { this._finishDarkness = next; changed = true; }
      }
    }
    if (finish.gloss !== undefined) {
      const next = Boolean(finish.gloss);
      if (next !== this._gloss) { this._gloss = next; changed = true; }
    }
    if (!changed) return;
    this._refreshFinishColors();
    for (const c of this.cubies.values()) this._applyCubieHighlight(c);
    this._needsRender = true;
    this._kick();
  }

  /** Accent color for the highlight outline (CSS color string or hex number). */
  setHighlightColor(color) {
    const next = parseHighlightColor(color, this.highlightColor.getHex());
    if (next.equals(this.highlightColor)) return;
    this.highlightColor.copy(next);
    for (const c of this.cubies.values()) c.ringMat.color.copy(this.highlightColor);
    this._refreshRingSeparation();
    for (const c of this.cubies.values()) this._applyCubieHighlight(c);
    this._needsRender = true;
    this._kick();
  }

  /** Outline thickness multiplier (0.5..2.5). Rebuilds shared ring geometry. */
  setHighlightThickness(thickness) {
    const n = Number(thickness);
    if (!Number.isFinite(n)) return;
    const next = Math.max(0.5, Math.min(2.5, n));
    if (Math.abs(next - this._ringThickness) < 1e-6) return;
    this._ringThickness = next;
    const old = this._tileGeos;
    this._tileGeos = this._makeTileGeos(this._ringInset());
    this._applyTileGeometry();
    if (old) {
      for (const metrics of Object.values(old)) {
        metrics.sticker?.dispose();
        metrics.ring?.dispose();
        metrics.halo?.dispose();
      }
    }
  }

  /** How much non-highlighted stickers darken (5..80, default 38). */
  setDimLevel(percent) {
    const n = Number(percent);
    if (!Number.isFinite(n)) return;
    const next = Math.max(5, Math.min(80, n));
    if (Math.abs(next - this._dimLevel) < 1e-6) return;
    this._dimLevel = next;
    this._refreshFinishColors();
    for (const c of this.cubies.values()) {
      for (const s of c.stickers) s.dimColor.copy(s.brightColor).multiplyScalar(this._dimLevel / 100);
      this._applyCubieHighlight(c);
    }
    this._needsRender = true;
    this._kick();
  }

  /**
   * Apply the cube section of the saved customization. `accentColor` resolves
   * the special 'accent' highlight color (theme accent).
   */
  applyCubeCustomization(cube, accentColor = null) {
    if (accentColor) this._accentColor = accentColor;
    if (!cube || typeof cube !== 'object') return;
    if (cube.palette) this.setFacePalette(cube.palette);
    if (cube.finish) this.setFinish(cube.finish);
    const hl = cube.highlight;
    if (hl && typeof hl === 'object') {
      if (hl.color !== undefined) {
        const resolved = hl.color === 'accent' ? this._accentColor : hl.color;
        if (resolved !== null && resolved !== undefined) this.setHighlightColor(resolved);
      }
      if (hl.thickness !== undefined) this.setHighlightThickness(hl.thickness);
      if (hl.dimLevel !== undefined) this.setDimLevel(hl.dimLevel);
    }
    if (cube.crossFaceDown !== undefined) this.setCrossFaceDown(cube.crossFaceDown);
  }

  /** Snap all cubies to the given facelet string (no animation). */
  setFacelets(facelets, highlightKeys = null) {
    const model = cubiesByHome(facelets);
    if (!model) return;
    for (const [key, info] of model) {
      const c = this.cubies.get(key);
      if (!c) continue;
      c.group.position.set(info.pos[0], info.pos[1], info.pos[2]);
      if (info.kind === 'center') {
        const from = _v.set(info.local[0][0], info.local[0][1], info.local[0][2]).normalize();
        const to = new THREE.Vector3(info.world[0][0], info.world[0][1], info.world[0][2]);
        c.group.quaternion.setFromUnitVectors(from, to);
      } else {
        c.group.quaternion.copy(quaternionFromBases(info.local, info.world));
      }
      c.group.scale.setScalar(1);
      // Store current world position for animation predicates.
      c.curPos = info.pos;
    }
    this.state = facelets;
    if (Array.isArray(highlightKeys)) this.setHighlight(highlightKeys);
    this._needsRender = true;
    this._kick();
  }

  _applyCubieHighlight(c) {
    const b = c.curBright;
    const bodyBrightRough = this._gloss ? BODY_BRIGHT.roughness : BODY_BRIGHT.matteRoughness;
    const bodyDimRough = this._gloss ? BODY_DIM.roughness : BODY_DIM.matteRoughness;
    const stickerBrightRough = this._gloss ? STICKER_BRIGHT_ROUGHNESS : STICKER_MATTE_ROUGHNESS;
    const stickerDimRough = this._gloss ? STICKER_DIM_ROUGHNESS : STICKER_MATTE_DIM_ROUGHNESS;
    c.bodyMat.color.copy(this.dimBodyColor).lerp(this.bodyColor, b);
    c.bodyMat.roughness = bodyDimRough + (bodyBrightRough - bodyDimRough) * b;
    for (const s of c.stickers) {
      const dimColor = this._blackout ? s.blackoutColor : s.dimColor;
      s.mat.color.copy(dimColor).lerp(s.brightColor, b);
      s.mat.emissive.copy(s.brightColor).multiplyScalar((this._gloss ? 0.035 : 0.02) * b);
      s.mat.roughness = stickerDimRough + (stickerBrightRough - stickerDimRough) * b;
    }
    const r = Math.min(1, Math.max(0, c.curRing));
    c.ringMat.opacity = r;
    c.haloMat.opacity = r * 0.88;
    const showRing = r > 0.004;
    for (const ring of c.rings) ring.visible = showRing;
    for (const s of c.stickers) s.halo.visible = showRing && s.needsHalo;
  }

  /**
   * Choose how non-highlighted cubies are drawn: 'dim' keeps their colours at
   * reduced brightness (solver, OLL/PLL follow-along); 'blackout' hides them
   * almost completely (F2L follow-along only).
   */
  setDimMode(mode = 'dim') {
    const blackout = mode === 'blackout';
    if (this._blackout === blackout) return;
    this._blackout = blackout;
    for (const c of this.cubies.values()) this._applyCubieHighlight(c);
    this._needsRender = true;
    this._kick();
  }

  /**
   * Highlight the cubies that are still going to move (stable home keys).
   * Non-empty keys: members stay at full brightness with a mint edge ring and
   * every other cubie dims. Empty keys: the whole cube eases back to full
   * brightness with no rings (solved state). Pass `{ immediate: true }` to
   * snap instead of fading over ~300 ms.
   */
  setHighlight(keys = [], { immediate = false } = {}) {
    const nextSet = keys instanceof Set ? new Set(keys) : new Set(keys || []);
    const dim = nextSet.size > 0;
    const targetsDiffer = Array.from(this.cubies.entries()).some(([key, c]) => {
      const tBright = dim ? (nextSet.has(key) ? 1 : 0) : 1;
      const tRing = nextSet.has(key) ? 1 : 0;
      return c.targetBright !== tBright || c.targetRing !== tRing;
    });
    this.highlight = nextSet;
    for (const [key, c] of this.cubies) {
      c._nextBright = dim ? (nextSet.has(key) ? 1 : 0) : 1;
      c._nextRing = nextSet.has(key) ? 1 : 0;
    }
    if (immediate || this._prefersReducedMotion()) {
      this._highlightAnim = null;
      for (const c of this.cubies.values()) {
        c.fromBright = c.targetBright = c._nextBright;
        c.fromRing = c.targetRing = c._nextRing;
        c.curBright = c.targetBright;
        c.curRing = c.targetRing;
        this._applyCubieHighlight(c);
      }
      this._needsRender = true;
      this._kick();
      return;
    }
    // Same targets while a fade is already running: let it continue smoothly.
    if (!targetsDiffer) return;
    for (const c of this.cubies.values()) {
      c.fromBright = c.curBright;
      c.fromRing = c.curRing;
      c.targetBright = c._nextBright;
      c.targetRing = c._nextRing;
    }
    // Anchor the fade to the first rAF callback after the target changes.
    this._highlightAnim = { t0: null, last: null, elapsed: 0, dur: HIGHLIGHT_FADE_MS };
    this._needsRender = true;
    this._kick();
  }

  _stepHighlight(now) {
    const anim = this._highlightAnim;
    if (!anim) return false;
    if (anim.t0 === null) {
      anim.t0 = now;
      anim.last = now;
      anim.elapsed = 0;
    } else {
      const dt = Math.min(MAX_FRAME_DT_MS, Math.max(0, now - anim.last));
      anim.last = now;
      anim.elapsed = Math.min(anim.dur, anim.elapsed + dt);
    }
    const raw = anim.dur > 0 ? Math.min(1, Math.max(0, anim.elapsed / anim.dur)) : 1;
    const t = easeInOut(raw);
    for (const c of this.cubies.values()) {
      if (raw >= 1) {
        c.curBright = c.targetBright;
        c.curRing = c.targetRing;
      } else {
        c.curBright = c.fromBright + (c.targetBright - c.fromBright) * t;
        c.curRing = c.fromRing + (c.targetRing - c.fromRing) * t;
      }
      this._applyCubieHighlight(c);
    }
    if (raw >= 1) this._highlightAnim = null;
    this._needsRender = true;
    return raw < 1;
  }

  _prefersReducedMotion() {
    return this._reducedMotion
      || Boolean(document.documentElement?.classList.contains('reduce-motion'));
  }

  /**
   * Animate a single move from the current state, then snap to `nextFacelets`.
   * Returns a Promise resolved when the cube has snapped to the new state.
   * Works for any move the engine knows, including inverse moves, so stepping
   * backward animates exactly like stepping forward. Double turns run as one
   * continuous 180-degree rotation. `onProgress` receives the eased rotation
   * fraction (0..1) every frame so the scrub bar can follow the turn.
   */
  animateMove(moveName, nextFacelets, durationMs, highlightKeys = null, onProgress = null) {
    return this.animateSequence([{
      move: moveName,
      facelets: nextFacelets,
      duration: durationMs,
      highlightKeys,
      onProgress,
    }]);
  }

  /**
   * Play a list of adjacent turns back-to-back inside the shared rAF loop.
   * Each step is `{ move, facelets, duration, highlightKeys?, onProgress? }`.
   * The next turn is prepared synchronously when the previous one lands, so
   * there is no caller/render round-trip (and no gap) between turns. Resolves
   * after the final step lands; `finishAnimation()` cancels remaining steps
   * and snaps the current one.
   */
  animateSequence(steps) {
    const list = (Array.isArray(steps) ? steps : []).filter(Boolean);
    if (!list.length) return Promise.resolve();
    return new Promise((resolve) => {
      let index = 0;
      // `seedNow` comes from the rAF frame that just landed the previous
      // step, so the next turn starts advancing on the very next frame with
      // no gap frame between turns.
      const runNext = (seedNow = null) => {
        if (index >= list.length) {
          resolve();
          return;
        }
        const step = list[index++];
        this._beginTurn(step, (completed, landedAt = null) => {
          if (completed) runNext(landedAt);
          else resolve();
        }, seedNow);
      };
      runNext();
    });
  }

  _beginTurn(step, done, seedNow = null) {
    if (this._anim) this.finishAnimation();
    const rot = moveRotation(step.move);
    const dur = Math.max(0, Number(step.duration) || 0);
    const nextFacelets = step.facelets;
    const highlightKeys = step.highlightKeys;
    const onProgress = typeof step.onProgress === 'function' ? step.onProgress : null;
    // A getter lets the caller decide the landing highlights at settle time
    // (e.g. the follow-along highlight toggle flipped mid-turn).
    const resolveHighlightKeys = () => (typeof highlightKeys === 'function' ? highlightKeys() : highlightKeys);
    const snap = () => {
      onProgress?.(1);
      this.setFacelets(nextFacelets, resolveHighlightKeys());
    };
    if (!rot || dur < 20 || this._prefersReducedMotion()) {
      snap();
      done(true);
      return;
    }
    // Select every cubie currently inside a turning layer, including the
    // center caps: face turns spin the face centre in place, while slice,
    // wide and whole-cube turns carry their centres around the axis as part
    // of the rotating layer (keeping the moving stickers together as one
    // solid strip instead of letting edges pass through a stationary centre).
    const selected = [];
    for (const [, c] of this.cubies) {
      if (rot.select(c.curPos)) selected.push(c);
    }
    if (selected.length === 0) {
      snap();
      done(true);
      return;
    }
    const pivot = new THREE.Group();
    this.cubeGroup.add(pivot);
    // Move selected cubies under the pivot (pivot starts at identity, so
    // local transforms are preserved; cubeGroup is also at identity).
    for (const c of selected) pivot.add(c.group);
    const axis = AXES[rot.axisIdx];
    const total = (rot.angle * Math.PI) / 180;
    let finished = false;
    const finish = (completed = true, landedAt = null) => {
      if (finished) return;
      finished = true;
      if (this._anim && this._anim.finish === finish) this._anim = null;
      pivot.rotation.set(0, 0, 0);
      for (const c of selected) this.cubeGroup.add(c.group);
      this.cubeGroup.remove(pivot);
      onProgress?.(1);
      this.setFacelets(nextFacelets, resolveHighlightKeys());
      done(Boolean(completed), landedAt);
    };
    this._anim = {
      pivot,
      axis,
      total,
      t0: seedNow,
      last: seedNow,
      elapsed: 0,
      dur,
      finish,
      onProgress,
    };
    this._needsRender = true;
    this._kick();
  }

  /** Snap any in-flight animation to its end state and cancel queued steps. */
  finishAnimation() {
    if (this._anim) this._anim.finish(false);
  }

  dispose() {
    this._active = false;
    this._endDrag();
    cancelAnimationFrame(this._raf);
    this._raf = 0;
    this._motionQuery?.removeEventListener?.('change', this._onMotionPreferenceChange);
    this._resizeObserver?.disconnect();
    this.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    for (const metrics of Object.values(this._tileGeos || {})) {
      metrics.sticker?.dispose();
      metrics.ring?.dispose();
      metrics.halo?.dispose();
    }
    // Release the WebGL context immediately (shared preview must never leave
    // a stale context behind if the library view is torn down).
    this.renderer.forceContextLoss?.();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
