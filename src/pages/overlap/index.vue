<template>
  <view class="page-bg">
    <view class="page-wrap">
      <!-- 顶部返回与标题 -->
      <view class="header-row">
        <view>
          <text class="app-title">限购 / 平替对照</text>
          <text class="app-sub">按持仓重合度匹配 Top 3 替代 ETF</text>
        </view>
        <view class="nav-btn" @click="goIndex">
          <text class="nav-btn-text">← 返回穿透</text>
        </view>
      </view>

      <!-- 选择目标 ETF -->
      <view class="card">
        <view class="card-head">
          <text class="card-title">选择目标 ETF</text>
          <text class="card-hint">费率 {{ formatPercent(selectedEtf.expenseRatio) }}</text>
        </view>

        <picker
          mode="selector"
          :range="pickerLabels"
          :value="selectedIndex"
          @change="onSelectChange"
        >
          <view class="picker-trigger">
            <view>
              <text class="selected-ticker">{{ selectedEtf.ticker }}</text>
              <text class="selected-name">{{ selectedEtf.name }}</text>
            </view>
            <text class="picker-arrow">切换 ▾</text>
          </view>
        </picker>

        <!-- 快捷芯片 -->
        <view class="chip-grid">
          <view
            v-for="(item, idx) in etfs"
            :key="item.ticker"
            class="ticker-chip"
            :class="{ 'ticker-chip-active': idx === selectedIndex }"
            @click="selectedIndex = idx"
          >
            <text
              class="ticker-chip-text"
              :class="{ 'ticker-chip-text-active': idx === selectedIndex }"
            >
              {{ item.ticker }}
            </text>
          </view>
        </view>

        <!-- 掉期风险提示 -->
        <view v-if="selectedEtf.hasSwap" class="notice-swap">
          <text class="notice-swap-text">
            风险提示：{{ selectedEtf.ticker }} 含掉期/衍生品结构（Swap），存在对手方及结构差异风险。
          </text>
        </view>

        <!-- QDII 限购/溢价备忘 -->
        <view v-if="selectedEtf.qdiiNote" class="notice-qdii">
          <text class="notice-qdii-text">备忘：{{ selectedEtf.qdiiNote }}</text>
        </view>
      </view>

      <!-- 重合度计算口径切换 -->
      <view class="card">
        <view class="mode-row">
          <text class="card-title">重合度口径</text>
          <view class="segmented">
            <view
              class="seg-item"
              :class="{ 'seg-item-active': mode === 'raw' }"
              @click="mode = 'raw'"
            >
              <text class="seg-text" :class="{ 'seg-text-active': mode === 'raw' }">原始权重</text>
            </view>
            <view
              class="seg-item"
              :class="{ 'seg-item-active': mode === 'normalized' }"
              @click="mode = 'normalized'"
            >
              <text class="seg-text" :class="{ 'seg-text-active': mode === 'normalized' }">
                归一化权重
              </text>
            </view>
          </view>
        </view>
        <text class="mode-desc">
          {{
            mode === 'raw'
              ? '原始权重：直接按快照前十大/核心持仓权重计算 sum(min(wA, wB))。'
              : '归一化权重：先将双方快照持仓各自归一化到 100%，再计算核心结构重合度。'
          }}
        </text>
      </view>

      <!-- Top 3 平替卡片 -->
      <view class="alt-list">
        <view v-for="(alt, idx) in alternatives" :key="alt.ticker" class="card alt-card">
          <view class="alt-head">
            <view class="alt-title-group">
              <text class="alt-rank">TOP {{ idx + 1 }}</text>
              <text class="alt-ticker">{{ alt.ticker }}</text>
              <view class="fee-badge" :class="feeBadgeClass(alt.feeDiff.label)">
                <text class="fee-badge-text">
                  {{ formatFeeDiff(alt.feeDiff.label, alt.feeDiff.absDiff) }}
                </text>
              </view>
            </view>
            <view class="overlap-score">
              <text class="overlap-num">{{ formatPercent(alt.overlapRate) }}</text>
              <text class="overlap-label">重合度</text>
            </view>
          </view>

          <text class="alt-name">{{ alt.name }} · 年费率 {{ formatPercent(alt.expenseRatio) }}</text>

          <view v-if="alt.hasSwap" class="alt-swap-tip">
            <text class="alt-swap-tip-text">含掉期结构（Swap）提示</text>
          </view>

          <!-- 前 5 大共同持仓 -->
          <view class="shared-section">
            <text class="shared-title">前 5 大共同持仓</text>
            <view v-if="alt.topSharedHoldings.length === 0" class="shared-empty">
              <text class="shared-empty-text">快照核心持仓无共同重仓股</text>
            </view>
            <view v-else class="shared-chips">
              <view
                v-for="item in alt.topSharedHoldings"
                :key="item.symbol"
                class="shared-chip"
              >
                <text class="shared-chip-text">
                  {{ item.symbol }} {{ formatPercent(item.overlapWeight) }}
                </text>
              </view>
            </view>
          </view>

          <view class="compare-btn" @click="addToLookThrough(alt.ticker)">
            <text class="compare-btn-text">加入穿透对比</text>
          </view>
        </view>
      </view>

      <!-- 合规免责声明 -->
      <view class="disclaimer">
        <text class="disclaimer-text">
          ETF 持仓重合度计算工具 · 持仓为静态快照（截至 {{ selectedEtf.asOf }}），仅供参考，不构成投资建议。
        </text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import etfsData from '../../data/etfs.json'
