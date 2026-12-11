/*
 * 示例游戏：3D 二段跳小关卡
 * 演示怎么把 kit/ 里的工具串起来：碰撞、跟随镜头、补间、粒子、音效、存档、触屏摇杆。
 * 拿到赛题后：保留"标题 → 游戏 → 结算"的结构，把 buildWorld 和 PlayScene 换成自己的玩法。
 *
 * 文件结构：
 *   1. 配置 / 手感参数 / 配色      ← 最常改
 *   2. 关卡数据                    ← 改数字就能改关卡
 *   3. 搭建 3D 世界
 *   4. 场景：标题 / 游戏 / 结算
 */
import * as THREE from 'three';
import { G } from './engine.js';
import { BoxWorld, makeBody, touches, near } from './kit/physics.js';
import { FollowCamera } from './kit/camera.js';
import { tween, Ease } from './kit/tween.js';
import { mat, box, sphere, cylinder, cone, capsule, setupLights, followShadow } from './kit/factory.js';
// 有模型/贴图/音效时：import { loadAssets, model, animator, playSound } from './kit/assets.js';

const { input } = G;

// ================= 1. 配置 =================
const GAME_TITLE = '我的小游戏';
const GAME_SUBTITLE = '收集金币，跳到终点旗';

// 手感参数：调这些数字是让游戏"变好玩"最快的办法（单位：米、秒）
const T = {
  moveSpeed: 7,         // 最大移动速度
  groundAccel: 70,      // 地面加速度：越大起步越干脆
  groundFriction: 60,   // 松手后的减速：越大停得越快
  airAccel: 35,         // 空中控制力
  gravity: 32,          // 上升时的重力
  fallGravityMul: 1.7,  // 下落时重力倍数（>1 下落更利落，不飘）
  maxFall: 30,          // 最大下落速度
  jumpVel: 11.5,        // 起跳速度：约 2 米高
  airJumps: 1,          // 空中还能跳几次（1 = 二段跳，0 = 关掉）
  airJumpVel: 10,       // 二段跳速度
  jumpCut: 0.5,         // 提前松开跳跃键时保留的上升速度（短按=小跳）
  coyoteTime: 0.1,      // 走出平台后还能起跳的宽限时间
  jumpBuffer: 0.12,     // 落地前提前按跳也算数的时间
  turnSpeed: 14,        // 角色转身速度
  deathY: -8,           // 掉到这个高度以下算死
};

const PALETTE = {
  sky: '#9fd8ff',
  ground: '#5a4a6b',     // 半球光的地面反光色
  sun: '#fff4e0',
  grass: '#7cc66a',
  dirt: '#8a6a52',
  mover: '#f0a04b',
  player: '#5aa9ff',
  coin: '#ffd447',
  spike: '#d8d8e0',
  flag: '#ff5a7a',
  cloud: '#ffffff',
};

// ================= 2. 关卡数据 =================
// 镜头在 +z 方向往 -z 看，所以"往前走"= z 变小
// 平台：[x, 顶面高度, z, 宽(x), 深(z)]
const PLATFORMS = [
  [0, 0, 0, 8, 8],        // 出生点
  [0, 0.5, -7, 3, 3],
  [0, 1.5, -11.5, 3, 3],
  [3.5, 2.5, -15, 3, 3],
  [3.5, 2.5, -21.5, 3, 8], // 尖刺桥
  [3.5, 5, -29.5, 2.5, 2.5], // 要用二段跳才上得去
  [-3.5, 5, -39.5, 3, 3],
  [-3.5, 6, -46, 6, 6],   // 终点
];
// 移动平台：[x, 顶面高度, z, 宽, 深, x方向摆动幅度, 速度]
const MOVERS = [[0, 5, -34.5, 3, 3, 3.5, 0.8]];
const COINS = [
  [0, 1.6, -7], [0, 2.6, -11.5], [3.5, 3.6, -15],
  [2.3, 3.4, -21.5], [4.7, 3.4, -21.5],
  [3.5, 6, -27], [3.5, 6, -29.5], [0, 6.2, -34.5],
  [-3.5, 6, -39.5], [-3.5, 7.6, -42.5],
];
// 尖刺：[x, 所在平台顶面高度, z]
const SPIKES = [[3.5, 2.5, -19.5], [2.6, 2.5, -23], [4.4, 2.5, -23]];
const GOAL = [-3.5, 6, -46];
const SPAWN = [0, 0, 1.5];

