<template>
  <div class="trend-temp">
    <div class="trend-temp-header">
      <div class="flex pos-fixed checkBitBox bg-white px-20">
        <div class="flex checckBitBtn mr-5" @click="checkBit">
          <div class="checckBitImgBox mr-5">
            <image
              src="/static/images/checkBit.png"
              mode="scaleToFill"
            />
          </div>
          <div>{{ symbolInfo }}</div>
        </div>
        <div v-if="rose > 0" class="increaseAndDecreaseBox flex items-center bg-light-success px-5 fs-12">
          <text class="text-light-green">{{ formartRose(rose) }}</text>
        </div>
        <div v-if="rose < 0" class="increaseAndDecreaseBox flex items-center bg-pink px-5 fs-12">
          <text class="text-red">{{ formartRose(rose) }}</text>
        </div>
      </div>
      <div class="flex items-center justify-between pt-10">
        <div class="flex-1">
          <div class="fs-28 text-red">{{ lastPrice }}</div>
          <div class="fs-12 text-black">≈ {{ lastPrice }} USD</div>
        </div>
        <div class="fs-12 text-gray flex-1">
          <div class="flex items-center justify-between">
            <div>{{$t('chart.indicators.high24h')}}</div>
            <div>{{ HIGH24h }}</div>
          </div>
          <div class="flex items-center justify-between">
            <div>{{$t('chart.indicators.low24h')}}</div>
            <div>{{ LOW24h }}</div>
          </div>
          <div class="flex items-center justify-between">
            <div>{{$t('chart.indicators.volume24h')}}</div>
            <div>{{ VOL24h }}</div>
          </div>
        </div>
      </div>
    </div>
    <!-- 这里是走势图！！ -->
    <!-- #ifdef H5 -->
    <lightWeightChart 
      ref="chartRef"
      v-model:data="candleData"
      :ema-configs="emaConfigs"
      :theme="theme"
      :initial-interval="currentInterval"
      @interval-change="handleIntervalChange"
      :hasMore="hasMore"
      @load-more-data="handleLoadMore"
    ></lightWeightChart>
    <!-- #endif -->
    <!-- #ifdef APP-PLUS -->
    <appplusKlinecharts
      ref="appplusKlinechartsRef"
      v-model:chartData="candleData"
      v-model:updateTrigger="updateTrigger"
      @chart-ready="onChartReady"
    ></appplusKlinecharts>
    <!-- #endif -->

    <!-- <button @click="toggleTheme">切换主题</button> -->
    <floatingPanelProps ref="floatingPanelPropsRef" :page-route="pageRoute"></floatingPanelProps>
  </div>
</template>

<script lang="ts" setup>
import { ref, defineComponent, onMounted, onUnmounted, nextTick, computed, watch } from 'vue';
import lightWeightChart from '@/components/LightweightChart/index.vue';
import appplusKlinecharts from '@/components/appplusKlinecharts/index.vue'
import { getKlineHistory,getTicker } from '@/api/quotes';
import { useControlStore } from '@/stores/control';
import { useUserStore } from '@/stores/user';
import floatingPanelProps from '@/components/business/floatingPanelSpot/index.vue';
import { formartRose } from '@/utils/util';
import { usePageAlive } from '@/composables/usePageAlive';
// import appLightweightChart from '@/components/appLightweightChart/index.vue';
import type {  UTCTimestamp } from 'lightweight-charts';

const props = defineProps({
  type:{
	  type:String,
	  default:'SPOT'
  },
  /** 宿主页面路由；用于极快连续切页时阻止隐藏页在异步回调中恢复订阅 */
  pageRoute: {
	  type: String,
	  default: ''
  }
})

let realtimeActive = false
let disposed = false
const pageAlive = usePageAlive(props.pageRoute)
const isComponentPageActive = () => !disposed && pageAlive.isAlive()

// stores
const controlStore = useControlStore();
const userStore = useUserStore();
const socketService = computed(() => userStore.socketService);
const chartRef: any = ref(null)
const appplusKlinechartsRef: any = ref(null)
const floatingPanelPropsRef: any = ref(null) //行情列表引用

const themeVal = uni.getStorageSync('APP_THEME') || 'light'

const theme = ref<'light' | 'dark'>('light')
const currentInterval = ref(300) // 间隔多少时间的图表数据（秒）

