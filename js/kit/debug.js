/*
 * 调试工具：按 ` 键（Esc 下面那个）或网址加 ?debug 打开
 * - 左上角帧率面板（手机上看卡不卡）
 * - 自由视角：鼠标拖动旋转、滚轮缩放、右键平移，看关卡全貌
 * - 地面网格和坐标轴（红 X / 绿 Y / 蓝 Z），摆关卡时对坐标用
 * 正式提交前不用删，默认是关的。
 */
import * as THREE from 'three';
import Stats from 'three/addons/libs/stats.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createDebug(renderer) {
  const stats = new Stats();
  stats.dom.style.display = 'none';
  document.body.appendChild(stats.dom);

  const helpers = new THREE.Group();
  helpers.add(new THREE.GridHelper(100, 100, 0x888888, 0x444444));
  helpers.add(new THREE.AxesHelper(3));

  let controls = null;
  let savedCam = null;

  const debug = {
    on: false,
    freeCam: false,

    toggle(sceneObj) {
      this.on = !this.on;
      stats.dom.style.display = this.on ? 'block' : 'none';
      document.body.classList.toggle('debug', this.on);
      if (this.on) this.attach(sceneObj);
      else this.detach(sceneObj);
    },

    /** 切换场景时调用，把调试工具挂到新场景 */
    attach(sceneObj) {
      this.detach();
      if (!this.on || !sceneObj || !sceneObj.camera) return;
      sceneObj.scene.add(helpers);
      const cam = sceneObj.camera;
      savedCam = { cam, pos: cam.position.clone(), quat: cam.quaternion.clone() };
      controls = new OrbitControls(cam, renderer.domElement);
      controls.enableDamping = true;
      // 以镜头前方 10 个单位为中心旋转
      controls.target.copy(cam.position).add(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(10));
      controls.update();
      this.freeCam = true;
    },

    detach() {
      helpers.removeFromParent();
      if (controls) { controls.dispose(); controls = null; }
      if (savedCam) { savedCam.cam.position.copy(savedCam.pos); savedCam.cam.quaternion.copy(savedCam.quat); savedCam = null; }
      this.freeCam = false;
    },

    begin() { if (this.on) stats.begin(); },
    end() {
      if (!this.on) return;
      if (controls) controls.update();
      stats.end();
    },
  };
  return debug;
}
