/*
 * 资源加载：GLB/GLTF 模型（含骨骼动画）、贴图、音效，自带加载进度条。
 *
 *   await loadAssets({
 *     hero:  'assets/models/hero.glb',
 *     grass: 'assets/textures/grass.png',
 *     coin:  'assets/sounds/coin.mp3',
 *   });
 *   const hero = model('hero');              // 每次返回一份新的拷贝，可以放多个
 *   const anim = animator(hero);             // 播放模型自带动画
 *   anim.play('Run');  ...  anim.update(dt);
 *   playSound('coin');
 *
 * 免费 CC0 素材：Kenney (kenney.nl)、Quaternius (quaternius.com)、Poly Pizza (poly.pizza)
 * 模型尽量用 .glb，单个控制在 1~2 MB 以内，手机打开才快。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { G } from '../engine.js';
import { enableShadows } from './factory.js';

const cache = new Map(); // name -> { type, data }

const manager = new THREE.LoadingManager();
const gltfLoader = new GLTFLoader(manager);
const texLoader = new THREE.TextureLoader(manager);

function setProgress(ratio) {
  const el = document.getElementById('loading');
  if (!el) return;
  el.classList.toggle('show', ratio < 1);
  const bar = el.querySelector('.bar > i');
  if (bar) bar.style.width = Math.round(ratio * 100) + '%';
}

function typeOf(url) {
  const ext = url.split('?')[0].split('.').pop().toLowerCase();
  if (ext === 'glb' || ext === 'gltf') return 'model';
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'texture';
  if (['mp3', 'ogg', 'wav', 'm4a'].includes(ext)) return 'sound';
  throw new Error('不认识的资源类型：' + url);
}

async function loadOne(name, url) {
  const type = typeOf(url);
  if (type === 'model') {
    const gltf = await gltfLoader.loadAsync(url);
    cache.set(name, { type, data: gltf });
  } else if (type === 'texture') {
    const tex = await texLoader.loadAsync(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    cache.set(name, { type, data: tex });
  } else {
    const res = await fetch(url);
    const buf = await res.arrayBuffer();
    const audio = await G.audio().decodeAudioData(buf);
    cache.set(name, { type, data: audio });
  }
}

/** 批量加载 { 名字: 路径 }，显示进度条。某个失败会在控制台报错并继续 */
export async function loadAssets(list) {
  const entries = Object.entries(list).filter(([name]) => !cache.has(name));
  if (!entries.length) return;
  let done = 0;
  setProgress(0);
  await Promise.all(entries.map(async ([name, url]) => {
    try { await loadOne(name, url); } catch (e) { console.error('资源加载失败：', name, url, e); }
    done++;
    setProgress(done / entries.length);
  }));
  setProgress(1);
}

/** 取一份模型拷贝（带骨骼动画的模型也能正确拷贝） */
export function model(name) {
  const item = cache.get(name);
  if (!item || item.type !== 'model') throw new Error('模型没加载：' + name);
  const obj = SkeletonUtils.clone(item.data.scene);
  obj.userData.animations = item.data.animations;
  return enableShadows(obj);
}

export function texture(name) {
  const item = cache.get(name);
  if (!item || item.type !== 'texture') throw new Error('贴图没加载：' + name);
  return item.data;
}

/** 播放已加载的音效。返回 AudioBufferSourceNode，可以 .stop() */
export function playSound(name, { volume = 0.5, loop = false, rate = 1 } = {}) {
  const item = cache.get(name);
  if (!item || item.type !== 'sound' || G.muted) return null;
  const ctx = G.audio();
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  src.buffer = item.data;
  src.loop = loop;
  src.playbackRate.value = rate;
  gain.gain.value = volume;
  src.connect(gain).connect(ctx.destination);
  src.start();
  return src;
}

/** 模型动画控制：play(名字) 会平滑切换，update(dt) 每步调用 */
export function animator(object) {
  const mixer = new THREE.AnimationMixer(object);
  const clips = object.userData.animations || [];
  let current = null;
  return {
    names: clips.map((c) => c.name),
    play(name, fade = 0.2) {
      const clip = clips.find((c) => c.name === name);
      if (!clip) { console.warn('没有这个动画：', name, '可用：', clips.map((c) => c.name)); return; }
      const action = mixer.clipAction(clip);
      if (current === action) return;
      action.reset().fadeIn(fade).play();
      if (current) current.fadeOut(fade);
      current = action;
    },
    update(dt) { mixer.update(dt); },
  };
}