const symbolInfo = ref('BTC/USDT')
const timeInterval = ref('min_15') // K线周期,可用值:min_1,min_5,min_15,min_30,min_60,hour_4,day_1
const rose = ref(0) //实时最新涨跌幅比例
const HIGH24h = ref(0) //24h最高
const LOW24h = ref(0) //24h最低
const VOL24h = ref(0) //24h交易额
const lastPrice = ref(0) //最新成交价
const hasMore = ref(true) //是否已读完K线全部数据

// 新增指示图表是否已准备好的状态
const chartReady = ref(false)

// 图表 interval（秒）与 socket 订阅周期的映射，初始必须与 currentInterval 对齐
const socketValByInterval: Record<number, string> = {
  60: '1m',
  300: '5m',
  900: '15m',
  1800: '30m',
  3600: '1h',
  14400: '4h',
  86400: '1d'
}
const defaultSocketVal = ref(socketValByInterval[currentInterval.value] || '5m')

// 历史请求窗口（毫秒），修正原实现 100 倍偏差
const intervalMap:any = {
  'min_1': 60 * 1000,
  'min_5': 5 * 60 * 1000,
  'min_15': 15 * 60 * 1000,
  'min_30': 30 * 60 * 1000,
  'min_60': 60 * 60 * 1000,
  'hour_4': 4 * 60 * 60 * 1000,
  'day_1': 24 * 60 * 60 * 1000
}

const candleData:any = ref([])
const updateTrigger = ref(0) // 用于更新图表数据的触发器
const candleDataString: any = ref('[]') // 用于传递给renderjs的字符串数据

// EMA配置
const emaConfigs = ref([
  {
    period: 7,
    color: '#FFA726',
    lineWidth: 2,
    visible: true
  },
  {
    period: 14,
    color: '#42A5F5',
    lineWidth: 2,
    visible: true
  },
  {
    period: 28,
    color: '#7E57C2',
    lineWidth: 2,
    visible: true
  }
])

// 颜色配置需要符合新的类型定义
const candleColors = ref({
  upColor: '#089981',
  downColor: '#F23645',
  wickUpColor: '#08998180',
  wickDownColor: '#F2364580',
  borderVisible: false, // 新增边框控制
  priceLineVisible: true // 显示价格线
})

// -------------------------- 订阅生命周期管理 --------------------------
let subscribedSymbol = ''
let subscribedKlineSocketVal = ''
let tickerHandler: any = null
let klineHandler: any = null
let klineHandlerTopic = ''

const applyRealtimeCandle = (data: any) => {
  if (!data || data.startTime === undefined) return
  const candle = {
    time: Number(data.startTime) / 1000,
    open: Number(data.open),
    high: Number(data.high),
    low: Number(data.low),
    close: Number(data.close ?? lastPrice.value),
    volume: Number(data.vol)
  }
  if (
    !Number.isFinite(candle.time) ||
    !Number.isFinite(candle.open) ||
    !Number.isFinite(candle.high) ||
    !Number.isFinite(candle.low) ||
    !Number.isFinite(candle.close)
  ) {
    return
  }
  const list = candleData.value as any[]
  const last = list[list.length - 1]
  if (!last || candle.time > last.time) {
    list.push(candle)
    if (list.length > 500) list.splice(0, list.length - 500)
    // #ifdef H5
    chartRef.value?.appendNewCandle(candle)
    // #endif
    // #ifdef APP-PLUS
    if (chartReady.value && appplusKlinechartsRef.value) {
      appplusKlinechartsRef.value.appendNewCandle(candle)
    }
    // #endif
  } else if (candle.time === last.time) {
    list[list.length - 1] = candle
    // #ifdef H5
    chartRef.value?.updateLastCandle(candle)
    // #endif
    // #ifdef APP-PLUS
    if (chartReady.value && appplusKlinechartsRef.value) {
      appplusKlinechartsRef.value.updateLastCandle(candle)
    }
    // #endif
  }
  // candle.time < last.time：旧周期/迟到消息，忽略
}

const cleanupTicker = () => {
  if (!subscribedSymbol) return
  socketService.value?.unsubscribe('ticker', subscribedSymbol)
  if (tickerHandler) {
    socketService.value?.off(`${subscribedSymbol}-ticker`, tickerHandler)
  }
  tickerHandler = null
}

const cleanupKline = () => {
  if (!subscribedSymbol || !subscribedKlineSocketVal) return
  socketService.value?.unsubscribe(`kline-${subscribedKlineSocketVal}`, subscribedSymbol)
  if (klineHandler && klineHandlerTopic) {
    socketService.value?.off(klineHandlerTopic, klineHandler)
  }
  klineHandler = null
  klineHandlerTopic = ''
  subscribedKlineSocketVal = ''
}