// ================= 3. 搭建 3D 世界 =================
function buildWorld() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 200);
  const sun = setupLights(scene, { sky: PALETTE.sky, ground: PALETTE.ground, sun: PALETTE.sun, fogNear: 30, fogFar: 90 });
  const world = new BoxWorld();

  // 顶面草地、侧面泥土（BoxGeometry 六个面的材质顺序：+x -x +y -y +z -z）
  const dirt = mat(PALETTE.dirt), grass = mat(PALETTE.grass);
  const platMats = [dirt, dirt, grass, dirt, dirt, dirt];
  function platform(x, top, z, w, d, thick = 1.2, mats = platMats) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, thick, d), mats);
    m.position.set(x, top - thick / 2, z);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  }
  for (const [x, y, z, w, d] of PLATFORMS) world.addMesh(platform(x, y, z, w, d));

  const movers = MOVERS.map(([x, y, z, w, d, amp, speed]) => {
    const m = platform(x, y, z, w, d, 0.6, mat(PALETTE.mover));
    return { mesh: m, box: world.addMesh(m, { moving: true }), baseX: x, amp, speed };
  });

  const coins = COINS.map(([x, y, z]) => {
    const m = cylinder(0.32, 0.32, 0.1, PALETTE.coin, { emissive: '#b07800', emissiveIntensity: 0.6, roughness: 0.35 }, 16);
    m.rotation.x = Math.PI / 2;
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.add(m);
    scene.add(holder);
    return { obj: holder, pos: holder.position, baseY: y, taken: false };
  });

  const spikes = SPIKES.map(([x, y, z]) => {
    const m = cone(0.4, 0.8, PALETTE.spike, { metalness: 0.4, roughness: 0.4 });
    m.position.set(x, y + 0.4, z);
    scene.add(m);
    // 判定比外形小一点，玩家会觉得更公平
    return new THREE.Box3(new THREE.Vector3(x - 0.28, y, z - 0.28), new THREE.Vector3(x + 0.28, y + 0.6, z + 0.28));
  });

  // 终点旗
  const [gx, gy, gz] = GOAL;
  const flagGroup = new THREE.Group();
  flagGroup.position.set(gx, gy, gz);
  const pole = cylinder(0.06, 0.06, 2.6, '#eeeeee');
  pole.position.y = 1.3;
  const cloth = box(1, 0.6, 0.05, PALETTE.flag);
  cloth.position.set(0.5, 2.2, 0);
  flagGroup.add(pole, cloth);
  scene.add(flagGroup);
  const goalBox = new THREE.Box3(new THREE.Vector3(gx - 0.6, gy, gz - 0.6), new THREE.Vector3(gx + 0.6, gy + 2.6, gz + 0.6));

  // 装饰云朵（不参与碰撞）
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 3; j++) {
      const s = sphere(G.rand(1, 1.8), PALETTE.cloud, { roughness: 1 }, 0);
      s.castShadow = false;
      s.position.set(j * 1.4 - 1.4, G.rand(-0.3, 0.3), G.rand(-0.4, 0.4));
      c.add(s);
    }
    c.position.set(G.rand(-30, 30), G.rand(-6, 14), G.rand(-75, 15));
    if (Math.abs(c.position.x) < 9 && c.position.y > -2) c.position.x += 18 * Math.sign(c.position.x || 1);
    scene.add(c);
    clouds.push({ obj: c, speed: G.rand(0.3, 0.8) });
  }

  function animate(t, dt) {
    for (const m of movers) m.mesh.position.x = m.baseX + Math.cos(t * m.speed) * m.amp;
    world.sync();
    for (const c of coins) {
      if (c.taken) continue;
      c.obj.rotation.y += dt * 3;
      c.obj.position.y = c.baseY + Math.sin(t * 3 + c.pos.x) * 0.12;
    }
    cloth.rotation.y = Math.sin(t * 4) * 0.25;
    for (const c of clouds) {
      c.obj.position.x += c.speed * dt;
      if (c.obj.position.x > 40) c.obj.position.x = -40;
    }
  }

  return { scene, camera, sun, world, coins, spikes, goalBox, animate, center: new THREE.Vector3(0, 3, -23) };
}