import type { EtfItem, FeeDiffLabel, OverlapMode } from '../../types/etf'
import { getTopOverlapAlternatives } from '../../utils/calc'
import { upsertComparePair } from '../../utils/storage'

interface UniEvent {
  detail?: {
    value?: string | number
  }
}

const etfs = etfsData as unknown as EtfItem[]
const selectedIndex = ref(2) // 默认选中 QQQ，演示限购/平替场景
const mode = ref<OverlapMode>('normalized')

const selectedEtf = computed(() => etfs[selectedIndex.value] ?? etfs[0])

const pickerLabels = computed(() =>
  etfs.map((item) => `${item.ticker} · ${item.name} (${(item.expenseRatio * 100).toFixed(2)}%)`)
)

const alternatives = computed(() =>
  getTopOverlapAlternatives(selectedEtf.value.ticker, etfs, mode.value, 3)
)

function onSelectChange(event: UniEvent) {
  const idx = Number(event.detail?.value ?? 0)
  if (Number.isFinite(idx) && idx >= 0 && idx < etfs.length) {
    selectedIndex.value = idx
  }
}

function formatPercent(val: number): string {
  return `${(val * 100).toFixed(2)}%`
}

function formatFeeDiff(label: FeeDiffLabel, absDiff: number): string {
  if (label === '持平') {
    return '费率持平'
  }
  const bps = Math.round(absDiff * 10000)
  return `${label} ${bps}bps`
}

function feeBadgeClass(label: FeeDiffLabel): string {
  if (label === '更省') return 'fee-badge-save'
  if (label === '更贵') return 'fee-badge-cost'
  return 'fee-badge-flat'
}

function addToLookThrough(altTicker: string) {
  upsertComparePair(selectedEtf.value.ticker, altTicker)
  uni.showToast({
    title: `已加入 ${selectedEtf.value.ticker} + ${altTicker}`,
    icon: 'success',
  })
  setTimeout(() => {
    goIndex()
  }, 200)
}

function goIndex() {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
  } else {
    uni.reLaunch({ url: '/pages/index/index' })
  }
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
  background-color: #ffffff;
  border: 1px solid #e5e7eb;
  padding: 12rpx 20rpx;
  border-radius: 999rpx;
}

.nav-btn-text {
  color: #111827;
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
  margin-bottom: 16rpx;
}

.card-title {
  font-size: 28rpx;
  font-weight: 600;
  color: #111827;
}

.card-hint {
  font-size: 22rpx;
  color: #6b7280;
}

.picker-trigger {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background-color: #f9fafb;
  border: 1px solid #e5e7eb;
  padding: 18rpx 20rpx;
  border-radius: 14rpx;
}

.selected-ticker {
  display: block;
  font-size: 32rpx;
  font-weight: 700;
  color: #111827;
}

.selected-name {
  display: block;
  margin-top: 4rpx;
  font-size: 22rpx;
  color: #6b7280;
}

