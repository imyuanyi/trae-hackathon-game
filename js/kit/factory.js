/*
 * 快速搭场景：灯光、天空、常用几何体。没有美术资源时，用纯色 + 平滑光照就能做出统一的低多边形风格。
 *
 *   const sun = setupLights(scene, PALETTE);
 *   const crate = box(1, 1, 1, '#e8a85a');  scene.add(crate);
 */
import * as THREE from 'three';

const matCache = new Map();

/** 取一个（带缓存的）材质。opts 可以覆盖 roughness / metalness / emissive / flatShading 等 */
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, flatShading: true, ...opts }));
  }
  return matCache.get(key);
}

function shadowed(mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export const box = (w, h, d, color, opts) => shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts)));
export const sphere = (r, color, opts, detail = 1) => shadowed(new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), mat(color, opts)));
export const cylinder = (rTop, rBottom, h, color, opts, seg = 12) => shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), mat(color, opts)));
export const cone = (r, h, color, opts, seg = 8) => shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat(color, opts)));
export const capsule = (r, len, color, opts) => shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 12), mat(color, opts)));

/**
 * 天空 + 雾 + 半球光 + 带阴影的太阳光。返回太阳光，配合 followShadow 让阴影跟着主角走。
 * palette: { sky, fog?, ground, sun, fogNear?, fogFar? }
 */
export function setupLights(scene, palette) {
  scene.background = new THREE.Color(palette.sky);
  scene.fog = new THREE.Fog(palette.fog || palette.sky, palette.fogNear || 25, palette.fogFar || 70);

  scene.add(new THREE.HemisphereLight(palette.sky, palette.ground, 1.6));

  const sun = new THREE.DirectionalLight(palette.sun || '#ffffff', 2.2);
  sun.position.set(6, 14, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); // 手机卡的话改成 512
  const s = 14;                       // 阴影覆盖范围（主角周围 ±s）
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 50 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);
  return sun;
}

/** 让太阳光（和阴影范围）跟着目标走，大关卡里阴影不会消失 */
export function followShadow(sun, target) {
  sun.target.position.copy(target);
  sun.position.set(target.x + 6, target.y + 14, target.z + 4);
}

/** 给模型（比如 GLTF 加载的）里所有网格开启投射/接收阴影 */
export function enableShadows(object) {
  object.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return object;
}