function makePlayer() {
  const group = new THREE.Group();     // 原点在脚底，方便做挤压拉伸
  const body = capsule(0.38, 0.4, PALETTE.player, { roughness: 0.5 });
  body.position.y = 0.58;
  const eyeMat = mat('#1a1a2a');
  const eyeGeo = new THREE.BoxGeometry(0.09, 0.16, 0.05);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat), eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.13, 0.72, 0.36);
  eyeR.position.set(0.13, 0.72, 0.36);
  const visual = new THREE.Group();    // 单独一层用来转身（模型正面朝 +z）
  visual.add(body, eyeL, eyeR);
  group.add(visual);
  return { group, visual };
}

// ================= 4. 场景 =================
let bestTime = G.load('bestTime', null);
const fmt = (t) => t.toFixed(1) + ' 秒';
const CONTROLS_TEXT = 'WASD / 方向键 移动 · 空格 跳 · 空中再按一次 二段跳 · R 重来 · M 静音';

// ---------- 标题 ----------
const TitleScene = {
  enter() {
    const w = buildWorld();
    Object.assign(this, w);
    G.ui.hud('');
    G.ui.panel(`
      <h1>${GAME_TITLE}</h1>
      <p>${GAME_SUBTITLE}</p>
      <div class="start">按 空格 / 轻触屏幕 开始</div>
      ${bestTime !== null ? `<p>最佳：${fmt(bestTime)}</p>` : ''}
      <p class="small">${CONTROLS_TEXT}</p>`);
    this.t = 0;
  },
  update(dt) {
    this.t += dt;
    this.animate(this.t, dt);
    if (!(G.debug && G.debug.freeCam)) {
      // 镜头绕关卡慢慢转
      const a = this.t * 0.12;
      this.camera.position.set(this.center.x + Math.sin(a) * 30, 16, this.center.z + Math.cos(a) * 30);
      this.camera.lookAt(this.center);
    }
    if (input.pressed('confirm')) {
      G.sfx(520, 0.12, 'square', 880);
      G.setScene(PlayScene);
    }
  },
};

