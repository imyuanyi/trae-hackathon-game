/*
 * 轻量碰撞：角色（立方体）对场景里的方块（AABB），够做平台跳跃、迷宫、俯视角游戏。
 * 不需要真实物理（翻滚、堆叠）就不用上物理引擎，几十行代码更好调手感。
 *
 *   const world = new BoxWorld();
 *   world.addMesh(platformMesh);                    // 静态方块
 *   world.addMesh(liftMesh, { moving: true });      // 会动的方块：每步改 mesh.position 后调 world.sync()
 *   const body = makeBody(0, 1, 0, 0.8, 1, 0.8);     // 位置是"脚底中心"
 *   body.vel.y -= 30 * dt;  world.move(body, dt);    // 移动 + 碰撞，自动处理站在移动平台上
 *   if (body.onGround) ...
 */
import * as THREE from 'three';

/** 创建一个可移动的碰撞体。x,y,z 是脚底中心；w,h,d 是宽高深 */
export function makeBody(x, y, z, w = 0.8, h = 1, d = 0.8) {
  return {
    pos: new THREE.Vector3(x, y, z),
    vel: new THREE.Vector3(),
    size: new THREE.Vector3(w, h, d),
    onGround: false,
    ground: null,     // 脚下踩着的方块
    hitWall: false,   // 这一步是否撞墙（x 或 z）
    hitCeiling: false,
  };
}

/** 碰撞体当前占据的包围盒 */
export function bodyBox(body, out = new THREE.Box3()) {
  const { pos, size } = body;
  out.min.set(pos.x - size.x / 2, pos.y, pos.z - size.z / 2);
  out.max.set(pos.x + size.x / 2, pos.y + size.y, pos.z + size.z / 2);
  return out;
}

const EPS = 1e-4;
const tmpBox = new THREE.Box3();

export class BoxWorld {
  constructor() { this.boxes = []; }

  /** 用一个 Box3 加碰撞；data 里可以放任意信息（比如 { kind: 'ice' }） */
  addBox(box3, data = {}) {
    const box = { box: box3.clone(), delta: new THREE.Vector3(), mesh: null, moving: false, ...data };
    this.boxes.push(box);
    return box;
  }

  /** 按 mesh 当前的世界包围盒加碰撞（mesh 要先放好位置、加进场景） */
  addMesh(mesh, data = {}) {
    mesh.updateWorldMatrix(true, true);
    const b3 = new THREE.Box3().setFromObject(mesh);
    const box = this.addBox(b3, data);
    box.mesh = mesh;
    box.moving = !!data.moving;
    box._last = mesh.position.clone();
    return box;
  }

  remove(box) {
    const i = this.boxes.indexOf(box);
    if (i >= 0) this.boxes.splice(i, 1);
  }

  /** 移动平台：改完 mesh.position 后调用，更新碰撞盒并记录位移 */
  sync() {
    for (const b of this.boxes) {
      if (!b.moving || !b.mesh) continue;
      b.delta.subVectors(b.mesh.position, b._last);
      b.box.translate(b.delta);
      b._last.copy(b.mesh.position);
    }
  }

  /** 按 body.vel 移动 dt 秒并处理碰撞 */
  move(body, dt) {
    // 站在移动平台上：先跟着平台走
    if (body.ground && body.ground.moving) body.pos.add(body.ground.delta);

    body.onGround = false;
    body.ground = null;
    body.hitWall = false;
    body.hitCeiling = false;
    this._axis(body, 'x', body.vel.x * dt);
    this._axis(body, 'z', body.vel.z * dt);
    this._axis(body, 'y', body.vel.y * dt);
  }

  _axis(body, ax, amount) {
    if (amount === 0 && ax !== 'y') return;
    body.pos[ax] += amount;
    const me = bodyBox(body, tmpBox);
    for (const b of this.boxes) {
      const o = b.box;
      if (me.max.x <= o.min.x + EPS || me.min.x >= o.max.x - EPS) continue;
      if (me.max.y <= o.min.y + EPS || me.min.y >= o.max.y - EPS) continue;
      if (me.max.z <= o.min.z + EPS || me.min.z >= o.max.z - EPS) continue;
      // 重叠了：沿这个轴推出去
      if (ax === 'y') {
        if (amount <= 0) {
          body.pos.y = o.max.y;
          body.onGround = true;
          body.ground = b;
        } else {
          body.pos.y = o.min.y - body.size.y;
          body.hitCeiling = true;
        }
      } else {
        const half = body.size[ax] / 2;
        body.pos[ax] = amount > 0 ? o.min[ax] - half : o.max[ax] + half;
        body.hitWall = true;
      }
      body.vel[ax] = 0;
      bodyBox(body, me);
    }
  }

  /** 从上往下找 (x,z) 处最高的地面高度（用来放影子、放物体），没有返回 null */
  groundHeight(x, z, fromY = Infinity) {
    let best = null;
    for (const b of this.boxes) {
      const o = b.box;
      if (x < o.min.x || x > o.max.x || z < o.min.z || z > o.max.z) continue;
      if (o.max.y > fromY + EPS) continue;
      if (best === null || o.max.y > best) best = o.max.y;
    }
    return best;
  }
}

/** 判断碰撞体是否碰到某个包围盒（金币、尖刺、终点等触发器） */
export function touches(body, box3) {
  return bodyBox(body, tmpBox).intersectsBox(box3);
}

/** 两点距离是否小于 r（球形触发器，最简单） */
export function near(a, b, r) {
  return a.distanceToSquared(b) < r * r;
}
