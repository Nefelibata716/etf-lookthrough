import { describe, expect, it } from 'vitest'
import etfsData from '../data/etfs.json'
import type { EtfItem } from '../types/etf'
import {
  calcFeeDiff,
  calcLookThrough,
  calcOverlap,
  getTopOverlapAlternatives,
} from './calc'

const etfs = etfsData as unknown as EtfItem[]

describe('etfs.json 快照数据校验', () => {
  it('包含指定的 12 只 ETF，且无 GOOG 未归一化键', () => {
    const expectedTickers = [
      'VOO',
      'IVV',
      'QQQ',
      'QQQM',
      'VGT',
      'XLK',
      'SCHG',
      'MAGS',
      'MAGP',
      'SMH',
      'SOXX',
      'SCHD',
    ]
    expect(etfs.map((item) => item.ticker)).toEqual(expectedTickers)

    for (const etf of etfs) {
      expect(etf.expenseRatio).toBeGreaterThanOrEqual(0)
      expect(etf.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(Object.prototype.hasOwnProperty.call(etf.holdings, 'GOOG')).toBe(false)

      const weightSum = Object.values(etf.holdings).reduce((sum, w) => sum + w, 0)
      expect(weightSum).toBeGreaterThan(0)
      expect(weightSum).toBeLessThanOrEqual(1.0001)
    }
  })
})

describe('calcLookThrough', () => {
  it('空组合返回空结果且不报错', () => {
    const result = calcLookThrough([], etfs)
    expect(result).toEqual({
      totalAmount: 0,
      top3Concentration: 0,
      top1Weight: 0,
      top1Symbol: null,
      overlapStockCount: 0,
      holdings: [],
    })
  })

  it('金额为 0、负数、未知或重复 ticker 被安全过滤', () => {
    const zeroResult = calcLookThrough(
      [
        { ticker: 'QQQ', amount: 0 },
        { ticker: 'VOO', amount: -3 },
        { ticker: 'UNKNOWN', amount: 10 },
      ],
      etfs
    )
    expect(zeroResult.totalAmount).toBe(0)
    expect(zeroResult.holdings).toEqual([])

    const dedupResult = calcLookThrough(
      [
        { ticker: 'QQQ', amount: 0 },
        { ticker: 'QQQ', amount: 5 },
        { ticker: 'QQQ', amount: 10 },
      ],
      etfs
    )
    expect(dedupResult.totalAmount).toBe(5)
    expect(dedupResult.top1Symbol).toBe('AAPL')
    expect(dedupResult.top1Weight).toBeCloseTo(0.089, 6)
  })

  it('单只 ETF 100% 持仓时穿透权重与原始快照一致', () => {
    const result = calcLookThrough([{ ticker: 'SMH', amount: 10 }], etfs)
    expect(result.totalAmount).toBe(10)
    expect(result.top1Symbol).toBe('NVDA')
    expect(result.top1Weight).toBeCloseTo(0.205, 6)
    expect(result.top3Concentration).toBeCloseTo(0.205 + 0.128 + 0.078, 6)
    expect(result.overlapStockCount).toBe(0)
    expect(result.holdings.length).toBeLessThanOrEqual(12)
    expect(result.holdings[0].sourceCount).toBe(1)
  })

  it('多只 ETF 组合正确累加穿透占比、统计重叠股并输出 Top 12', () => {
    const result = calcLookThrough(
      [
        { ticker: 'QQQ', amount: 5 },
        { ticker: 'VOO', amount: 5 },
        { ticker: 'SMH', amount: 2 },
      ],
      etfs
    )

    expect(result.totalAmount).toBe(12)
    expect(result.holdings.length).toBe(12)

    const nvda = result.holdings.find((h) => h.symbol === 'NVDA')
    expect(nvda).toBeDefined()
    const expectedNvda = (5 / 12) * 0.085 + (5 / 12) * 0.068 + (2 / 12) * 0.205
    expect(nvda!.totalWeight).toBeCloseTo(expectedNvda, 6)
    expect(nvda!.sourceCount).toBe(3)
    expect(nvda!.contributions.map((c) => c.ticker)).toEqual(['QQQ', 'SMH', 'VOO'])

    expect(result.overlapStockCount).toBeGreaterThanOrEqual(8)
    expect(result.top3Concentration).toBeCloseTo(
      result.holdings[0].totalWeight +
        result.holdings[1].totalWeight +
        result.holdings[2].totalWeight,
      6
    )
  })

  it('将 GOOG 与 GOOGL 自动合并为 GOOGL', () => {
    const customEtfs: EtfItem[] = [
      {
        ticker: 'TESTA',
        name: 'Test A',
        category: 'growth',
        expenseRatio: 0.001,
        asOf: '2026-12-17',
        holdings: {
          GOOGL: 0.12,
          GOOG: 0.08,
          AAPL: 0.1,
        },
      },
      {
        ticker: 'TESTB',
        name: 'Test B',
        category: 'tech',
        expenseRatio: 0.001,
        asOf: '2026-12-17',
        holdings: {
          GOOG: 0.2,
          MSFT: 0.1,
        },
      },
    ]

    const result = calcLookThrough(
      [
        { ticker: 'TESTA', amount: 5 },
        { ticker: 'TESTB', amount: 5 },
      ],
      customEtfs
    )

    const googl = result.holdings.find((h) => h.symbol === 'GOOGL')
    const goog = result.holdings.find((h) => h.symbol === 'GOOG')
    expect(goog).toBeUndefined()
    expect(googl).toBeDefined()
    expect(googl!.totalWeight).toBeCloseTo(0.2, 6)
    expect(googl!.sourceCount).toBe(2)

    const overlap = calcOverlap('TESTA', 'TESTB', customEtfs, 'raw')
    expect(overlap.overlapRate).toBeCloseTo(0.2, 6)
    expect(overlap.sharedHoldings[0].symbol).toBe('GOOGL')
  })
})

describe('calcOverlap 与 Top 3 平替排序', () => {
  it('raw vs normalized 口径计算结果正确且符合预期差异', () => {
    const rawSame = calcOverlap('VOO', 'IVV', etfs, 'raw')
    const normSame = calcOverlap('VOO', 'IVV', etfs, 'normalized')
    const vooSum = Object.values(etfs.find((e) => e.ticker === 'VOO')!.holdings).reduce(
      (s, w) => s + w,
      0
    )

    expect(rawSame.overlapRate).toBeCloseTo(vooSum, 6)
    expect(normSame.overlapRate).toBeCloseTo(1, 6)
    expect(normSame.overlapRate).toBeGreaterThan(rawSame.overlapRate)

    const rawQqqVoo = calcOverlap('QQQ', 'VOO', etfs, 'raw')
    const normQqqVoo = calcOverlap('QQQ', 'VOO', etfs, 'normalized')
    expect(rawQqqVoo.overlapRate).toBeGreaterThan(0.25)
    expect(normQqqVoo.overlapRate).toBeGreaterThan(rawQqqVoo.overlapRate)
    expect(normQqqVoo.overlapRate).toBeLessThanOrEqual(1)
  })

  it('按重合度降序返回 Top 3 替代品，并正确附带费率差和前 5 大共同持仓', () => {
    const qqqAlts = getTopOverlapAlternatives('QQQ', etfs, 'raw')
    expect(qqqAlts).toHaveLength(3)
    expect(qqqAlts[0].ticker).toBe('QQQM')
    expect(qqqAlts[0].feeDiff.label).toBe('更省')
    expect(qqqAlts[0].feeDiff.diff).toBeCloseTo(-0.0005, 6)
    expect(qqqAlts[0].topSharedHoldings).toHaveLength(5)
    expect(qqqAlts[0].overlapRate).toBeGreaterThanOrEqual(qqqAlts[1].overlapRate)
    expect(qqqAlts[1].overlapRate).toBeGreaterThanOrEqual(qqqAlts[2].overlapRate)

    const vooAlts = getTopOverlapAlternatives('VOO', etfs, 'normalized')
    expect(vooAlts).toHaveLength(3)
    expect(vooAlts[0].ticker).toBe('IVV')
    expect(vooAlts[0].overlapRate).toBeCloseTo(1, 6)
    expect(vooAlts[0].feeDiff.label).toBe('持平')

    const smhAlts = getTopOverlapAlternatives('SMH', etfs, 'normalized')
    expect(smhAlts[0].ticker).toBe('SOXX')
    expect(smhAlts[0].feeDiff.label).toBe('持平')
  })

  it('calcFeeDiff 正确区分更省、更贵、持平', () => {
    expect(calcFeeDiff(0.002, 0.0015).label).toBe('更省')
    expect(calcFeeDiff(0.0003, 0.002).label).toBe('更贵')
    expect(calcFeeDiff(0.0003, 0.0003).label).toBe('持平')
  })
})
