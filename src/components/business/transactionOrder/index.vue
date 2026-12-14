<template>
  <div class="transactionOrder-temp mt-20">
    <div class="orderTitle flex justify-between px-15">
      <div class="titleBox flex-1 flex justify-stretch">
        <div class="titleName half-width fs-12 text-gray">{{ $t('noun.time') }}</div>
        <div class="titleName half-width fs-12 text-gray">{{ $t('noun.direction') }}</div>
      </div>
      <div class="titleBox flex-1 flex justify-between">
        <div class="titleName half-width fs-12 text-gray">{{ $t('noun.price') }}</div>
        <div class="titleName half-width fs-12 text-gray text-right">{{ $t('noun.quantity') }}}</div>
      </div>
    </div>
    <div class="contentBox mt-20">
      <div v-for="(item, index) in dataList" :key="item.ts +'-'+ index" class="orderContent mt-15 flex justify-between px-15">
        <div class="titleBox flex-1 flex justify-stretch">
          <div class="titleName text-black fs-12 half-width">{{ formatTime(item.ts) }}</div>
          <div class="titleName text-black fs-12 half-width">
			      <text v-if="type==='FUTURES'||type==='METALS'" class="text-black fs-12" :class="item.direction == 'sell' ? 'sell-red' : 'buy-green'">{{ item.direction == 'sell'?'做空':'做多' }}</text>  
            <text v-else class="text-black fs-12" :class="item.direction == 'sell' ? 'sell-red' : 'buy-green'">{{ item.direction == 'sell'?'卖出':'买入' }}</text>
          </div>
        </div>
        <div class="titleBox flex-1 flex justify-between">
          <div class="titleName text-black fs-12 half-width">{{ item.price }}</div>
          <div class="titleName text-black fs-12 half-width text-right">{{ item.amount }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch, computed, onUnmounted } from 'vue'
import { getTradeDetail } from '@/api/quotes'
import { useControlStore } from '@/stores/control';
import { onLaunch, onLoad, onShow } from "@dcloudio/uni-app";
import { useUserStore } from '@/stores/user';
import {formatISODate} from '@/utils/util'
import { usePageAlive } from '@/composables/usePageAlive';

const MAX_TRADE_LENGTH = 50

const userStore = useUserStore();
const socketService = computed(() => userStore.socketService);

// stores
const controlStore = useControlStore();

const subSymbol = ref('') //当前订阅的交易对
let tradeHandler: any = null
let lastSymbol = ''
// 页面/组件级可见性：onHide 后即使异步 getTradeDetail 返回也不得重新订阅
let realtimeActive = true

const dataList = ref<any[]>([])

const props = defineProps({
  type: {
    type: String,
    default: 'SPOT'
  },
  /** 是否当前可见面板：非当前 tab 不订阅 trade，避免隐藏面板继续接收推送 */
  active: {
    type: Boolean,
    default: true
  },
  /** 宿主页面路由；用于极快连续切页时阻止隐藏页在异步回调中重新订阅 */
  pageRoute: {
    type: String,
    default: ''
  }
})

const pageAlive = usePageAlive(props.pageRoute)
const isComponentPageActive = () => pageAlive.isAlive()

const cleanupTrade = () => {
  if (!subSymbol.value) return
  socketService.value?.unsubscribe('trade', subSymbol.value)
  if (tradeHandler) {
    socketService.value?.off(`${subSymbol.value}-trade`, tradeHandler)
  }
  tradeHandler = null
  subSymbol.value = ''
}

const subscribeTrade = (symbol: string) => {
  if (!socketService.value || !symbol || !isComponentPageActive() || subSymbol.value === symbol) return
  cleanupTrade()
  subSymbol.value = symbol
  socketService.value.subscribe('trade', symbol)
  tradeHandler = (item: any) => {
    dataList.value.unshift(item)
    if (dataList.value.length > MAX_TRADE_LENGTH) {
      dataList.value.splice(MAX_TRADE_LENGTH)
    }
  }
  socketService.value.on(`${symbol}-trade`, tradeHandler)
}

watch(
  () => controlStore.getQuotesData(props.type)?.symbol,
  (newVal) => {
    if (!newVal || newVal === subSymbol.value) return
    dataList.value = []
    loadData({ klineType: props.type, symbol: newVal })
  }
)

// 页内 tab 切换：非当前面板立即取消 trade 订阅，当前面板重新加载并订阅
watch(
  () => props.active,
  (isActive) => {
    if (isActive) {
      if (!realtimeActive || !isComponentPageActive()) return
      // 面板隐藏期间 symbol 可能已切换，恢复时优先使用控制层当前 symbol
      const symbol = controlStore.getQuotesData(props.type)?.symbol || lastSymbol
      if (symbol) loadData({ klineType: props.type, symbol })
    } else {
      cleanupTrade()
    }
  }
)

onMounted(() => {
  realtimeActive = true
  if (!props.active || !isComponentPageActive()) return
  const symbol = controlStore.getQuotesData(props.type)?.symbol
  if (symbol) loadData({ klineType: props.type, symbol })
})

const loadData = async (params: any) => {
  if (!props.active || !realtimeActive || !isComponentPageActive()) return
  const symbol = params.symbol || controlStore.getQuotesData(props.type)?.symbol
  if (!symbol) return
  lastSymbol = symbol
  const data = await getTradeDetail({ ...params, symbol })
  // 异步返回时页面/tab 可能已隐藏，禁止在隐藏状态重新订阅 trade
  if (!props.active || !realtimeActive || !isComponentPageActive()) return
  dataList.value = Array.isArray(data) ? data.slice(0, MAX_TRADE_LENGTH) : []
  subscribeTrade(symbol)
}

// 新增时间格式化方法
const formatTime = (timestamp: number) => {
  const date = new Date(timestamp) // 毫秒级时间戳
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0') // 月份从0开始，所以需要加1
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${hours}:${minutes}:${seconds}`
}

onUnmounted(() => {
  pageAlive.dispose()
  realtimeActive = false
  cleanupTrade()
})

const suspendRealtime = () => {
  realtimeActive = false
  cleanupTrade()
}

const resumeRealtime = () => {
  if (!isComponentPageActive()) return
  realtimeActive = true
  if (!props.active) return
  const symbol = controlStore.getQuotesData(props.type)?.symbol || lastSymbol
  if (symbol) loadData({ klineType: props.type, symbol })
}

defineExpose({
  loadData,
  suspendRealtime,
  resumeRealtime
})
</script>

<style lang="scss" scoped>
.transactionOrder-temp {
  padding-bottom: 100px;
  .half-width {
    width: 45%;;
  }
  .orderTitle {

  }
  .orderContent {
    .buy-green {
      color: #18B86D;
    }
    .sell-red {
      color: #FF454E;
    }
  }
}
</style>