// ---------- 游戏 ----------
const PlayScene = {
  enter() {
    Object.assign(this, buildWorld());
    G.ui.panel('');

    const p = makePlayer();
    this.player = p;
    this.scene.add(p.group);
    this.body = makeBody(SPAWN[0], SPAWN[1], SPAWN[2], 0.7, 1.15, 0.7);
    this.checkpoint = new THREE.Vector3(...SPAWN);
    this.state = { coyote: 0, buffer: 0, airJumps: T.airJumps, facing: Math.PI, sq: 1, dead: false, respawnT: 0 };
    p.visual.rotation.y = this.state.facing;

    this.follow = new FollowCamera(this.camera, {
      offset: new THREE.Vector3(0, 5.5, 8.5),
      lookOffset: new THREE.Vector3(0, 1, -1.5),
      lead: 1.5,
      minY: -2,
    });
    this.follow.snap(this.body.pos);

    this.t = 0;          // 用时
    this.worldT = 0;     // 场景动画时间（死亡时也走）
    this.coinCount = 0;
    this.deaths = 0;
    this.hudText = '';
  },

  update(dt) {
    const { body, state: s, player } = this;
    this.worldT += dt;
    this.animate(this.worldT, dt);

    if (input.pressed('restart')) { G.setScene(PlayScene); return; }

    if (s.dead) {
      s.respawnT -= dt;
      if (s.respawnT <= 0) this.respawn();
      this.updateHud();
      return;
    }
    this.t += dt;

    // --- 移动：摇杆/键盘方向 → 水平速度 ---
    const ax = input.axis();
    const wishX = ax.x * T.moveSpeed, wishZ = -ax.y * T.moveSpeed;
    const hasInput = ax.x !== 0 || ax.y !== 0;
    const accel = body.onGround ? (hasInput ? T.groundAccel : T.groundFriction) : T.airAccel;
    let dx = wishX - body.vel.x, dz = wishZ - body.vel.z;
    const dl = Math.hypot(dx, dz), maxD = accel * dt;
    if (dl > maxD) { dx *= maxD / dl; dz *= maxD / dl; }
    body.vel.x += dx;
    body.vel.z += dz;

    // --- 跳跃：土狼时间 + 预输入 + 可变跳高 + 二段跳 ---
    s.coyote = body.onGround ? T.coyoteTime : s.coyote - dt;
    s.buffer = input.pressed('jump') ? T.jumpBuffer : s.buffer - dt;
    if (body.onGround) s.airJumps = T.airJumps;
    if (s.buffer > 0 && s.coyote > 0) {
      this.jump(T.jumpVel, false);
    } else if (input.pressed('jump') && !body.onGround && s.airJumps > 0) {
      s.airJumps--;
      this.jump(T.airJumpVel, true);
    }
    if (input.released('jump') && body.vel.y > 0) body.vel.y *= T.jumpCut;

    // --- 重力 ---
    const g = body.vel.y < 0 ? T.gravity * T.fallGravityMul : T.gravity;
    body.vel.y = Math.max(body.vel.y - g * dt, -T.maxFall);

    // --- 移动 + 碰撞 ---
    const wasGround = body.onGround, fallSpeed = -body.vel.y;
    this.world.move(body, dt);
    if (!wasGround && body.onGround) this.land(fallSpeed);
    if (body.onGround && body.ground && !body.ground.moving) {
      // 记录检查点：站过的静态平台中心
      body.ground.box.getCenter(this.checkpoint);
      this.checkpoint.y = body.ground.box.max.y;
    }

    // --- 金币 ---
    const center = body.pos.clone();
    center.y += 0.6;
    for (const c of this.coins) {
      if (!c.taken && near(center, c.pos, 0.75)) this.collect(c);
    }

    // --- 危险 ---
    for (const sp of this.spikes) if (touches(body, sp)) { this.die(); return; }
    if (body.pos.y < T.deathY) { this.die(); return; }

    // --- 终点 ---
    if (touches(body, this.goalBox)) { this.win(); return; }

    // --- 角色朝向、挤压拉伸 ---
    const hs = Math.hypot(body.vel.x, body.vel.z);
    if (hs > 0.5) {
      const target = Math.atan2(body.vel.x, body.vel.z);
      let diff = target - s.facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff)); // 走最短的转向
      s.facing += diff * (1 - Math.exp(-T.turnSpeed * dt));
    }
    s.sq = G.damp(s.sq, 1, 14, dt);
    player.group.position.copy(body.pos);
    player.visual.rotation.y = s.facing;
    player.visual.scale.set(1 / Math.sqrt(s.sq), s.sq, 1 / Math.sqrt(s.sq));
    // 跑动时轻微摇摆
    player.visual.rotation.z = body.onGround ? Math.sin(this.t * 18) * 0.06 * (hs / T.moveSpeed) : 0;

    this.follow.update(body.pos, dt, body.vel);
    followShadow(this.sun, body.pos);
    this.updateHud();
  },

  jump(vel, isAir) {
    const { body, state: s } = this;
    body.vel.y = vel;
    s.buffer = 0;
    s.coyote = 0;
    s.sq = 1.35;
    const at = body.pos.clone();
    if (isAir) {
      G.sfx(500, 0.14, 'square', 1000, 0.07);
      G.particles.burst(this.scene, at, 12, '#ffffff', 4, { gravity: 0, size: 0.12, life: 0.6 });
    } else {
      G.sfx(300, 0.12, 'square', 600, 0.07);
      G.particles.burst(this.scene, at, 6, '#e8e0d0', 2.5, { gravity: 4, size: 0.12 });
    }
  },

  land(fallSpeed) {
    const k = G.clamp(fallSpeed / T.maxFall, 0, 1);
    this.state.sq = 1 - 0.45 * k;
    if (k > 0.3) {
      G.particles.burst(this.scene, this.body.pos, 10, '#e8e0d0', 3, { up: 2, gravity: 10, size: 0.12 });
      G.noise(0.08, 0.08 * k + 0.03);
    }
    if (k > 0.75) G.shake(0.08, 0.12);
  },

  collect(c) {
    c.taken = true;
    this.coinCount++;
    // 连续吃金币音调越来越高
    G.sfx(880 * Math.pow(2, this.coinCount / 24), 0.09, 'square', 1760, 0.07);
    G.particles.burst(this.scene, c.pos, 12, PALETTE.coin, 4, { gravity: 0 });
    tween(c.obj.position, { y: c.obj.position.y + 1 }, 0.3, Ease.cubicOut);
    tween(c.obj.scale, { x: 0.01, y: 0.01, z: 0.01 }, 0.3, Ease.quadIn).then(() => c.obj.removeFromParent());
  },

  die() {
    const { body, state: s } = this;
    s.dead = true;
    s.respawnT = 0.8;
    this.deaths++;
    G.hitstop(0.08);
    G.shake(0.25, 0.3);
    G.noise(0.3, 0.2);
    const at = body.pos.clone();
    at.y = Math.max(at.y, T.deathY + 2) + 0.5;
    G.particles.burst(this.scene, at, 24, PALETTE.player, 6, { size: 0.2 });
    this.player.group.visible = false;
  },

  respawn() {
    const { body, state: s, player } = this;
    s.dead = false;
    body.pos.copy(this.checkpoint);
    body.vel.set(0, 0, 0);
    body.ground = null;
    player.group.visible = true;
    player.group.position.copy(body.pos);
    player.group.scale.set(0.01, 0.01, 0.01);
    tween(player.group.scale, { x: 1, y: 1, z: 1 }, 0.35, Ease.backOut);
    G.sfx(400, 0.15, 'triangle', 800, 0.08);
  },

  win() {
    const time = this.t;
    const isBest = bestTime === null || time < bestTime;
    if (isBest) { bestTime = time; G.save('bestTime', time); }
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => G.sfx(f, i === 3 ? 0.3 : 0.1, 'square', null, 0.08), i * 100));
    G.setScene(makeWinScene(this, {
      time, coins: this.coinCount, total: this.coins.length, deaths: this.deaths, isBest,
    }));
  },

  updateHud() {
    const txt = `<span class="coin">金币 ${this.coinCount}/${this.coins.length}</span>`
      + `<span>${fmt(this.t)}</span>`
      + `<span class="bad">失误 ${this.deaths}</span>`
      + `<div class="hint" style="opacity:${this.t < 6 ? 1 : 0}">空格跳，空中再按一次可以二段跳</div>`;
    if (txt !== this.hudText) { this.hudText = txt; G.ui.hud(txt); }
  },
};