const cleanupSubscription = () => {
  cleanupKline()
  cleanupTicker()
  subscribedSymbol = ''
}

const subscribeKline = () => {
  if (!socketService.value || !symbolInfo.value || disposed || !realtimeActive || !isComponentPageActive()) return
  const socketVal = defaultSocketVal.value
  const topic = `${symbolInfo.value}-kline-${socketVal}`
  if (subscribedKlineSocketVal === socketVal && klineHandlerTopic === topic) return
  cleanupKline()
  socketService.value.subscribe(`kline-${socketVal}`, symbolInfo.value)
  subscribedKlineSocketVal = socketVal
  klineHandlerTopic = topic
  klineHandler = (data: any, type?: string) => {
    if (type === 'reconnect') {
      const currentTime = Date.now()
      loadData(currentTime - intervalMap[getPeriodByInterval(currentInterval.value)], currentTime, true)
      return
    }
    applyRealtimeCandle(data)
  }
  socketService.value.on(topic, klineHandler)
}

const subScribe = (symbol: string) => {
  if (!socketService.value || !symbol || !isComponentPageActive()) return
  if (subscribedSymbol && subscribedSymbol !== symbol) cleanupSubscription()
  if (!subscribedSymbol) {
    socketService.value.subscribe('ticker', symbol)
    subscribedSymbol = symbol
    tickerHandler = (data: any) => {
      rose.value = Number((data.close - data.open) / data.open * 100).toFixed(2)
      HIGH24h.value = data.high
      LOW24h.value = data.low
      VOL24h.value = data.vol
      lastPrice.value = data.close
    }
    socketService.value.on(`${symbol}-ticker`, tickerHandler)
  }
  subscribeKline()
}

// 新增图表准备好的回调
const onChartReady = () => {
  chartReady.value = true
  console.log('KLine图表已准备好')
  
  // 如果已经有数据，确保图表能够显示数据
  if (candleData.value.length > 0) {
    updateTrigger.value = Date.now()
  }
}

// 图表错误处理
const onChartError = (error:any) => {
  console.error('图表错误:', error);
};

// 切换交易对：先清理旧 symbol 的 ticker + K 线订阅，再加载新历史并订阅
watch(
  () => controlStore.getQuotesData(props.type)?.symbol,
  (newSymbol) => {
    if (!newSymbol || newSymbol === symbolInfo.value || !realtimeActive || !isComponentPageActive()) return
    cleanupSubscription()
    symbolInfo.value = newSymbol
    lastPrice.value = 0
    candleData.value = []
    const currentTime = Date.now()
    loadData(
      currentTime - intervalMap[getPeriodByInterval(currentInterval.value)],
      currentTime,
      true
    ).then(() => {
      if (disposed || !realtimeActive || !isComponentPageActive()) return
      subScribe(newSymbol)
    })
  }
)

onMounted(() => {
  realtimeActive = true
  nextTick(async () => {
    // 0ms 连续切页时页面可能已不在栈顶，不能再拉取/订阅
    if (disposed || !isComponentPageActive()) return
    const initialSymbol = controlStore.getQuotesData(props.type)?.symbol || symbolInfo.value
    symbolInfo.value = initialSymbol
    const currentTime = Date.now()
    await loadData(
      currentTime - intervalMap[getPeriodByInterval(currentInterval.value)],
      currentTime,
      true
    )
    if (disposed || !realtimeActive || !isComponentPageActive()) return
    if (lastPrice.value === 0) getLastPrice()
    subScribe(initialSymbol)
  })
})


const getLastPrice=async()=>{
	const params ={
		klineType: props.type,
		symbol: symbolInfo.value
	}
	const data = await getTicker(params)
	if (disposed || !isComponentPageActive()) return
	rose.value = Number((data.close-data.open)/data.open*100).toFixed(2)
	HIGH24h.value = data.high
	LOW24h.value = data.low
	VOL24h.value = data.vol
	lastPrice.value = data.close
}


