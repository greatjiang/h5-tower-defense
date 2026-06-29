# 晶核守线

一个使用 React、TypeScript、Vite 制作的 H5 塔防小游戏。当前版本包含 10 个不同地图关卡、三种防御塔、金币/生命/波次、升级/出售、暂停、重开和倍速。

## 本地运行

```bash
npm install
npm run dev
```

## 构建

```bash
npm run lint
npm run build
```

## GitHub Pages 部署

项目已经包含 `.github/workflows/deploy.yml`。推送到 GitHub 的 `main` 分支后，在仓库的 `Settings -> Pages` 中把 Source 设置为 `GitHub Actions`，后续每次 push 都会自动构建并发布到 GitHub Pages。
