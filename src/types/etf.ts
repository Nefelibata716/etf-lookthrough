export type EtfCategory = 'broad' | 'growth' | 'tech' | 'semi' | 'dividend'

export type OverlapMode = 'raw' | 'normalized'

export type FeeDiffLabel = '更省' | '更贵' | '持平'

export interface EtfItem {
  ticker: string
  name: string
  category: EtfCategory
  expenseRatio: number // 小数，如 0.0018 表示 0.18%
  asOf: string // 快照日期，如 "2026-12-17"
  qdiiNote?: string // 可选：限购/溢价备忘
  hasSwap?: boolean // 如 MAGP / MAGS 掉期结构提示
  holdings: Record<string, number> // 代码 -> 权重小数；GOOGL/GOOG 统一归一化为 GOOGL
}

export interface PortfolioItem {
  ticker: string
  amount: number // 单位：万
}

export interface HoldingContribution {
  ticker: string // 来源 ETF 代码
  weight: number // 该 ETF 对组合中此个股的穿透占比（小数）
}

export interface LookThroughHolding {
  symbol: string // 底层个股代码
  totalWeight: number // 穿透总占比（小数）
  sourceCount: number // 来源 ETF 数量（用于标记重叠）
  contributions: HoldingContribution[] // 各 ETF 贡献明细，按 weight 降序
}

export interface LookThroughResult {
  totalAmount: number // 组合总金额（单位：万）
  top3Concentration: number // 前 3 大集中度（小数）
  top1Weight: number // 第一大重仓占比（小数）
  top1Symbol: string | null // 第一大重仓代码
  overlapStockCount: number // 被 >=2 只 ETF 重复持有的股票数
  holdings: LookThroughHolding[] // 按 totalWeight 降序，最多 Top 12
}

export interface FeeDiffResult {
  diff: number // candidate.expenseRatio - base.expenseRatio
  absDiff: number // 绝对值差
  label: FeeDiffLabel // 更省 / 更贵 / 持平
}

export interface SharedHolding {
  symbol: string
  weightA: number
  weightB: number
  overlapWeight: number // min(weightA, weightB)
}

export interface OverlapResult {
  tickerA: string
  tickerB: string
  mode: OverlapMode
  overlapRate: number // sum(min(wA, wB))
  sharedHoldings: SharedHolding[] // 按 overlapWeight 降序
}

export interface OverlapAlternative {
  ticker: string
  name: string
  category: EtfCategory
  expenseRatio: number
  overlapRate: number
  feeDiff: FeeDiffResult
  topSharedHoldings: SharedHolding[] // 前 5 大共同持仓
  qdiiNote?: string
  hasSwap?: boolean
}
