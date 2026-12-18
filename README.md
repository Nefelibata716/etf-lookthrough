# etf-lookthrough

美股 ETF 持仓穿透与平替对照工具（uni-app Vue 3 + TypeScript + Vite，支持 H5 与微信小程序）。

> 合规声明：本工具定位为「ETF 持仓重合度计算工具」，持仓为静态快照，仅供参考，不构成投资建议。

## 功能概览
- **持仓穿透（首页）**：支持 2～6 只 ETF 组合录入与快捷预设，实时计算总金额、前 3 大集中度（`> 20%` 醒目警告）、第一大重仓、重叠股数量，展示 Top 12 横向条形图及单行来源明细，支持本地持久化与一键复制对比文案。
- **限购 / 平替对照页**：支持 12 只热门美股 ETF 切换、掉期结构与 QDII 限购备忘提示、`raw` / `normalized` 双口径重合度对比、Top 3 平替卡片与一键「加入穿透对比」。

## 项目架构

本项目采用**零后端、纯前端静态驱动的极简三层架构**，核心业务收敛在 7 个文件内，不引入后端接口、数据库、登录或 Pinia 状态库：

```text
[静态快照数据]                  [纯计算 & 本地存储]                    [双端页面视图]
src/data/etfs.json  ───┐
src/types/etf.ts    ───┼──▶  src/utils/calc.ts (纯函数)  ──▶  pages/index/index.vue (持仓穿透)
                       │       ▲                              pages/overlap/index.vue (平替对照)
                       │       │ (单元测试直接验证)              ▲  │
                       │     src/utils/calc.test.ts            │  │ 自动读写组合
                       └──▶  src/utils/storage.ts ─────────────┘  ▼
                             (uni.get/setStorageSync)        本地缓存
```

- **数据与类型解耦**：`src/data/etfs.json` 保持纯数组快照结构，方便后续脚本直接覆盖更新，无需改动业务逻辑。
- **计算与平台解耦**：`src/utils/calc.ts` 不依赖任何 `uni.*` 或 DOM API，可直接在 Node 环境下通过 Vitest 单元测试验证。
- **单向响应式更新**：页面内通过 Vue 3 `ref` + `computed` 驱动实时重算，组合修改自动写入本地存储。

## 目录结构

```text
etf-lookthrough/
├── docs/
│   └── requirements.md          # 项目需求与验收规范
├── src/
│   ├── types/
│   │   └── etf.ts               # 核心数据与计算结果 TypeScript 类型定义
│   ├── data/
│   │   └── etfs.json            # 12 只美股 ETF 核心持仓静态快照
│   ├── utils/
│   │   ├── calc.ts              # 穿透计算、重合度(raw/normalized)、费率差与 Top 3 平替
│   │   ├── calc.test.ts         # 纯函数 Vitest 单元测试
│   │   └── storage.ts           # 基于 uni 本地存储封装组合读写与默认示例
│   ├── pages/
│   │   ├── index/index.vue      # 默认首页：组合录入、KPI、Top 12 穿透条形图、复制文案
│   │   └── overlap/index.vue    # 平替页：标的切换、掉期/QDII 提示、双口径 Top 3 平替
│   ├── App.vue                  # 应用根组件与全局基础样式
│   ├── main.ts                  # Vue 3 / uni-app 应用入口
│   ├── pages.json               # 页面路由与导航栏配置
│   ├── manifest.json            # 应用元信息、H5 路由与微信小程序配置
│   └── env.d.ts                 # Vite 与 uni-app 全局类型声明
├── index.html                   # H5 宿主页面模板
├── vite.config.ts               # Vite 构建配置（接入 uni 插件）
├── vitest.config.ts             # Vitest 测试配置
├── tsconfig.json                # TypeScript 编译与类型检查配置
├── package.json                 # 依赖与构建/测试脚本
└── README.md                    # 项目说明文档
```

## 技术栈与框架作用

| 技术 / 包 | 在本项目中的作用 |
| :--- | :--- |
| **uni-app**（`@dcloudio/uni-app`、`@dcloudio/vite-plugin-uni`、`uni-h5`、`uni-mp-weixin`） | **一套代码编译多端**。统一使用 `<view>` / `<text>` / `<picker>` 组件与 `uni.*` API（本地存储、路由、剪贴板、Toast），分别构建 H5 网页与微信小程序包。 |
| **Vue 3**（Composition API `<script setup>`） | **界面与响应式引擎**。通过 `ref` 与 `computed` 自动重算穿透结果与平替列表，无需手动操作 DOM，也无需引入 Pinia。 |
| **Vite** | **开发服务器与打包器**。提供 H5 本地热更新，并配合 `@dcloudio/vite-plugin-uni` 输出 H5 与微信小程序产物。 |
| **TypeScript + vue-tsc** | **静态类型检查**。约束 `etfs.json`、`calc.ts`、页面模板与 `uni.*` 调用，在构建前拦截字段与类型错误。 |
| **Vitest** | **单元测试框架**。脱离浏览器与小程序环境，直接验证 `calc.ts` 的穿透叠加、边界过滤、`GOOGL/GOOG` 归一化、`raw/normalized` 重合度与 Top 3 排序。 |

## 常用命令

```bash
# 安装依赖
npm install

# 运行单元测试
npx vitest run

# TypeScript 类型检查
npx vue-tsc --noEmit

# 本地开发预览（H5 / 微信小程序）
npm run dev:h5
npm run dev:mp-weixin

# 构建生产产物
npm run build:h5
npm run build:mp-weixin

# 本地预览已打包的 H5 静态产物
python3 -m http.server 8080 -d dist/build/h5
```

## 文档
- 需求与验收规范：[docs/requirements.md](./docs/requirements.md)
