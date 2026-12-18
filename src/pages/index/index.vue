<template>
  <view class="page-bg">
    <view class="page-wrap">
      <!-- 顶部导航卡 -->
      <view class="header-row">
        <view>
          <text class="app-title">美股 ETF 持仓穿透</text>
          <text class="app-sub">ETF 持仓重合度计算工具 · 静态快照 {{ snapshotDate }}</text>
        </view>
        <view class="nav-btn" @click="goOverlap">
          <text class="nav-btn-text">平替对照 →</text>
        </view>
      </view>

      <!-- 组合配置卡 -->
      <view class="card">
        <view class="card-head">
          <text class="card-title">持仓组合（{{ portfolio.length }}/6 只）</text>
          <text class="card-hint">单位：万元</text>
        </view>

        <!-- 快捷预设 -->
        <view class="preset-row">
          <view
            v-for="preset in PRESETS"
            :key="preset.label"
            class="preset-chip"
            @click="applyPreset(preset.items)"
          >
            <text class="preset-chip-text">{{ preset.label }}</text>
          </view>
        </view>

        <!-- 持仓行列表 -->
        <view class="portfolio-list">
          <view v-for="(item, index) in portfolio" :key="item.ticker" class="portfolio-row">
            <view class="etf-meta">
              <text class="etf-ticker">{{ item.ticker }}</text>
              <text class="etf-name">{{ getEtfName(item.ticker) }}</text>
            </view>

            <view class="amount-box">
              <input
                class="amount-input"
                type="digit"
                :value="String(item.amount)"
                @input="onAmountInput(index, $event)"
                placeholder="0"
              />
              <text class="amount-unit">万</text>
            </view>

            <view
              class="remove-btn"
              :class="{ 'remove-btn-disabled': portfolio.length <= 2 }"
              @click="removeItem(index)"
            >
              <text class="remove-btn-text">删</text>
            </view>
          </view>
        </view>

        <!-- 添加 ETF -->
        <view v-if="portfolio.length < 6 && availableEtfs.length > 0" class="add-row">
          <picker
            mode="selector"
            :range="availableLabels"
            :value="addPickerIndex"
            @change="onAddPickerChange"
            class="add-picker"
          >
            <view class="picker-trigger">
              <text class="picker-text">
                + 添加 ETF：{{ availableEtfs[addPickerIndex]?.ticker }}
              </text>
              <text class="picker-arrow">▾</text>
            </view>
          </picker>
          <view class="add-confirm-btn" @click="addSelectedEtf">
            <text class="add-confirm-text">加入</text>
          </view>
        </view>
      </view>

      <!-- 顶部 KPI 卡片 -->
      <view class="kpi-grid">
        <view class="kpi-card">
          <text class="kpi-label">组合总金额</text>
          <text class="kpi-value">{{ formatWan(result.totalAmount) }} 万</text>
        </view>

        <view class="kpi-card" :class="{ 'kpi-card-warn': isTop3High }">
          <text class="kpi-label">前 3 大集中度</text>
          <text class="kpi-value" :class="{ 'kpi-value-warn': isTop3High }">
            {{ formatPercent(result.top3Concentration) }}
          </text>
          <text v-if="isTop3High" class="kpi-warn-tag">超 20% 偏集中</text>
        </view>

        <view class="kpi-card">
          <text class="kpi-label">第一大重仓</text>
          <text class="kpi-value">
            {{ result.top1Symbol ? `${result.top1Symbol} ${formatPercent(result.top1Weight)}` : '-' }}
          </text>
        </view>

        <view class="kpi-card">
          <text class="kpi-label">重叠股数量</text>
          <text class="kpi-value">{{ result.overlapStockCount }} 只</text>
        </view>
      </view>

      <!-- Top 12 穿透条形图 -->
      <view class="card">
        <view class="card-head">
          <text class="card-title">底层持仓穿透 Top 12</text>
          <text class="card-hint">点击单行展开来源</text>
        </view>

        <view v-if="result.holdings.length === 0" class="empty-box">
          <text class="empty-text">请输入大于 0 的持仓金额查看穿透结果</text>
        </view>

        <view v-else class="holding-list">
          <view
            v-for="(holding, idx) in result.holdings"
            :key="holding.symbol"
            class="holding-item"
            @click="toggleExpand(holding.symbol)"
          >
            <view class="holding-top">
              <view class="holding-left">
                <text class="rank-num">{{ idx + 1 }}</text>
                <text class="stock-symbol">{{ holding.symbol }}</text>
                <view v-if="holding.sourceCount >= 2" class="overlap-badge">
                  <text class="overlap-badge-text">{{ holding.sourceCount }} 只重叠</text>
                </view>
              </view>
              <view class="holding-right">
                <text class="holding-pct">{{ formatPercent(holding.totalWeight) }}</text>
                <text class="expand-icon">{{ expandedSymbol === holding.symbol ? '▴' : '▾' }}</text>
              </view>
            </view>

            <view class="bar-track">
              <view
                class="bar-fill"
                :class="{ 'bar-fill-overlap': holding.sourceCount >= 2 }"
                :style="{ width: getBarWidth(holding.totalWeight) }"
              />
            </view>

            <view v-if="expandedSymbol === holding.symbol" class="detail-box">
              <view
                v-for="contrib in holding.contributions"
                :key="contrib.ticker"
                class="detail-row"
              >
                <text class="detail-ticker">{{ contrib.ticker }}</text>
                <text class="detail-weight">贡献 {{ formatPercent(contrib.weight) }}</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <!-- 复制对比文案 -->
      <view class="action-bar">
        <view class="copy-btn" @click="copySummary">
          <text class="copy-btn-text">复制对比文案（小红书 / 雪球）</text>
        </view>
      </view>

      <!-- 合规免责声明 -->
      <view class="disclaimer">
        <text class="disclaimer-text">
          ETF 持仓重合度计算工具 · 持仓为静态快照（截至 {{ snapshotDate }}），仅供参考，不构成投资建议。
        </text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import etfsData from '../../data/etfs.json'
