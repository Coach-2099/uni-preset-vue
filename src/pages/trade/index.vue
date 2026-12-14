<template>
  <div class="trade-index">
    <van-config-provider :theme="themeVal">
      <div class="top bg-white pos-relative">
        <div class="switch-container-box bg-white pos-fixed w-100 flex justify-between">
          <div class="w-100 pos-relative switch-container flex justify-between">
            <div 
              class="switch-item fs-14" 
              :class="{ active: activeTab === 'left' }"
              @click="switchTab('left')"
            >{{ $t('noun.trendChart') }}</div>
            <div 
              class="switch-item fs-14" 
              :class="{ active: activeTab === 'right' }"
              @click="switchTab('right')"
            >{{ $t('noun.trade') }}</div>
            <div 
              class="slider"
              :style="sliderStyle"
            ></div>
          </div>
        </div>
        <div class="tabBox">
          <div v-if="activeTab === 'left'">
            <trendChart ref="trendChartRef" type="SPOT" :page-route="PAGE_ROUTE"></trendChart>
          </div>
          <div v-if="activeTab === 'right'">
            <tradingFunArea ref="tradingFunAreaRef" type="SPOT" :symbol="symbol" :page-route="PAGE_ROUTE"></tradingFunArea>
          </div>
        </div>
      </div>
      <div class="bottom pos-relative bg-white mt-5 px-10">
        <van-tabs
          v-model:active="active"
          offset-top="74"
          background="var(--color-background-1)"
          title-active-color="var(--color-tab-text)"
          title-inactive-color="#B0B0B0"
          shrink
          sticky
        >
          <van-tab v-if="activeTab === 'left'" :title="$t('contract.orderBook')">
            <realTimeTransactions ref="realTimeTransactionsRef" type="SPOT" :active="active === 0" :page-route="PAGE_ROUTE"></realTimeTransactions>
          </van-tab>
          <van-tab v-if="activeTab === 'left'" :title="$t('contract.transactions')">
            <transactionOrder ref="transactionOrderRef" type="SPOT" :active="active === 1" :page-route="PAGE_ROUTE"></transactionOrder>
          </van-tab>
          <van-tab v-if="activeTab === 'right'" :title="$t('contract.order')">
            <tradeOrder ref="tradeOrderRef" :page-route="PAGE_ROUTE"></tradeOrder>
          </van-tab>
        </van-tabs>
        <div v-if="activeTab === 'right'" class="orderIconBox pos-absolute" @click="goOrder">
          <image
            src="/static/images/checkBit.png"
            mode="scaleToFill"
          />
        </div>
      </div>
      <div v-if="activeTab === 'left'" class="btnBox pos-fixed w-100 flex">
        <van-button class="buyBtn flex-1" type="success" @click="switchTab('right')">{{ $t('operation.buy') }}</van-button>
        <van-button class="sellBtn flex-1" type="danger" @click="switchTab('right')">{{ $t('operation.sell') }}</van-button>
      </div>
    </van-config-provider>
    <CustomNavBar></CustomNavBar>
  </div>
</template>

