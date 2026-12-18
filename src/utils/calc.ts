import type {
  EtfItem,
  FeeDiffResult,
  LookThroughHolding,
  LookThroughResult,
  OverlapAlternative,
  OverlapMode,
  OverlapResult,
  PortfolioItem,
  SharedHolding,
} from '../types/etf'

const EPSILON = 1e-9

export function normalizeSymbol(symbol: string): string {
  const cleaned = symbol.trim().toUpperCase()
  if (cleaned === 'GOOG') {
    return 'GOOGL'
  }
  return cleaned
}

export function normalizeHoldings(holdings: Record<string, number>): Record<string, number> {
  const normalized: Record<string, number> = {}
  for (const [rawSymbol, weight] of Object.entries(holdings)) {
    if (!Number.isFinite(weight) || weight <= 0) {
      continue
    }
    const symbol = normalizeSymbol(rawSymbol)
    normalized[symbol] = (normalized[symbol] ?? 0) + weight
  }
  return normalized
}

function scaleHoldingsIfNeeded(
  holdings: Record<string, number>,
  mode: OverlapMode
): Record<string, number> {
  if (mode === 'raw') {
    return holdings
  }
  const sum = Object.values(holdings).reduce((acc, w) => acc + w, 0)
  if (sum <= EPSILON) {
    return {}
  }
  const scaled: Record<string, number> = {}
  for (const [symbol, weight] of Object.entries(holdings)) {
    scaled[symbol] = weight / sum
  }
  return scaled
}

function buildEtfMap(etfs: EtfItem[]): Map<string, EtfItem> {
  const map = new Map<string, EtfItem>()
  for (const etf of etfs) {
    map.set(etf.ticker.trim().toUpperCase(), etf)
  }
  return map
}

export function calcLookThrough(items: PortfolioItem[], etfs: EtfItem[]): LookThroughResult {
  const empty: LookThroughResult = {
    totalAmount: 0,
    top3Concentration: 0,
    top1Weight: 0,
    top1Symbol: null,
    overlapStockCount: 0,
    holdings: [],
  }

  const etfMap = buildEtfMap(etfs)
  const seenTickers = new Set<string>()
  const validItems: Array<{ etf: EtfItem; amount: number }> = []

  for (const item of items) {
    if (!item || !Number.isFinite(item.amount) || item.amount <= 0) {
      continue
    }
    const ticker = item.ticker.trim().toUpperCase()
    if (seenTickers.has(ticker)) {
      continue
    }
    const etf = etfMap.get(ticker)
    if (!etf) {
      continue
    }
    seenTickers.add(ticker)
    validItems.push({ etf, amount: item.amount })
  }

  const totalAmount = validItems.reduce((sum, entry) => sum + entry.amount, 0)
  if (totalAmount <= EPSILON) {
    return empty
  }

  const holdingMap = new Map<
    string,
    { totalWeight: number; contributions: Array<{ ticker: string; weight: number }> }
  >()

  for (const { etf, amount } of validItems) {
    const etfShare = amount / totalAmount
    const normalizedHoldings = normalizeHoldings(etf.holdings)

    for (const [symbol, holdingWeight] of Object.entries(normalizedHoldings)) {
      const contributedWeight = etfShare * holdingWeight
      if (contributedWeight <= EPSILON) {
        continue
      }
      const existing = holdingMap.get(symbol)
      if (existing) {
        existing.totalWeight += contributedWeight
        existing.contributions.push({ ticker: etf.ticker, weight: contributedWeight })
      } else {
        holdingMap.set(symbol, {
          totalWeight: contributedWeight,
          contributions: [{ ticker: etf.ticker, weight: contributedWeight }],
        })
      }
    }
  }

  const allHoldings: LookThroughHolding[] = Array.from(holdingMap.entries())
    .map(([symbol, data]) => ({
      symbol,
      totalWeight: data.totalWeight,
      sourceCount: data.contributions.length,
      contributions: [...data.contributions].sort(
        (a, b) => b.weight - a.weight || a.ticker.localeCompare(b.ticker)
      ),
    }))
    .sort((a, b) => b.totalWeight - a.totalWeight || a.symbol.localeCompare(b.symbol))

  const top3Concentration = allHoldings
    .slice(0, 3)
    .reduce((sum, holding) => sum + holding.totalWeight, 0)
  const top1 = allHoldings[0] ?? null
  const overlapStockCount = allHoldings.filter((holding) => holding.sourceCount >= 2).length

  return {
    totalAmount,
    top3Concentration,
    top1Weight: top1 ? top1.totalWeight : 0,
    top1Symbol: top1 ? top1.symbol : null,
    overlapStockCount,
    holdings: allHoldings.slice(0, 12),
  }
}