import type { EtfItem, PortfolioItem } from '../../types/etf'
import { calcLookThrough } from '../../utils/calc'
import { loadPortfolio, savePortfolio } from '../../utils/storage'

interface UniEvent {
  detail?: {
    value?: string | number
  }
}

const etfs = etfsData as unknown as EtfItem[]
const etfMap = new Map(etfs.map((item) => [item.ticker, item]))
const snapshotDate = etfs[0]?.asOf ?? '2026-12-17'

const PRESETS: Array<{ label: string; items: PortfolioItem[] }> = [
  {
    label: '纳指+标普+半导体',
    items: [
      { ticker: 'QQQ', amount: 5 },
      { ticker: 'VOO', amount: 5 },
      { ticker: 'SMH', amount: 2 },
    ],
  },
  {
    label: '科技全栈',
    items: [
      { ticker: 'QQQ', amount: 4 },
      { ticker: 'VGT', amount: 3 },
      { ticker: 'MAGS', amount: 2 },
      { ticker: 'SMH', amount: 3 },
    ],
  },
  {
    label: '红利对冲',
    items: [
      { ticker: 'VOO', amount: 5 },
      { ticker: 'QQQM', amount: 4 },
      { ticker: 'SCHD', amount: 3 },
    ],
  },
]

const portfolio = ref<PortfolioItem[]>(loadPortfolio())
const addPickerIndex = ref(0)
const expandedSymbol = ref<string | null>(null)

onShow(() => {
  portfolio.value = loadPortfolio()
  addPickerIndex.value = 0
})

const result = computed(() => calcLookThrough(portfolio.value, etfs))
const isTop3High = computed(() => result.value.top3Concentration > 0.2)

const availableEtfs = computed(() => {
  const existing = new Set(portfolio.value.map((item) => item.ticker))
  return etfs.filter((item) => !existing.has(item.ticker))
})

const availableLabels = computed(() =>
  availableEtfs.value.map(
    (item) => `${item.ticker} · ${item.name} (${(item.expenseRatio * 100).toFixed(2)}%)`
  )
)

const maxHoldingWeight = computed(() => {
  const first = result.value.holdings[0]
  return first ? first.totalWeight : 0
})

function persist() {
  savePortfolio(portfolio.value)
}

function getEtfName(ticker: string): string {
  return etfMap.get(ticker)?.name ?? ticker
}

function onAmountInput(index: number, event: Event | UniEvent) {
  const detail = (event as UniEvent).detail
  const raw = String(detail?.value ?? '').trim()
  const parsed = raw === '' ? 0 : Number(raw)
  if (!Number.isFinite(parsed) || parsed < 0) {
    return
  }
  portfolio.value[index].amount = parsed
  persist()
}

function removeItem(index: number) {
  if (portfolio.value.length <= 2) {
    uni.showToast({ title: '至少保留 2 只 ETF', icon: 'none' })
    return
  }
  portfolio.value.splice(index, 1)
  addPickerIndex.value = 0
  persist()
}

