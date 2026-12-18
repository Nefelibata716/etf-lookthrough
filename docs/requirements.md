# 项目需求：美股 ETF 持仓穿透与平替对照（uni-app MVP）

## 1. 目标与边界
- **技术栈**：uni-app（Vue 3 + TypeScript + Vite），兼容 H5 与微信小程序（`mp-weixin`）。
- **形态**：纯前端静态数据驱动的极简工具，先自用 + 微信端验证需求。
- **本期不做（严禁引入）**：后端接口、数据库、登录注册、实时行情 API、涨跌预测/荐股文案、Pinia/复杂状态库。
- **合规文案**：定位为「ETF 持仓重合度计算工具」，页面注明「持仓为静态快照，仅供参考，不构成投资建议」。

---

## 2. 目录约束（只保留必要文件）
- `src/types/etf.ts`：数据与计算结果类型定义
- `src/data/etfs.json`：12 只热门美股 ETF 的核心持仓快照
- `src/utils/calc.ts`：纯函数 `calcLookThrough`、`calcOverlap`、`calcFeeDiff`
- `src/utils/storage.ts`：基于 `uni.getStorageSync / setStorageSync` 保存用户组合
- `src/pages/index/index.vue`：持仓穿透主屏（默认首页）
- `src/pages/overlap/index.vue`：限购/平替对照页
- `src/utils/calc.test.ts`：纯函数单元测试（Vitest）

---

## 3. 数据模型（`src/types/etf.ts`）与静态数据（`src/data/etfs.json`）

### 3.1 基础类型定义
```ts
export type EtfCategory = 'broad' | 'growth' | 'tech' | 'semi' | 'dividend'
export type OverlapMode = 'raw' | 'normalized'

export interface EtfItem {
  ticker: string
  name: string
  category: EtfCategory
  expenseRatio: number             // 小数，如 0.0018 表示 0.18%
  asOf: string                     // 快照日期，如 "2026-12-17"
  qdiiNote?: string                // 可选：限购/溢价备忘
  hasSwap?: boolean                // 如 MAGP / MAGS 掉期结构提示
  holdings: Record<string, number> // 代码 -> 权重小数；GOOGL/GOOG 统一归一化为 GOOGL
}

export interface PortfolioItem {
  ticker: string
  amount: number                   // 单位：万
}
```

### 3.2 计算结果类型（供 `calc.ts` 与页面共享）
```ts
export interface HoldingContribution {
  ticker: string                   // 来源 ETF 代码
  weight: number                   // 该 ETF 对组合此个股的穿透占比（etfShare * holdingWeight）
}

export interface LookThroughHolding {
  symbol: string                   // 底层个股代码
  totalWeight: number              // 穿透总占比（小数）
  sourceCount: number              // 来源 ETF 数量（用于标记「N 只重叠」）
  contributions: HoldingContribution[] // 各 ETF 贡献明细，按 weight 降序
}

export interface LookThroughResult {
  totalAmount: number              // 组合总金额（单位：万）
  top3Concentration: number        // 前 3 大集中度（小数）
  top1Weight: number               // 第一大重仓占比（小数）
  top1Symbol: string | null        // 第一大重仓代码
  overlapStockCount: number        // 被 >=2 只 ETF 重复持有的股票数
  holdings: LookThroughHolding[]   // 按 totalWeight 降序，最多 Top 12
}

export interface FeeDiffResult {
  diff: number                     // candidate.expenseRatio - base.expenseRatio（小数）
  label: '更省' | '更贵' | '持平'
}

export interface SharedHolding {
  symbol: string
  weightA: number
  weightB: number
  overlapWeight: number            // min(weightA, weightB)
}

export interface OverlapAlternative {
  ticker: string
  name: string
  expenseRatio: number
  overlapRate: number              // 重合度（小数，范围 [0, 1]）
  feeDiff: FeeDiffResult           // 相对基准 ETF 的费率差（更省 / 更贵 / 持平）
  topSharedHoldings: SharedHolding[] // 前 5 大共同持仓
  qdiiNote?: string
  hasSwap?: boolean
}
```

### 3.3 `src/data/etfs.json` 首批覆盖 12 只 ETF
- 首批清单：`VOO`、`IVV`、`QQQ`、`QQQM`、`VGT`、`XLK`、`SCHG`、`MAGS`、`MAGP`、`SMH`、`SOXX`、`SCHD`。
- 持仓权重先使用公开可得的近期前十大/核心持仓快照（如无实时来源可先标明 `asOf` 和近似权重，保留方便后续脚本直接覆盖更新的纯 JSON 结构）。
- 数据归一化约定：同一 ETF 的 `GOOGL` 与 `GOOG` 统一合并为 `GOOGL`；`MAGS` / `MAGP` 标记 `hasSwap: true`；限购/高溢价常见标的补充 `qdiiNote`。

---

## 4. 核心算法（`src/utils/calc.ts`）

