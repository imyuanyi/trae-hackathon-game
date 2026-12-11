# 我的小游戏（Trae Hackathon · Three.js 模板）

Three.js 3D 网页游戏底座。**零构建、零 CDN**：Three.js 已经放在 `lib/` 里，国内访问快，断网也能跑；丢到任何静态托管平台就能上线。

**在线试玩**：https://trae-hackathon-game.pages.dev （备用：https://imyuanyi.github.io/trae-hackathon-game/）

自带一个 3D 二段跳示例关卡，演示所有工具怎么配合。拿到赛题后的改法见 [PLAYBOOK.md](PLAYBOOK.md)。

## 快速开始

ES module 不能直接双击打开，需要一个本地服务器：

```powershell
python -m http.server 8000
```

然后浏览器打开 http://localhost:8000。同一 Wi‑Fi 下手机访问 `http://电脑IP:8000` 可以直接测触屏。

操作：WASD / 方向键 移动，空格 跳（空中再按一次二段跳），R 重来，M 静音，**` 键开调试**（帧率面板 + 自由视角 + 坐标网格，也可以在网址后加 `?debug`）。手机上自动出现虚拟摇杆和跳跃键。

## 文件结构

```
index.html              入口：importmap、界面层（HUD/面板/加载条）、触屏摇杆
css/style.css           界面样式（面板、HUD、摇杆、加载条）
js/engine.js            引擎核心：渲染器、固定步长循环、输入、音效、震动、顿帧、粒子、场景、存档
js/game.js              示例游戏：配置 → 关卡数据 → 搭世界 → 标题/游戏/结算场景   ← 主要改这里
js/kit/physics.js       碰撞：角色 vs 方块，支持移动平台、触发器、地面高度查询
js/kit/camera.js        跟随镜头：平滑、提前看、一行切换第三人称/俯视/横版视角
js/kit/tween.js         补间动画 + 缓动函数（弹出、缩放、淡出），可 await
js/kit/factory.js       灯光阴影、天空雾、常用几何体、材质缓存
js/kit/assets.js        GLB 模型（含骨骼动画）、贴图、音效加载 + 进度条
js/kit/debug.js         帧率面板、自由视角、网格坐标轴
lib/three/              Three.js r187 + 插件（GLTFLoader、OrbitControls、SkeletonUtils、Stats）
assets/                 放模型 / 贴图 / 音效
```

## 部署

### 第 1 步：推到 GitHub（顺便满足"提交完整代码"）

```powershell
git init
```
```powershell
git add .
```
```powershell
git commit -m "init"
```

在 GitHub 新建一个空仓库，按页面提示执行 `git remote add origin ...` 和 `git push -u origin main`。

### 第 2 步（主链接）：Cloudflare Pages

1. 登录 https://dash.cloudflare.com → **Workers & Pages** → 创建 → 选 **Pages** → 连接 Git
2. 选择你的仓库
3. 框架预设选 **None**，构建命令**留空**，输出目录填 `/`
4. 部署完成后得到 `https://项目名.pages.dev`，之后每次 `git push` 都会自动更新

> Cloudflare 的界面经常调整。如果默认引导你创建 Worker，找 "Pages" 标签页或 "导入 Git 仓库" 的入口。

### 第 3 步（备用链接）：GitHub Pages

仓库 → Settings → Pages → Source 选 **Deploy from a branch** → 分支 `main`，目录 `/ (root)` → Save。
一两分钟后就能访问 `https://你的用户名.github.io/仓库名/`（项目里全是相对路径，子目录也能正常运行）。

### 可选：腾讯云 EdgeOne Pages

国内厂商，用法类似（连接 GitHub 仓库，无构建命令）。如果实测国内访问比 Cloudflare 快，可以把它当主链接。

## 上线自测清单

- [ ] 用**校园网**和**手机流量**分别打开链接，看加载速度（Three.js 约 2 MB，托管平台会自动压缩到 ~500 KB）
- [ ] 手机**横屏**能玩，摇杆和跳跃键好按，帧率不掉（` 键看帧率）
- [ ] 第一次点击后有声音（浏览器要求用户操作后才能出声）
- [ ] 从标题页一路玩到结算页，再来一局也正常
- [ ] 路演电脑本地也放一份，用 `python -m http.server` 跑起来，防止现场断网
- [ ] 12 月 20 日 12:00 前提交：网页链接 + 代码仓库地址