function onAddPickerChange(event: UniEvent) {
  const idx = Number(event.detail?.value ?? 0)
  if (Number.isFinite(idx) && idx >= 0) {
    addPickerIndex.value = idx
  }
}

function addSelectedEtf() {
  if (portfolio.value.length >= 6) {
    uni.showToast({ title: '最多支持 6 只 ETF', icon: 'none' })
    return
  }
  const target = availableEtfs.value[addPickerIndex.value]
  if (!target) {
    return
  }
  portfolio.value.push({ ticker: target.ticker, amount: 3 })
  addPickerIndex.value = 0
  persist()
}

function applyPreset(items: PortfolioItem[]) {
  portfolio.value = items.map((item) => ({ ...item }))
  addPickerIndex.value = 0
  expandedSymbol.value = null
  persist()
}

function toggleExpand(symbol: string) {
  expandedSymbol.value = expandedSymbol.value === symbol ? null : symbol
}

function getBarWidth(weight: number): string {
  if (maxHoldingWeight.value <= 0) {
    return '0%'
  }
  const ratio = Math.min(100, Math.max(4, (weight / maxHoldingWeight.value) * 100))
  return `${ratio.toFixed(1)}%`
}

function formatPercent(val: number): string {
  return `${(val * 100).toFixed(2)}%`
}

function formatWan(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1)
}

function goOverlap() {
  uni.navigateTo({ url: '/pages/overlap/index' })
}

function copySummary() {
  const res = result.value
  if (res.totalAmount <= 0 || res.holdings.length === 0) {
    uni.showToast({ title: '请先输入有效持仓金额', icon: 'none' })
    return
  }
  const comboText = portfolio.value
    .filter((i) => i.amount > 0)
    .map((i) => `${i.ticker}(${formatWan(i.amount)}万)`)
    .join(' + ')
  const top5Text = res.holdings
    .slice(0, 5)
    .map(
      (h, idx) =>
        `${idx + 1}. ${h.symbol} ${formatPercent(h.totalWeight)}${
          h.sourceCount >= 2 ? `（${h.sourceCount}只重叠）` : ''
        }`
    )
    .join('\n')

  const text = [
    `【美股 ETF 持仓穿透结果】`,
    `组合：${comboText}（共 ${formatWan(res.totalAmount)} 万）`,
    `前 3 大集中度：${formatPercent(res.top3Concentration)}｜第一大重仓：${res.top1Symbol ?? '-'} ${formatPercent(res.top1Weight)}｜重叠股：${res.overlapStockCount} 只`,
    `穿透前 5 大个股：`,
    top5Text,
    `注：静态快照（${snapshotDate}），仅供参考，不构成投资建议。`,
  ].join('\n')

  uni.setClipboardData({
    data: text,
    success: () => {
      uni.showToast({ title: '已复制对比文案', icon: 'success' })
    },
  })
}
</script>

<style scoped>
.page-bg {
  min-height: 100vh;
  background-color: #f4f5f7;
  padding: 24rpx 24rpx 48rpx;
}

.page-wrap {
  max-width: 480px;
  margin: 0 auto;
}

.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20rpx;
}

.app-title {
  display: block;
  font-size: 36rpx;
  font-weight: 700;
  color: #111827;
}

.app-sub {
  display: block;
  margin-top: 4rpx;
  font-size: 22rpx;
  color: #6b7280;
}

.nav-btn {
  background-color: #111827;
  padding: 14rpx 22rpx;
  border-radius: 999rpx;
}

.nav-btn-text {
  color: #ffffff;
  font-size: 24rpx;
  font-weight: 600;
}

.card {
  background-color: #ffffff;
  border-radius: 20rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 18rpx;
}

.card-title {
  font-size: 28rpx;
  font-weight: 600;
  color: #111827;
}

.card-hint {
  font-size: 22rpx;
  color: #9ca3af;
}

.preset-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-bottom: 20rpx;
}

.preset-chip {
  background-color: #f3f4f6;
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
}

.preset-chip-text {
  font-size: 22rpx;
  color: #374151;
}

.portfolio-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.portfolio-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 14rpx 16rpx;
  background-color: #f9fafb;
  border-radius: 14rpx;
}

.etf-meta {
  flex: 1;
  min-width: 0;
}

.etf-ticker {
  display: block;
  font-size: 28rpx;
  font-weight: 700;
  color: #111827;
}