const loadData = async (startTime: number,endTime:number,isFisrtLoad: boolean) => {
  const params = {
    symbol: symbolInfo.value, // 替换为实际的symbol
    period: getPeriodByInterval(currentInterval.value), // 新增映射方法
    startTime: startTime,
    endTime: endTime
  }
  const { hasNext, klineList } = await getKlineHistory(params)
  if (!klineList) {
    return
  }
  hasMore.value = hasNext
  const mapped = klineList
    .slice(-500)
    .map((item: any) => ({
      time: Number(item.startTime) / 1000,
      open: Number(item.open),
      high: Number(item.high),
      low: Number(item.low),
      close: Number(item.close),
      volume: Number(item.vol)
    }))
    .filter((item: any) => Number.isFinite(item.time))
    .sort((a: any, b: any) => a.time - b.time)

  if (isFisrtLoad) {
    candleData.value = mapped.slice(-500)
  } else {
    const merged = new Map<number, any>()
    candleData.value.concat(mapped).forEach((item: any) => merged.set(item.time, item))
    candleData.value = Array.from(merged.values())
      .sort((a: any, b: any) => a.time - b.time)
      .slice(-500)
  }
  hasMore.value = false
  console.log('加载数据 ')
}

const handleLoadMore = async({ start, end }) => {
  const endTime =	start*1000
  const startTime = endTime - intervalMap[getPeriodByInterval(currentInterval.value)]
  loadData(startTime,endTime,false)
}

// 新增时间间隔到API参数的映射方法
const getPeriodByInterval = (interval: number) => {
  const map: { [key: number]: string } = {
    60: 'min_1',
    300: 'min_5',
    900: 'min_15',  // 新增15分钟映射
    1800: 'min_30', // 新增30分钟映射
    3600: 'min_60',
    14400: 'hour_4',
    86400: 'day_1'
  }
  return map[interval] || 'min_5'
}

const checkBit = () => {
  console.log('点击')
  // METALS  SPOT   FUTURE
  floatingPanelPropsRef.value?.showFLoatingPanel({type: props.type})
}

// 切换主题
const toggleTheme = () => {
  theme.value = theme.value === 'light' ? 'dark' : 'light'
}

// 切换周期：取消旧 K 线主题/回调 → 清空数据 → 拉新周期历史 → 订阅新周期
const handleIntervalChange = async (interval: number, socketVal: string) => {
  if (!isComponentPageActive()) return
  const nextSocketVal = socketVal || socketValByInterval[interval] || '5m'
  if (currentInterval.value === interval && defaultSocketVal.value === nextSocketVal) {
    return
  }
  cleanupKline()
  currentInterval.value = interval
  defaultSocketVal.value = nextSocketVal
  candleData.value = []

  const currentTime = Date.now()
  await loadData(
    currentTime - intervalMap[getPeriodByInterval(currentInterval.value)],
    currentTime,
    true
  )
  // 异步返回后页面可能已隐藏/卸载，禁止再订阅旧周期
  if (disposed || !realtimeActive || !isComponentPageActive()) return
  subscribeKline()

  // #ifdef APP-PLUS
  updateTrigger.value = Date.now()
  // #endif
}

// 页面隐藏时由父页面调用，停止本组件的行情订阅；返回页面时先补齐历史再恢复
const suspendRealtime = () => {
  realtimeActive = false
  floatingPanelPropsRef.value?.suspendRealtime?.()
  cleanupSubscription()
}

const resumeRealtime = async () => {
  if (disposed || !isComponentPageActive()) return
  realtimeActive = true
  const storeSymbol = controlStore.getQuotesData(props.type)?.symbol
  if (storeSymbol && storeSymbol !== symbolInfo.value) {
    cleanupSubscription()
    symbolInfo.value = storeSymbol
    candleData.value = []
  }
  if (!symbolInfo.value) return
  const now = Date.now()
  await loadData(
    now - intervalMap[getPeriodByInterval(currentInterval.value)],
    now,
    true
  )
  if (disposed || !realtimeActive || !isComponentPageActive()) return
  subScribe(symbolInfo.value)
}

onUnmounted(() => {
  disposed = true
  pageAlive.dispose()
  realtimeActive = false
  floatingPanelPropsRef.value?.suspendRealtime?.()
  cleanupSubscription()
  // #ifdef H5
  chartRef.value?.removeChart()
  // #endif
})

defineExpose({
  suspendRealtime,
  resumeRealtime
})
</script>

<style lang="scss" scoped>
.trend-temp {
  .trend-temp-header {
    .checkBitBox {
      left: 0;
      right: 0;
      top: 50px;
      z-index: 29;
      .checckBitBtn {
        .checckBitImgBox {
          image {
            width: 14px;
            height: 14px;
          }
        }
      }
      .increaseAndDecreaseBox {
        border-radius: 3px 3px 3px 3px;
      }
    }
  }
}
</style>