export function calcFeeDiff(
  baseExpenseRatio: number,
  candidateExpenseRatio: number
): FeeDiffResult {
  const diff = candidateExpenseRatio - baseExpenseRatio
  const absDiff = Math.abs(diff)
  if (absDiff < EPSILON) {
    return { diff: 0, absDiff: 0, label: '持平' }
  }
  return {
    diff,
    absDiff,
    label: diff < 0 ? '更省' : '更贵',
  }
}

export function calcOverlap(
  tickerA: string,
  tickerB: string,
  etfs: EtfItem[],
  mode: OverlapMode = 'raw'
): OverlapResult {
  const normA = tickerA.trim().toUpperCase()
  const normB = tickerB.trim().toUpperCase()
  const etfMap = buildEtfMap(etfs)
  const etfA = etfMap.get(normA)
  const etfB = etfMap.get(normB)

  if (!etfA || !etfB) {
    return {
      tickerA: normA,
      tickerB: normB,
      mode,
      overlapRate: 0,
      sharedHoldings: [],
    }
  }

  const holdingsA = scaleHoldingsIfNeeded(normalizeHoldings(etfA.holdings), mode)
  const holdingsB = scaleHoldingsIfNeeded(normalizeHoldings(etfB.holdings), mode)

  const sharedHoldings: SharedHolding[] = []
  let overlapRate = 0

  for (const [symbol, weightA] of Object.entries(holdingsA)) {
    const weightB = holdingsB[symbol]
    if (!weightB || weightB <= EPSILON) {
      continue
    }
    const overlapWeight = Math.min(weightA, weightB)
    overlapRate += overlapWeight
    sharedHoldings.push({
      symbol,
      weightA,
      weightB,
      overlapWeight,
    })
  }

  sharedHoldings.sort(
    (a, b) => b.overlapWeight - a.overlapWeight || a.symbol.localeCompare(b.symbol)
  )

  return {
    tickerA: etfA.ticker,
    tickerB: etfB.ticker,
    mode,
    overlapRate,
    sharedHoldings,
  }
}

export function getTopOverlapAlternatives(
  baseTicker: string,
  etfs: EtfItem[],
  mode: OverlapMode = 'raw',
  limit = 3
): OverlapAlternative[] {
  const normBase = baseTicker.trim().toUpperCase()
  const etfMap = buildEtfMap(etfs)
  const baseEtf = etfMap.get(normBase)
  if (!baseEtf) {
    return []
  }

  const alternatives: OverlapAlternative[] = []
  for (const candidate of etfs) {
    if (candidate.ticker.trim().toUpperCase() === normBase) {
      continue
    }
    const overlap = calcOverlap(baseEtf.ticker, candidate.ticker, etfs, mode)
    const feeDiff = calcFeeDiff(baseEtf.expenseRatio, candidate.expenseRatio)
    alternatives.push({
      ticker: candidate.ticker,
      name: candidate.name,
      category: candidate.category,
      expenseRatio: candidate.expenseRatio,
      overlapRate: overlap.overlapRate,
      feeDiff,
      topSharedHoldings: overlap.sharedHoldings.slice(0, 5),
      qdiiNote: candidate.qdiiNote,
      hasSwap: candidate.hasSwap,
    })
  }

  alternatives.sort((a, b) => {
    if (Math.abs(b.overlapRate - a.overlapRate) > EPSILON) {
      return b.overlapRate - a.overlapRate
    }
    if (Math.abs(a.expenseRatio - b.expenseRatio) > EPSILON) {
      return a.expenseRatio - b.expenseRatio
    }
    return a.ticker.localeCompare(b.ticker)
  })

  return alternatives.slice(0, Math.max(0, limit))
}
