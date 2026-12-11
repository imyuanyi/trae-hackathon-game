/*
 * 迷你 3D 游戏引擎（基于 Three.js）
 * - 渲染器自适应窗口、阴影、高清屏（像素比最高 2，照顾手机性能）
 * - 固定步长游戏循环（60 次/秒更新，手感不随帧率变化）
 * - 输入：键盘 + 触屏按键，支持 down / pressed / released
 * - 音效：WebAudio 合成，不需要音频文件
 * - 手感工具：镜头震动、顿帧（hitstop）、3D 粒子
 * - 界面：DOM 叠加层（HUD、标题、结算），中文清晰
 * - 存档：localStorage
 *
 * 游戏逻辑写在 game.js，一般不用改这个文件。
 */
import * as THREE from 'three';
import { updateTweens, clearTweens } from './kit/tween.js';
import { createDebug } from './kit/debug.js';

export const G = { time: 0 };
window.G = G; // 方便在浏览器控制台里调试：G.current 是当前场景

// ---------------- 小工具 ----------------
G.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
G.lerp = (a, b, t) => a + (b - a) * t;
/** 帧率无关的平滑跟随：每秒靠近 speed 的比例 */
G.damp = (a, b, speed, dt) => G.lerp(a, b, 1 - Math.exp(-speed * dt));
G.approach = (v, target, delta) =>
  v < target ? Math.min(v + delta, target) : Math.max(v - delta, target);
G.rand = (a, b) => a + Math.random() * (b - a);

// ---------------- 存档 ----------------
const SAVE_PREFIX = 'mygame:'; // 换游戏时改个前缀，避免和别的游戏串档
G.save = (key, value) => {
  try { localStorage.setItem(SAVE_PREFIX + key, JSON.stringify(value)); } catch (e) {}
};
G.load = (key, fallback) => {
  try {
    const v = localStorage.getItem(SAVE_PREFIX + key);
    return v === null ? fallback : JSON.parse(v);
  } catch (e) { return fallback; }
};

// ---------------- 渲染器 ----------------
let renderer;
function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (scene && scene.camera) {
    scene.camera.aspect = window.innerWidth / window.innerHeight;
    scene.camera.updateProjectionMatrix();
  }
}

// ---------------- 界面（DOM 叠加层） ----------------
G.ui = {
  /** 顶部 HUD，传 '' 隐藏 */
  hud(html) { document.getElementById('hud').innerHTML = html; },
  /** 全屏面板（标题、结算），传 '' 隐藏 */
  panel(html) {
    const el = document.getElementById('panel');
    el.innerHTML = html;
    el.classList.toggle('show', !!html);
  },
};

// ---------------- 输入 ----------------
// 一个动作可以绑定多个键。键名参考 KeyboardEvent.code
const BINDINGS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  jump: ['Space', 'KeyJ', 'KeyK', 'KeyZ'],
  confirm: ['Enter', 'Space'],
  restart: ['KeyR'],
  mute: ['KeyM'],
  debug: ['Backquote'],
};
const GAME_KEYS = new Set([].concat(...Object.values(BINDINGS)));
const keys = new Set();     // 当前按住的键
const virtual = {};         // 触屏按键状态
const tapped = new Set();   // 两次更新之间按下过的动作（防止快速点按被漏掉）
let prev = {}, cur = {};

const stick = { x: 0, y: 0 }; // 虚拟摇杆，范围 -1..1（y 向上为正）
G.input = {
  down: (a) => !!cur[a],                 // 按住中
  pressed: (a) => !!cur[a] && !prev[a],  // 这一步刚按下
  released: (a) => !cur[a] && !!prev[a], // 这一步刚松开
  /** 方向输入（键盘 + 摇杆合并）：x 右为正，y 上/前为正，长度不超过 1 */
  axis() {
    let x = (cur.right ? 1 : 0) - (cur.left ? 1 : 0) + stick.x;
    let y = (cur.up ? 1 : 0) - (cur.down ? 1 : 0) + stick.y;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  },
};