// ---------- 结算 ----------
function makeWinScene(play, r) {
  let t = 0;
  const focus = play.body.pos.clone();
  return {
    scene: play.scene,
    camera: play.camera,
    enter() {
      G.ui.hud('');
      G.ui.panel(`
        <h2>通关！</h2>
        <div class="stats">
          用时 ${fmt(r.time)}${r.isBest ? ' · 新纪录！' : ''}<br>
          金币 ${r.coins} / ${r.total}<br>
          失误 ${r.deaths} 次
        </div>
        ${bestTime !== null ? `<p>最佳：${fmt(bestTime)}</p>` : ''}
        <div class="start">按 空格 / 轻触屏幕 再来一局</div>`);
      for (let i = 0; i < 5; i++) {
        const at = focus.clone().add(new THREE.Vector3(G.rand(-2, 2), G.rand(2, 4), G.rand(-2, 2)));
        G.particles.burst(play.scene, at, 20, [PALETTE.coin, PALETTE.flag, PALETTE.player][i % 3], 6, { gravity: 6 });
      }
    },
    update(dt) {
      t += dt;
      play.worldT += dt;
      play.animate(play.worldT, dt);
      if (!(G.debug && G.debug.freeCam)) {
        const a = t * 0.4;
        play.camera.position.set(focus.x + Math.sin(a) * 7, focus.y + 4, focus.z + Math.cos(a) * 7);
        play.camera.lookAt(focus.x, focus.y + 1, focus.z);
      }
      if (t > 0.6 && (input.pressed('confirm') || input.pressed('restart'))) {
        G.sfx(520, 0.12, 'square', 880);
        G.setScene(PlayScene);
      }
    },
  };
}

// ================= 启动 =================
document.title = GAME_TITLE;
if (location.protocol !== 'file:') {
  // 有资源时先加载再开始：await loadAssets({ hero: 'assets/models/hero.glb' });
  G.start(TitleScene);
}
