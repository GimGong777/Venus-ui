# Venus-ui

Venus 测试平台的前端工程（独立构建、独立启动、独立部署）。后端在 [`../Venus`](../Venus)，只提供 API。

- Vite 6 + Vue 3 + TypeScript 5.4 + Element Plus 2.9
- Pinia（状态）+ Vue Router（History 模式）
- 包管理器：**Yarn Classic 1.22.x**（锁文件 `yarn.lock`）

## 开发

```bash
yarn install
yarn dev          # http://localhost:5173，/api 代理到 http://localhost:8080
```

后端地址不同时设置 `VITE_API_TARGET`（开发期只影响 Vite 代理）：

```bash
VITE_API_TARGET=http://10.0.0.8:8080 yarn dev
```

或写进 `.env.local`（不入库）：

```
VITE_API_TARGET=http://10.0.0.8:8080
```

## 构建与部署

```bash
yarn build        # 先 vue-tsc --noEmit，再 vite build → dist/
yarn preview      # 本地预览 dist（含 History 回退），默认 4173
yarn typecheck    # 只做类型检查
```

后端与前端不同源时，构建前指定接口基地址（默认同源 `/api`）：

```bash
VITE_API_BASE_URL=http://10.0.0.8:8080/api yarn build
```

并在后端配置允许的来源：`CORS_ALLOWED_ORIGINS=http://<前端地址>`。

同源部署时把 `dist/` 交给静态服务器，并把 `/api` 反向代理到后端，例如：

```nginx
server {
    listen 80;
    root /opt/venus-ui/dist;
    location /assets/ { expires 7d; }
    location / { try_files $uri $uri/ /index.html; }
    location /api/ { proxy_pass http://127.0.0.1:8080; }
}
```

## 目录

```
src/
├── api/         Axios 实例与各模块接口（request.ts 统一处理 Result/错误码/401）
├── components/  布局与编辑器组件（KeyValueEditor、AssertionEditor、StepResultPanel 等）
├── styles/      设计规范令牌与 Element Plus 覆盖（theme.css，全局引入）
├── router/      路由与登录守卫
├── store/       Pinia：auth / project / execution
├── utils/       token、格式化、通用方法
└── views/       15 个页面（登录、项目列表、用例管理、接口、场景、UI 用例、执行、环境、报告、用户管理）
```

## 菜单结构

- 顶层菜单（全部同级）：项目列表、用例管理、接口、场景、UI 用例、执行、环境；系统管理员额外显示用户管理。
- 当前项目：顶栏项目切换器（项目列表来自 `GET /api/projects`，选择持久化到 `localStorage`）；接口/场景/UI 用例/执行按当前项目跳转到 `/projects/:projectId/...`；无可见项目时这些菜单禁用；在项目模块内切换项目会跳到新项目对应模块的列表页。
- 环境页面（`EnvironmentView`，`/environments`）：全局独立菜单，不关联项目、不随项目切换；管理全局环境的 Base URL、公共 Header、环境变量与启用状态。项目基本信息编辑/删除保留在项目列表页。
- 用例管理（`/cases`）：与顶栏共用 `projectStore` 的当前项目，以标签页管理该项目的接口、场景、UI 用例；新建/编辑跳转到项目内对应编辑器。
- 项目列表、用例管理、顶栏项目切换器共用同一份项目列表与当前项目状态；`router-view` 按路径 key 重建页面，切换项目后自动重新加载数据。

## 视觉规范

按 `D:\GoogleDownload\autotest_pro_ui.html`（AutoTest Pro 原型）的 Element Plus 浅色设计规范调整，统一落在 `src/styles/theme.css`（在 `element-plus/dist/index.css` 之后引入）：

- **色板**：主色 `#409EFF`（悬停 `#337ECC`）、成功 `#67C23A`、警告 `#E6A23C`、危险 `#F56C6C`、信息 `#909399`；文字 `#303133 / #606266 / #909399 / #A8ABB2`；边框 `#DCDFE6`、分割线 `#EBEEF5`、页面背景 `#F5F7FA`。
- **字体与字号**：`Helvetica Neue / PingFang SC / Microsoft YaHei`；等宽 `JetBrains Mono / Consolas / Monaco`；页面标题 20px/600、卡片标题 16px/500、正文 14px、表格/辅助 13px/12px、极小标签 11px。
- **圆角与阴影**：卡片/按钮/输入框/标签圆角 4px，登录框等容器 6px，开关胶囊 20px；卡片 `1px solid #EBEEF5` + `0 1px 4px rgba(0,0,0,.04)`，悬停 `0 2px 12px rgba(0,0,0,.06)`。
- **布局**：深色侧栏 `#1F2D3D`（展开 228px / 折叠 64px，激活主色底白字），顶栏 56px，内容区 padding 20px，卡片间距 16px，紧凑间距 8/12px；侧栏底部与顶栏展示头像、名称、角色。
- **组件**：列表页工具栏白底卡片；表格头 `#F5F7FA` / 12px / `#909399`；`el-tag` 浅底语义边框；弹窗/抽屉/消息按原型统一分隔线与浅底；`StatusTag` 运行中带旋转图标、跳过/停止用警告色。
- **登录页**：双栏卡片（左侧深蓝渐变品牌区 + 右侧表单区），窄屏隐藏品牌区。

## 约定

- 接口统一走 `src/api/request.ts`，业务响应 `{code, message, data}` 由拦截器解包；`code !== 0` 抛 `ApiError`。
- 页面路由使用 History 模式，部署时需配置 `try_files ... /index.html`。
- `dist/`、`node_modules/`、`.env.local` 不入库（见 `.gitignore`）。