function pollInput() {
  prev = cur;
  cur = {};
  for (const a in BINDINGS) cur[a] = BINDINGS[a].some((k) => keys.has(k)) || !!virtual[a];
  for (const a of tapped) if (!prev[a]) cur[a] = true; // 刚按下又松开也至少算一步
  tapped.clear();
}

function setupInput() {
  window.addEventListener('keydown', (e) => {
    unlockAudio();
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    for (const a in BINDINGS) if (BINDINGS[a].includes(e.code)) tapped.add(a);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  // 切出窗口时清空按键，防止角色一直跑
  const clearAll = () => { keys.clear(); for (const a in virtual) virtual[a] = false; stick.x = stick.y = 0; };
  window.addEventListener('blur', clearAll);
  document.addEventListener('visibilitychange', clearAll);

  // 点击/轻触屏幕（不是触屏按键）= 确认，用于标题页、结算页
  window.addEventListener('pointerdown', (e) => {
    unlockAudio();
    if (e.pointerType === 'touch') document.body.classList.add('touch');
    if (!e.target.closest('#touch')) tapped.add('confirm');
  });

  // 触屏按键
  document.querySelectorAll('#touch [data-action]').forEach((btn) => {
    const action = btn.dataset.action;
    const on = (e) => {
      e.preventDefault();
      if (btn.setPointerCapture) btn.setPointerCapture(e.pointerId);
      btn.classList.add('active');
      virtual[action] = true;
      tapped.add(action);
    };
    const off = () => { btn.classList.remove('active'); virtual[action] = false; };
    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('lostpointercapture', off);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  // 虚拟摇杆
  const base = document.getElementById('stick');
  const knob = document.getElementById('stick-knob');
  if (base && knob) {
    const R = 44; // 摇杆最大偏移（像素）
    let id = null, cx = 0, cy = 0;
    const move = (e) => {
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const dead = 0.15; // 死区，防止手指轻微抖动
      const nx = dx / R, ny = -dy / R;
      stick.x = Math.abs(nx) < dead ? 0 : nx;
      stick.y = Math.abs(ny) < dead ? 0 : ny;
    };
    const end = () => { id = null; stick.x = stick.y = 0; knob.style.transform = ''; };
    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      id = e.pointerId;
      base.setPointerCapture(id);
      const r = base.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      move(e);
    });
    base.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
    base.addEventListener('lostpointercapture', end);
  }

  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
    document.body.classList.add('touch');
  }
}

// ---------------- 音效 ----------------
let actx = null;
G.muted = G.load('muted', false);
/** 共享的 AudioContext（加载音效、自己做音频处理时用） */
G.audio = function () {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  return actx;
};
function unlockAudio() {
  // 浏览器要求用户操作之后才能出声
  try { G.audio(); } catch (e) { return; }
  if (actx.state === 'suspended') actx.resume();
}
/** 合成一个音：频率、时长、波形(square/sine/triangle/sawtooth)、滑到的频率、音量 */
G.sfx = function (freq = 440, dur = 0.1, type = 'square', slideTo = null, vol = 0.1) {
  if (!actx || G.muted) return;
  const t = actx.currentTime;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(actx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
};
/** 噪音（爆炸、受伤、落地） */
G.noise = function (dur = 0.2, vol = 0.15) {
  if (!actx || G.muted) return;
  const len = Math.floor(actx.sampleRate * dur);
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = actx.createBufferSource();
  const g = actx.createGain();
  g.gain.value = vol;
  src.buffer = buf;
  src.connect(g).connect(actx.destination);
  src.start();
};

// ---------------- 手感：震动 / 顿帧 ----------------
let shakeT = 0, shakeMag = 0, freezeT = 0;
/** 镜头震动：强度（世界单位）、时长（秒） */
G.shake = (mag = 0.2, dur = 0.2) => { shakeMag = Math.max(shakeMag, mag); shakeT = Math.max(shakeT, dur); };
/** 顿帧：整个游戏暂停一小会儿，让撞击更有分量 */
G.hitstop = (dur = 0.06) => { freezeT = Math.max(freezeT, dur); };

// ---------------- 3D 粒子 ----------------
const partGeo = new THREE.BoxGeometry(1, 1, 1);
const partMats = new Map();
const parts = [];
G.particles = {
  /** 在 pos 位置爆出 n 个小方块。opts: up(向上偏移速度), gravity, size, life */
  burst(scene3d, pos, n, color, speed = 4, opts = {}) {
    if (!partMats.has(color)) partMats.set(color, new THREE.MeshBasicMaterial({ color }));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(partGeo, partMats.get(color));
      const size = (opts.size || 0.15) * G.rand(0.6, 1.2);
      m.scale.setScalar(size);
      m.position.copy(pos);
      const dir = new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).normalize();
      const life = G.rand(0.4, 0.7) * (opts.life || 1);
      parts.push({
        mesh: m,
        vel: dir.multiplyScalar(G.rand(speed * 0.3, speed)).add(new THREE.Vector3(0, opts.up || 0, 0)),
        life, max: life, size,
        gravity: opts.gravity !== undefined ? opts.gravity : 12,
      });
      scene3d.add(m);
    }
  },
  update(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { p.mesh.removeFromParent(); parts.splice(i, 1); continue; }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.y += dt * 4;
      p.mesh.scale.setScalar(p.size * (p.life / p.max));
    }
  },
  clear() { for (const p of parts) p.mesh.removeFromParent(); parts.length = 0; },
};