1. **`calcLookThrough(items: PortfolioItem[], etfs: EtfItem[]): LookThroughResult`**
   - 过滤金额 `<= 0`（含非有限数）或重复 / 未知 `ticker` 的项；总金额为 `0` 时返回空结果不报错。
   - 按 `etfShare * holdingWeight` 累加各底层个股的穿透占比，降序输出 **Top 12**。
   - 返回每只个股的：代码、穿透总占比、来源 ETF 数量（用于标记重叠）、各 ETF 贡献明细。
   - 同时汇总：总金额、前 3 大集中度、第一大重仓占比（及代码）、被 `>= 2` 只 ETF 重复持有的股票数。
   - 若输入原始数据中存在未归一化的 `GOOG`，可在计算层兜底归一化为 `GOOGL`（并在单测覆盖）。

2. **`calcOverlap(tickerA: string, tickerB: string, etfs: EtfItem[], mode: 'raw' | 'normalized')`**
   - 计算公式：`sum(min(wA[s], wB[s]))`。
   - `raw`：直接使用快照权重计算；`normalized`：先将两只 ETF 各自按快照持仓总和归一化到 `1` 再计算。
   - 同时提供按选中 ETF 检索替代品的能力（或作为辅助导出函数）：按重合度降序返回 **Top 3 替代品**（排除自身），并附带 `calcFeeDiff` 费率差（`更省` / `更贵` / `持平`）与前 5 大共同持仓。

3. **`calcFeeDiff(baseExpenseRatio: number, candidateExpenseRatio: number): FeeDiffResult`**
   - 比较基准 ETF 与候选平替 ETF 的年费率，输出差值及文案标签（`更省` / `更贵` / `持平`）。

---

## 5. 页面交互

### 5.1 持仓穿透页（`src/pages/index/index.vue`，默认首页）
- **初始预置**：首次打开若本地无记录，预置示例：`QQQ`（5 万）+ `VOO`（5 万）+ `SMH`（2 万）。
- **组合编辑**：支持增删 **2～6 只** ETF、修改金额（单位：万），并提供 **3 个快捷预设**：
  1. 纳指 + 标普 + 半导体（如 `QQQ` + `VOO` + `SMH`）
  2. 科技全栈（如 `QQQ` + `VGT` + `MAGS` + `SMH`）
  3. 红利对冲（如 `VOO` + `QQQM` + `SCHD`）
- **顶部 KPI 卡片**：
  - 总金额（万）
  - 前 3 大集中度（`> 20%` 用醒目警告色）
  - 第一大重仓（代码 + 占比）
  - 重叠股数量（被 `>= 2` 只 ETF 重复持有的股票数）
- **Top 12 横向条形图**：
  - 显示个股代码、穿透占比与「N 只重叠」徽标（当 `sourceCount >= 2`）。
  - 点击单行可展开每只 ETF 的贡献明细。
- **持久化与分享**：
  - 每次修改自动持久化到本地存储（`src/utils/storage.ts`）。
  - 提供「复制对比文案」按钮（生成适合发小红书 / 雪球的简短穿透总结，调用 `uni.setClipboardData`）。
- **合规与快照说明**：页面注明静态快照日期及「持仓为静态快照，仅供参考，不构成投资建议」。

### 5.2 限购/平替对照页（`src/pages/overlap/index.vue`）
- **标的切换**：顶部选择任意 ETF：
  - 若含 `hasSwap`，显示一行掉期风险提示；
  - 若有 `qdiiNote`，显示限购/溢价备忘。
- **口径切换**：支持切换「原始权重（`raw`）/ 归一化权重（`normalized`）」重合度计算口径。
- **Top 3 平替卡片**：
  - 展示重合度（%）、费率及费率差值（`更省` / `更贵` / `持平`）、前 5 大共同重仓预览。
  - 提供一键「加入穿透对比」按钮：将原 ETF 与该平替 ETF 同步/追加到首页组合并持久化，随后跳转回首页查看穿透对比。
- **合规与快照说明**：页面注明静态快照日期及「持仓为静态快照，仅供参考，不构成投资建议」。

---

## 6. UI 风格、实施顺序与验收标准

### 6.1 UI 风格
- 移动竖屏优先（390px 观感清晰，桌面端居中限宽，如 `max-width: 480px`）。
- 浅灰背景 + 白色圆角卡片，简洁无冗余动画。

### 6.2 推荐实施顺序
1. **先跑绿核心逻辑**：依次完成 `src/types/etf.ts`、`src/data/etfs.json`、`src/utils/calc.ts` 与 `src/utils/calc.test.ts`，确保 `npx vitest run` 全部通过。
2. **再写存储与页面**：完成 `src/utils/storage.ts`、`src/pages/index/index.vue`、`src/pages/overlap/index.vue` 及路由配置。
3. **最终验收**：完成类型检查、单测、H5 与微信小程序双端构建验证。

### 6.3 验收要求
1. `npx vitest run` 全绿，必须覆盖：
   - 空组合
   - 单只 100%
   - 金额为 0
   - `GOOGL`/`GOOG` 合并
   - `raw` vs `normalized` 重合度
   - Top 3 平替排序
2. TypeScript 零报错（`vue-tsc --noEmit` 通过）。
3. `npm run build:h5` 与 `npm run build:mp-weixin` 均能正常构建无报错。
4. 代码改动完成后，先列出改动文件清单和关键实现说明，再确认提交。
