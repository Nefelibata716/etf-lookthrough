import type { PortfolioItem } from '../types/etf'

const STORAGE_KEY = 'etf_lookthrough_portfolio_v1'
const MAX_PORTFOLIO_SIZE = 6

export const DEFAULT_PORTFOLIO: PortfolioItem[] = [
  { ticker: 'QQQ', amount: 5 },
  { ticker: 'VOO', amount: 5 },
  { ticker: 'SMH', amount: 2 },
]

function cloneDefault(): PortfolioItem[] {
  return DEFAULT_PORTFOLIO.map((item) => ({ ...item }))
}

function sanitizePortfolio(raw: unknown): PortfolioItem[] | null {
  if (!Array.isArray(raw)) {
    return null
  }
  const seen = new Set<string>()
  const result: PortfolioItem[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const candidate = entry as { ticker?: unknown; amount?: unknown }
    if (typeof candidate.ticker !== 'string' || typeof candidate.amount !== 'number') {
      continue
    }
    const ticker = candidate.ticker.trim().toUpperCase()
    if (!ticker || seen.has(ticker) || !Number.isFinite(candidate.amount) || candidate.amount < 0) {
      continue
    }
    seen.add(ticker)
    result.push({ ticker, amount: candidate.amount })
    if (result.length >= MAX_PORTFOLIO_SIZE) {
      break
    }
  }
  return result.length >= 2 ? result : null
}

export function loadPortfolio(): PortfolioItem[] {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (!raw) {
      return cloneDefault()
    }
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    const valid = sanitizePortfolio(parsed)
    return valid ?? cloneDefault()
  } catch {
    return cloneDefault()
  }
}

export function savePortfolio(items: PortfolioItem[]): void {
  try {
    uni.setStorageSync(STORAGE_KEY, JSON.stringify(items))
  } catch {
    // 静默兜底，避免受限存储环境阻塞界面交互
  }
}

export function upsertComparePair(baseTicker: string, altTicker: string): PortfolioItem[] {
  const current = loadPortfolio()
  const normBase = baseTicker.trim().toUpperCase()
  const normAlt = altTicker.trim().toUpperCase()
  const next = current.map((item) => ({ ...item }))

  const ensureTicker = (ticker: string) => {
    if (!ticker || next.some((item) => item.ticker === ticker)) {
      return
    }
    if (next.length >= MAX_PORTFOLIO_SIZE) {
      next.pop()
    }
    next.push({ ticker, amount: 5 })
  }

  ensureTicker(normBase)
  ensureTicker(normAlt)
  savePortfolio(next)
  return next
}