// ---------------- 场景 ----------------
// 场景是一个对象：{ scene: THREE.Scene, camera: THREE.PerspectiveCamera, enter(), update(dt), exit() }
let scene = null;
G.setScene = function (s) {
  if (scene && scene.exit) scene.exit();
  G.particles.clear();
  clearTweens();
  shakeT = 0; shakeMag = 0;
  scene = s;
  G.current = s;
  if (s.enter) s.enter();
  resize();
  if (G.debug.on) G.debug.attach(s);
  const fade = document.getElementById('fade');
  fade.classList.remove('out');
  void fade.offsetWidth; // 重新触发 CSS 动画
  fade.classList.add('out');
};

// ---------------- 主循环 ----------------
const STEP = 1 / 60;
let acc = 0, last = 0;
const shakeOffset = new THREE.Vector3();

function tick(dt) {
  pollInput();
  if (G.input.pressed('mute')) {
    G.muted = !G.muted;
    G.save('muted', G.muted);
    document.body.classList.toggle('muted', G.muted);
  }
  if (G.input.pressed('debug')) G.debug.toggle(scene);
  if (freezeT > 0) { freezeT -= dt; return; }
  G.time += dt;
  if (scene) scene.update(dt);
  G.particles.update(dt);
  updateTweens(dt);
  if (shakeT > 0) { shakeT -= dt; if (shakeT <= 0) shakeMag = 0; }
}

function render() {
  if (!scene || !scene.scene || !scene.camera) return;
  const cam = scene.camera;
  if (shakeT > 0) {
    shakeOffset.set(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(shakeMag);
    cam.position.add(shakeOffset);
    renderer.render(scene.scene, cam);
    cam.position.sub(shakeOffset);
  } else {
    renderer.render(scene.scene, cam);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1); // 卡顿时最多补 0.1 秒，防止穿墙
  last = now;
  acc += dt;
  G.debug.begin();
  while (acc >= STEP) { acc -= STEP; tick(STEP); }
  render();
  G.debug.end();
}

/** 启动游戏 */
G.start = function (firstScene) {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.getElementById('app').appendChild(renderer.domElement);
  G.renderer = renderer;
  G.debug = createDebug(renderer);
  window.addEventListener('resize', resize);
  document.body.classList.toggle('muted', G.muted);
  setupInput();
  G.setScene(firstScene);
  if (/[?&]debug/.test(location.search)) G.debug.toggle(scene);
  requestAnimationFrame((t) => { last = t; frame(t); });
};