<script lang="ts" setup>
import { onMounted, ref, computed, nextTick, watch, onUnmounted } from 'vue'
import { onHide, onLaunch, onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import CustomNavBar from '@/components/customNavBar/index.vue';
import trendChart from '@/components/trendChart/index.vue';
import realTimeTransactions from '@/components/business/realTimeTransactions/index.vue'
import transactionOrder from '@/components/business/transactionOrder/index.vue'
import tradeOrder from '@/components/business/tradeOrder/index.vue'
import tradingFunArea from '@/components/business/tradingFunArea/index.vue'
import { useControlStore } from '@/stores/control';
import { usePageAlive } from '@/composables/usePageAlive';
import { isTopPageRoute } from '@/utils/pageVisibility';

// stores
const controlStore = useControlStore();

const active = ref(0)

const activeTab = ref<'left' | 'right'>('left')
const themeVal = uni.getStorageSync('APP_THEME') || 'light'

const trendChartRef: any = ref(null)
const tradingFunAreaRef: any = ref(null)
const realTimeTransactionsRef: any = ref(null)
const transactionOrderRef: any = ref(null)
const tradeOrderRef: any = ref(null)

const PAGE_ROUTE = 'pages/trade/index'
const symbol = ref('BTC/USDT')

// 添加状态栏高度变量
const statusBarHeight = ref('0px')

// 组件初始化状态
const initComponents = ref({
  left: true,
  right: false
})

watch(
  () => controlStore.getQuotesData('SPOT')?.symbol,
  (newVal, oldVal) => {
	if(newVal){
		symbol.value = newVal
	}
  }
)

const suspendChildren = () => {
  trendChartRef.value?.suspendRealtime?.()
  tradingFunAreaRef.value?.suspendRealtime?.()
  realTimeTransactionsRef.value?.suspendRealtime?.()
  transactionOrderRef.value?.suspendRealtime?.()
  tradeOrderRef.value?.suspendRealtime?.()
}

const resumeChildren = () => {
  trendChartRef.value?.resumeRealtime?.()
  tradingFunAreaRef.value?.resumeRealtime?.()
  realTimeTransactionsRef.value?.resumeRealtime?.()
  transactionOrderRef.value?.resumeRealtime?.()
  tradeOrderRef.value?.resumeRealtime?.()
}

/**
 * 页面存活守卫（统一封装）：H5 路由事件兜底 + onHide/onUnmounted 取消待执行回调。
 * 0~1ms 连续切页时 onHide 可能不触发，一旦离开栈顶立即暂停订阅；重新成为栈顶时恢复。
 */
const pageAlive = usePageAlive(PAGE_ROUTE, {
  onLeave: () => suspendChildren(),
  onEnter: () => {
    nextTick(() => {
      if (pageAlive.isAlive()) resumeChildren()
    })
  }
})


onHide(() => {
  pageAlive.setVisible(false)
})

onShow(() => {
  // onShow 也可能在极快跳转中晚于路由切换执行，先校验栈顶路由
  if (!isTopPageRoute(PAGE_ROUTE)) {
    pageAlive.setVisible(false)
    return
  }
  pageAlive.setVisible(true)
})

onUnload(() => {
  pageAlive.dispose()
})

onUnmounted(() => {
  pageAlive.dispose()
})

// 在组件首次挂载时，确保预先初始化当前激活的组件
onMounted(() => {
  // #ifdef APP-PLUS
  initComponents.value = {
    left: activeTab.value === 'left',
    right: activeTab.value === 'right'
  }

  // 获取系统信息
  uni.getSystemInfo({
    success: (res) => {
      // 设置状态栏高度
      statusBarHeight.value = res.statusBarHeight + 'px'
    }
  })
  // #endif
})

onLoad(() => {
  pageAlive.setVisible(isTopPageRoute(PAGE_ROUTE))
  uni.hideTabBar()
  if(controlStore.getQuotesData('SPOT')?.symbol){
    symbol.value= controlStore.getQuotesData('SPOT')?.symbol
  }else{
    controlStore.setQuotesData('SPOT',{
      symbol:symbol.value,
      activeType:'right'
    })
  }
  // 深度/K 线由子组件的 onMounted 与 resumeRealtime 驱动，不再使用延迟 timer
  // 修正类型错误，确保赋值为 'left' 或 'right'
  activeTab.value = controlStore.getQuotesData('SPOT')?.activeType || 'left';
})


onLaunch(() => {
  uni.hideTabBar()
})

const switchTab = (tab: 'left' | 'right') => {
  if (tab === activeTab.value) return
  // 切换面板前先暂停旧面板，避免卸载前的重复订阅/定时器残留
  suspendChildren()
  activeTab.value = tab

  // #ifdef APP-PLUS
  // 确保组件已初始化
  initComponents.value[tab] = true
  // #endif

}

const sliderStyle = computed(() => ({
  transform: `translateX(${activeTab.value === 'left' ? '0' : '100%'})`,
  // width: '50%' // 与switch-item宽度匹配
}))

const goOrder = () => {
  uni.navigateTo({
    url: '/pages/transactionOrder/index?type=SPOT'
  })
}

</script>

<style lang="scss" scoped>
/* App 端特定样式 */
// #ifdef APP-PLUS
:deep(.van-tabs) {
  /* 修复底部指示器样式 */
  .van-tabs__line {
    display: none!important;
  }
  /* 确保激活状态的标签颜色正确 */
  .van-tab--active {
    font-weight: bold;
    color: #333333 !important;
  }
}
// #endif
.trade-index {
  background: var(--color-background-2);
  height: 100vh;
  .top {
    padding: 20rpx;
    .switch-container-box {
      left: 0;
      // #ifdef H5
      top: 0;
      // #endif
      padding: 20rpx;
      z-index: 29;
      height: 50px;
      .switch-container {
        height: 28px;
        border-radius: 6px;
        overflow: hidden;
        gap: 10px;
        .switch-item {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: color 0.2s ease;
          position: relative;
          z-index: 1;
          border-radius: 6px  6px  6px  6px;
          background: var(--color-background-box);
          color: #B0B0B0;
          &.active {
            color: #FFFFFF;
            background-color: var(--color-light-primary);
          }
        }
  
        .slider {
          position: absolute;
          left: 0;
          top: 0;
          height: 100%;
          background: var(--color-background-box);
          // box-shadow: 0 2px 4px rgba(0,0,0,0.1);
          transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
          border-radius: 6px;
        }
      }
    }
    .tabBox {
      margin-top: 50px;
    }
  }
  .bottom {
    .orderIconBox {
      top: 20rpx;
      right: 20px;
      image {
        width: 10px;
        height: 10px;
      }
    }
  }
  .btnBox {
    padding: 8px;
    bottom: 80px;
    left: 0px;
    right:0px;
    gap: 7px;
    height: 50px;
    background: var(--color-background);
    z-index: 99;
    .van-button {
      border-radius: 6px;
      height: 40px;
    }
    .buyBtn {
      background: #18B86D;
    }
    .sellBtn {
      background: #FF454E;
    }
  }
}
:deep(.van-tabs) {
  .van-sticky {
    .van-tabs__wrap {
      border-bottom: 2px solid var(--color-background-box) !important;
    }
  }
}
</style>