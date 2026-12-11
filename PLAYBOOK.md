# 开题后作战手册

## 开题后的 70 小时

| 时间 | 目标 |
|---|---|
| 揭题后 2 小时 | 定玩法：一句话说清"玩家做什么、为什么想再玩一局"。只做**一个**核心机制 |
| 第 1 天 | 灰盒原型：用方块和纯色把核心玩法跑通，能从头玩到尾。**当天就部署一次** |
| 第 2 天 | 手感 + 关卡：调 `T` 里的参数，加震动/粒子/音效，做 3~5 分钟的内容 |
| 第 3 天上午 | 画面统一（配色、灯光、模型）、标题和结算页、手机实测、修 bug |
| 12 月 20 日 12:00 前 | 冻结功能，只修 bug。提交链接 + 仓库 |

评分四项对应的抓手：

- **画面**：所有颜色放进 `PALETTE`，只用 5~7 个颜色；统一用低多边形 + `flatShading`，或统一用一套素材包，不要混风格
- **手感**：土狼时间、预输入、可变跳高、下落加速已经内置；每个动作都配上声音、粒子、挤压拉伸和震动中的至少两样
- **完成度**：标题 → 游戏 → 结算 → 再来一局，这个循环已经有了，不要破坏它；失败要能快速重来
- **吸引力**：结算页显示成绩和最佳纪录（已有），可以加评级（S/A/B）、收集率、隐藏要素

## 改成不同类型的游戏

示例是第三人称平台跳跃。其他常见类型大多只需要改镜头参数和 `PlayScene.update` 里的几十行：

### 俯视角（躲避、割草、迷宫、收集）
```js
this.follow = new FollowCamera(this.camera, { offset: new THREE.Vector3(0, 18, 6), lookOffset: new THREE.Vector3(0, 0, 0) });
```
- 去掉跳跃，把 `T.gravity` 设为 0（或保留，在平地上没影响）
- 迷宫墙壁直接用 `world.addMesh(box(...))`，碰撞自动生效
- 敌人：每个敌人也用 `makeBody` + `world.move`，朝玩家方向设置速度

### 横版 2.5D（平台、跑酷）
```js
offset: new THREE.Vector3(0, 2, 14), lookOffset: new THREE.Vector3(0, 1, 0)
```
- 在移动代码里把 `wishZ` 固定为 0，就只能左右走

### 无尽跑酷
- 角色 z 方向恒速前进，左右切换赛道（`tween(body.pos, { x: lane * 2 }, 0.15)`）
- 平台/障碍分段生成：玩家前方不够时生成新段，身后的段 `removeFromParent()` 并从 `world.boxes` 里删掉
- 速度随时间增加，结算显示距离

### 解谜 / 推箱子 / 回合制
- 不需要连续物理：用二维数组存地图，按键时 `tween` 物体到下一个格子，动画播完再接受下一次输入
- 撤销功能：每一步把状态压栈

### 射击 / 动作
- 子弹：小球体 + 每步按速度移动，用 `near()` 判断命中，飞出范围就删除
- 命中时：`G.hitstop(0.05)` + `G.shake(0.1)` + 粒子 + 音效，打击感立刻出来
- 鼠标瞄准：`THREE.Raycaster` 从相机打射线到地面平面

## 常用代码片段

```js
// 物体弹出出现
obj.scale.setScalar(0.01);
tween(obj.scale, { x: 1, y: 1, z: 1 }, 0.4, Ease.backOut);

// 按顺序播放（剧情、过场）
await tween(door.position, { y: 3 }, 0.8, Ease.quadInOut);
await wait(0.5);
G.ui.panel('<h2>第二关</h2>');

// 受伤闪白
const m = mesh.material.clone(); mesh.material = m;
m.emissive.set('#ffffff'); tween(m.emissive, { r: 0, g: 0, b: 0 }, 0.2);

// 触发器区域（进入就触发）
const zone = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
if (touches(body, zone)) { ... }

// 存档
G.save('level', 3);  const level = G.load('level', 1);

// 加载模型（文件放在 assets/models/）
import { loadAssets, model, animator } from './kit/assets.js';
await loadAssets({ hero: 'assets/models/hero.glb' });
const hero = model('hero'); scene.add(hero);
const anim = animator(hero); anim.play('Run');   // 每步调用 anim.update(dt)
```

## 素材（都是 CC0，可商用、不用署名）

- **Kenney**（kenney.nl）：成套的低多边形模型、UI、音效，风格统一，首选
- **Quaternius**（quaternius.com）：带骨骼动画的角色和怪物
- **Poly Pizza**（poly.pizza）：低多边形模型搜索
- 模型选 `.glb` 格式；单个 1~2 MB 以内；同一个游戏尽量只用一套素材包，保证画面统一

## 性能（手机上要流畅）

- ` 键打开帧率面板，在手机上看，低于 50 帧就要优化
- 阴影最费性能：`factory.js` 里 `shadow.mapSize` 改成 512，或只让主角投影
- 物体多时：几何体和材质要复用（`mat()` 已经做了缓存），大量重复物体用 `THREE.InstancedMesh`
- 渲染器像素比已经限制最高为 2；还卡可以在 `engine.js` 改成 1.5
- 粒子数量控制在每次爆发 30 个以内

## 跟 TRAE 协作的建议

- 一次只让它改一个功能，改完立刻试玩；能玩的版本就 `git commit`，改坏了可以回退
- 描述时引用这里的模块名，比如："用 kit/physics.js 的 BoxWorld 给敌人加碰撞"、"用 tween 做一个开门动画"
- 手感问题直接说现象："跳起来太飘"、"转身太慢"，让它去调 `T` 里的参数