.picker-arrow {
  font-size: 24rpx;
  color: #2563eb;
  font-weight: 600;
}

.chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-top: 16rpx;
}

.ticker-chip {
  padding: 8rpx 18rpx;
  border-radius: 999rpx;
  background-color: #f3f4f6;
}

.ticker-chip-active {
  background-color: #111827;
}

.ticker-chip-text {
  font-size: 22rpx;
  color: #374151;
  font-weight: 600;
}

.ticker-chip-text-active {
  color: #ffffff;
}

.notice-swap {
  margin-top: 16rpx;
  padding: 14rpx 16rpx;
  border-radius: 12rpx;
  background-color: #fef2f2;
  border: 1px solid #fecaca;
}

.notice-swap-text {
  font-size: 22rpx;
  color: #b91c1c;
  line-height: 1.4;
}

.notice-qdii {
  margin-top: 12rpx;
  padding: 14rpx 16rpx;
  border-radius: 12rpx;
  background-color: #fffbeb;
  border: 1px solid #fde68a;
}

.notice-qdii-text {
  font-size: 22rpx;
  color: #92400e;
  line-height: 1.4;
}

.mode-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12rpx;
}

.segmented {
  display: flex;
  background-color: #f3f4f6;
  padding: 4rpx;
  border-radius: 12rpx;
}

.seg-item {
  padding: 10rpx 18rpx;
  border-radius: 10rpx;
}

.seg-item-active {
  background-color: #ffffff;
}

.seg-text {
  font-size: 22rpx;
  color: #6b7280;
}

.seg-text-active {
  color: #111827;
  font-weight: 600;
}

.mode-desc {
  display: block;
  font-size: 22rpx;
  color: #6b7280;
  line-height: 1.4;
}

.alt-list {
  display: flex;
  flex-direction: column;
}

.alt-card {
  margin-bottom: 20rpx;
}

.alt-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.alt-title-group {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex-wrap: wrap;
}

.alt-rank {
  font-size: 20rpx;
  font-weight: 700;
  color: #2563eb;
  background-color: #eff6ff;
  padding: 4rpx 10rpx;
  border-radius: 8rpx;
}

.alt-ticker {
  font-size: 32rpx;
  font-weight: 700;
  color: #111827;
}

.fee-badge {
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
}

.fee-badge-save {
  background-color: #ecfdf5;
}

.fee-badge-save .fee-badge-text {
  color: #059669;
}

.fee-badge-cost {
  background-color: #fef2f2;
}

.fee-badge-cost .fee-badge-text {
  color: #dc2626;
}

.fee-badge-flat {
  background-color: #f3f4f6;
}

.fee-badge-flat .fee-badge-text {
  color: #4b5563;
}

.fee-badge-text {
  font-size: 20rpx;
  font-weight: 600;
}

.overlap-score {
  text-align: right;
}

.overlap-num {
  display: block;
  font-size: 34rpx;
  font-weight: 700;
  color: #2563eb;
}

.overlap-label {
  display: block;
  font-size: 20rpx;
  color: #9ca3af;
}

.alt-name {
  display: block;
  margin-top: 8rpx;
  font-size: 22rpx;
  color: #6b7280;
}

.alt-swap-tip {
  margin-top: 8rpx;
}

.alt-swap-tip-text {
  font-size: 20rpx;
  color: #b91c1c;
}

.shared-section {
  margin-top: 16rpx;
  padding-top: 14rpx;
  border-top: 1px solid #f3f4f6;
}

.shared-title {
  display: block;
  font-size: 22rpx;
  color: #6b7280;
  margin-bottom: 10rpx;
}

.shared-empty-text {
  font-size: 22rpx;
  color: #9ca3af;
}

.shared-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
}

.shared-chip {
  background-color: #f9fafb;
  border: 1px solid #e5e7eb;
  padding: 6rpx 14rpx;
  border-radius: 10rpx;
}

.shared-chip-text {
  font-size: 22rpx;
  color: #374151;
}

.compare-btn {
  margin-top: 18rpx;
  background-color: #111827;
  padding: 18rpx;
  border-radius: 14rpx;
  text-align: center;
}

.compare-btn-text {
  color: #ffffff;
  font-size: 24rpx;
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
