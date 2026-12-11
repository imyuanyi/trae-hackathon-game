/*
 * 极简补间动画：让数值在一段时间内平滑变化（弹出、缩放、移动、淡出……）
 *
 *   tween(mesh.scale, { x: 2, y: 2, z: 2 }, 0.3, Ease.backOut);
 *   await tween(mesh.position, { y: 5 }, 1);   // 可以 await 等它播完
 *
 * 引擎每一步会自动调用 updateTweens(dt)，顿帧时动画也会一起停住。
 */
export const Ease = {
  linear: (t) => t,
  quadIn: (t) => t * t,
  quadOut: (t) => t * (2 - t),
  quadInOut: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  cubicOut: (t) => 1 - Math.pow(1 - t, 3),
  backOut: (t) => { const s = 1.70158; return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); },
  elasticOut: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
  bounceOut: (t) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
};

const active = [];

/** 把 target 上的数值属性在 duration 秒内变到 props 指定的值 */
export function tween(target, props, duration, ease = Ease.quadOut, delay = 0) {
  return new Promise((resolve) => {
    const from = {};
    for (const k in props) from[k] = target[k];
    active.push({ target, from, to: props, duration: Math.max(duration, 1e-4), ease, t: -delay, resolve });
  });
}

/** 停掉某个对象上所有补间（比如物体被删除时） */
export function killTweens(target) {
  for (let i = active.length - 1; i >= 0; i--) if (active[i].target === target) active.splice(i, 1);
}

export function clearTweens() { active.length = 0; }

/** 等待若干秒（基于游戏时间，顿帧时也会暂停） */
export function wait(seconds) { return tween({ v: 0 }, { v: 1 }, seconds); }

export function updateTweens(dt) {
  for (let i = active.length - 1; i >= 0; i--) {
    const tw = active[i];
    tw.t += dt;
    if (tw.t < 0) continue;
    const k = Math.min(tw.t / tw.duration, 1);
    const e = tw.ease(k);
    for (const p in tw.to) tw.target[p] = tw.from[p] + (tw.to[p] - tw.from[p]) * e;
    if (k >= 1) { active.splice(i, 1); tw.resolve(); }
  }
}
