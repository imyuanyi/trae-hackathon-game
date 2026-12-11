/*
 * 跟随镜头：平滑跟着目标走，可选往目标移动方向"多看一点"。
 *
 *   const follow = new FollowCamera(camera, { offset: new THREE.Vector3(0, 6, 9) });
 *   follow.snap(player.position);         // 开场直接到位，不要从远处飞过来
 *   follow.update(player.position, dt);   // 每步调用
 *
 * 换玩法时只改 offset 就能得到不同视角：
 *   第三人称 (0, 6, 9)   俯视角 (0, 18, 0.01)   横版 (0, 2, 14)   斜 45° (10, 12, 10)
 */
import * as THREE from 'three';
import { G } from '../engine.js';

export class FollowCamera {
  constructor(camera, opts = {}) {
    this.camera = camera;
    this.offset = opts.offset || new THREE.Vector3(0, 6, 9);   // 镜头相对目标的位置
    this.lookOffset = opts.lookOffset || new THREE.Vector3(0, 1, 0); // 看向目标的哪个点
    this.speed = opts.speed || 6;          // 跟随速度：越大越紧
    this.leadAmount = opts.lead || 0;      // 往移动方向提前看的距离
    this.minY = opts.minY !== undefined ? opts.minY : -Infinity; // 镜头最低高度（防止跟着掉进深渊）
    this._focus = new THREE.Vector3();
    this._lead = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
  }

  snap(target) {
    this._focus.copy(target);
    this._lead.set(0, 0, 0);
    this._apply();
  }

  /** target：目标位置；velocity（可选）：目标速度，用来提前看 */
  update(target, dt, velocity = null) {
    if (G.debug && G.debug.freeCam) return; // 调试自由视角时不抢镜头
    const f = this._focus;
    f.x = G.damp(f.x, target.x, this.speed, dt);
    f.y = G.damp(f.y, Math.max(target.y, this.minY), this.speed * 0.6, dt); // 垂直方向跟得慢一点，跳跃时画面更稳
    f.z = G.damp(f.z, target.z, this.speed, dt);
    if (velocity && this.leadAmount) {
      this._tmp.set(velocity.x, 0, velocity.z);
      if (this._tmp.lengthSq() > 0.01) this._tmp.setLength(this.leadAmount);
      else this._tmp.set(0, 0, 0);
      this._lead.lerp(this._tmp, 1 - Math.exp(-2 * dt));
    }
    this._apply();
  }

  _apply() {
    const look = this._tmp.copy(this._focus).add(this._lead).add(this.lookOffset);
    this.camera.position.copy(this._focus).add(this._lead).add(this.offset);
    this.camera.lookAt(look);
  }
}