.etf-name {
  display: block;
  font-size: 20rpx;
  color: #6b7280;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.amount-box {
  display: flex;
  align-items: center;
  background-color: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 10rpx;
  padding: 8rpx 12rpx;
  width: 148rpx;
}

.amount-input {
  flex: 1;
  font-size: 28rpx;
  font-weight: 600;
  color: #111827;
  text-align: right;
  min-width: 0;
}

.amount-unit {
  font-size: 22rpx;
  color: #6b7280;
  margin-left: 6rpx;
}

.remove-btn {
  padding: 10rpx 16rpx;
  border-radius: 10rpx;
  background-color: #fee2e2;
}

.remove-btn-disabled {
  background-color: #f3f4f6;
  opacity: 0.6;
}

.remove-btn-text {
  font-size: 22rpx;
  color: #dc2626;
}

.remove-btn-disabled .remove-btn-text {
  color: #9ca3af;
}

.add-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 18rpx;
}

.add-picker {
  flex: 1;
}

.picker-trigger {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background-color: #f3f4f6;
  padding: 16rpx 20rpx;
  border-radius: 12rpx;
}

.picker-text {
  font-size: 24rpx;
  color: #374151;
}

.picker-arrow {
  font-size: 24rpx;
  color: #6b7280;
}

.add-confirm-btn {
  background-color: #2563eb;
  padding: 16rpx 28rpx;
  border-radius: 12rpx;
}

.add-confirm-text {
  font-size: 24rpx;
  font-weight: 600;
  color: #ffffff;
}

.kpi-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  margin-bottom: 20rpx;
}

.kpi-card {
  width: calc(50% - 8rpx);
  background-color: #ffffff;
  border-radius: 18rpx;
  padding: 20rpx;
}

.kpi-card-warn {
  background-color: #fef2f2;
  border: 1px solid #fecaca;
}

.kpi-label {
  display: block;
  font-size: 22rpx;
  color: #6b7280;
}

.kpi-value {
  display: block;
  margin-top: 8rpx;
  font-size: 32rpx;
  font-weight: 700;
  color: #111827;
}

.kpi-value-warn {
  color: #dc2626;
}

.kpi-warn-tag {
  display: inline-block;
  margin-top: 6rpx;
  font-size: 20rpx;
  color: #dc2626;
}

.empty-box {
  padding: 40rpx 0;
  text-align: center;
}

.empty-text {
  font-size: 24rpx;
  color: #9ca3af;
}

.holding-list {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.holding-item {
  padding-bottom: 14rpx;
  border-bottom: 1px solid #f3f4f6;
}

.holding-item:last-child {
  padding-bottom: 0;
  border-bottom: none;
}

.holding-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10rpx;
}

.holding-left {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.rank-num {
  width: 34rpx;
  font-size: 22rpx;
  color: #9ca3af;
  font-weight: 600;
}

.stock-symbol {
  font-size: 28rpx;
  font-weight: 700;
  color: #111827;
}

.overlap-badge {
  background-color: #eff6ff;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
}

.overlap-badge-text {
  font-size: 20rpx;
  color: #2563eb;
  font-weight: 600;
}

.holding-right {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.holding-pct {
  font-size: 26rpx;
  font-weight: 600;
  color: #111827;
}

.expand-icon {
  font-size: 22rpx;
  color: #9ca3af;
}

.bar-track {
  width: 100%;
  height: 14rpx;
  background-color: #f3f4f6;
  border-radius: 999rpx;
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  background-color: #94a3b8;
  border-radius: 999rpx;
}

.bar-fill-overlap {
  background-color: #2563eb;
}

.detail-box {
  margin-top: 12rpx;
  padding: 12rpx 16rpx;
  background-color: #f9fafb;
  border-radius: 12rpx;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.detail-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.detail-ticker {
  font-size: 22rpx;
  font-weight: 600;
  color: #374151;
}

.detail-weight {
  font-size: 22rpx;
  color: #6b7280;
}

.action-bar {
  margin-bottom: 20rpx;
}

.copy-btn {
  background-color: #111827;
  padding: 22rpx;
  border-radius: 16rpx;
  text-align: center;
}

.copy-btn-text {
  color: #ffffff;
  font-size: 26rpx;
  font-weight: 600;
}

.disclaimer {
  padding: 8rpx 12rpx;
  text-align: center;
}

.disclaimer-text {
  font-size: 20rpx;
  color: #9ca3af;
  line-height: 1.5;
}
</style>
