<template>
  <van-popup
    v-model:show="showBottom"
    position="bottom"
    round
    lock-scroll
    lazy-render
    :before-close="beforeClose"
    :style="{ height: '90%', display: 'flex', flexDirection: 'column'}"
  >
    <div class="searchModule bg-white pt-15 pos-fixed w-100 pr-5">
      <van-search
        show-action
        v-model="searchValue"
        placeholder="BTC/USDT"
        @search="onClickButton"
      >
        <template #action>
          <div class="text-black fs-14" @click="onClickButton">{{$t('common.search')}}</div>
        </template>
      </van-search>
    </div>
    <div class="quotesList" style="flex: 1; overflow-y: auto;">
      <van-tabs
        v-model:active="active"
        shrink
        ref="tabsRefs"
        background="var(--color-background-1)"
        title-active-color="var(--color-tab-text)"
        title-inactive-color="#B0B0B0"
        @click-tab="onClickTab"
      >
        <van-tab :title="$t('noun.spotGoods')">
          <selectSpot
            ref="SelectSpotRef"
            type="SPOT"
            :page-route="pageRoute"
            v-model:searchVal="searchValue"
            @closeModel="showFLoatingPanel"
          ></selectSpot>
        </van-tab>
        <van-tab :title="$t('noun.futureGoods')">
          <selectSpot
            ref="SelectFutureGoodsRef"
            type="FUTURES"
            :page-route="pageRoute"
            v-model:searchVal="searchValue"
            @closeModel="showFLoatingPanel"
          ></selectSpot>
        </van-tab>
        <van-tab :title="$t('noun.metalsGoods')">
          <selectSpot
            ref="SelectMetalsGoodsRef"
            type="METALS"
            :page-route="pageRoute"
            v-model:searchVal="searchValue"
            @closeModel="showFLoatingPanel"
          ></selectSpot>
        </van-tab>
      </van-tabs>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { nextTick, ref, computed, onDeactivated, onUnmounted } from 'vue';
import type { Component } from 'vue';
import selectSpot from '@/components/business/selectSpot/index.vue';
import { onHide } from '@dcloudio/uni-app';
import { usePageAlive } from '@/composables/usePageAlive';

import { useUserStore } from '@/stores/user';
const userStore = useUserStore();
const props = defineProps({
  /** 宿主页面路由；父组件未传时在创建时取当前栈顶路由 */
  pageRoute: {
    type: String,
    default: ''
  }
});
const pageAlive = usePageAlive(props.pageRoute)
const SelectSpotRef: any = ref(null)
const SelectFutureGoodsRef: any = ref(null)
const SelectMetalsGoodsRef: any = ref(null)
const searchValue = ref('')
const active = ref(0)
const showBottom = ref(false)
const jumpKlineType = ref('') // 跳转的类型，SPOT  FUTURE  METALS
const socketService = computed(() => userStore.socketService);

const tabsRefs:any = ref(null)

const currentRoute = () => {
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
  const page = pages[pages.length - 1]
  return page?.route ? `/${page.route}` : ''
}

/** 同页选择品种时不要再次 switchTab，否则会触发当前页 onHide 导致图表停订阅 */
const switchToMarketPage = (url: string) => {
  if (currentRoute() === url) return
  uni.switchTab({ url })
}

const stopAllTickers = () => {
  SelectSpotRef.value?.stopTicker?.()
  SelectFutureGoodsRef.value?.stopTicker?.()
  SelectMetalsGoodsRef.value?.stopTicker?.()
}

/**
 * 页面隐藏/卸载时暂停：关闭弹层并取消三个市场列表的 ticker 订阅。
 * 只依赖父页面级 suspendChildren 级联调用，避免隐藏页残留全局 ticker 定时器。
 */
const suspendRealtime = () => {
  if (showBottom.value) showBottom.value = false
  stopAllTickers()
}

/**
 * 显示浮窗
 * @param data 传递过来的类型，决定查询那种数据
 */
const showFLoatingPanel = (data: any) => {
  showBottom.value = !showBottom.value;
  if (!showBottom.value) stopAllTickers()
  jumpKlineType.value = data.type;
  nextTick(() => {
    // 极快切页后不再加载内部列表；仅数据加载要求弹层仍打开，跳转逻辑保持
    if (!pageAlive.isAlive()) return
    if (data.type) {
      // 此处是加载数据
      if(showBottom.value) {
        if (data.type === 'SPOT') {
          active.value = 0
          nextTick(() => {
            SelectSpotRef.value?.loadData(data.type)
          })
        } else if (data.type === 'FUTURES') {
          active.value = 1
          nextTick(() => {
            SelectFutureGoodsRef.value?.loadData(data.type) 
          })
        } else if (data.type === 'METALS') {
          active.value = 2
          nextTick(() => {
            SelectMetalsGoodsRef.value?.loadData(data.type) 
          })
        }
      }
    }
    console.log('跳转', data)
    // 此处是选中货币后 则跳转到相关页面
    if (data.jumpType) {
      stopAllTickers()
      if (jumpKlineType.value == data.jumpType) {
        showBottom.value =!showBottom.value;
        return
      }
      if (data.jumpType === 'SPOT') {
        switchToMarketPage('/pages/trade/index')
      } else if (data.jumpType === 'FUTURES') {
        switchToMarketPage('/pages/contract/index')
      } else if (data.jumpType === 'METALS') {
		   switchToMarketPage('/pages/metals/index')
      }
    }
  })
}

const onClickButton = () => {
  if (jumpKlineType.value == 'SPOT') {
    SelectSpotRef.value?.searchFun()
  } else if (jumpKlineType.value == 'FUTURES') {
    SelectFutureGoodsRef.value?.searchFun()
  } else if (jumpKlineType.value == 'METALS') {
    SelectMetalsGoodsRef.value?.searchFun()
  }
}

const onClickTab = (e: any) => {
  nextTick(() => {
    let currentRef : any
    let kType = 'SPOT'
	  switch(active.value){
        case 0:
      currentRef = SelectSpotRef
      kType = 'SPOT'
        break
        case 1:
      currentRef = SelectFutureGoodsRef
      kType = 'FUTURES'
        break
      case 2:
        currentRef =SelectMetalsGoodsRef
        kType = 'METALS'
        default:
	  }
    tabsRefs.value.resize();
    currentRef.value?.loadData(kType);
  })
}

// 关闭页面 停止ws
const beforeClose = () => {
  showBottom.value =!showBottom.value;
  stopAllTickers()
}

// 页面隐藏 / 组件失活 / 卸载：关闭弹层并停止内部 ticker
onHide(() => {
  suspendRealtime()
})
onDeactivated(() => {
  suspendRealtime()
})
onUnmounted(() => {
  pageAlive.dispose()
  suspendRealtime()
})

// 将方法暴露给父组件
defineExpose({
  showFLoatingPanel,
  suspendRealtime
})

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
.searchModule {
  width: 100%;
  border-top-left-radius: 15px;
  border-top-right-radius: 15px;
  z-index: 99;
}
.quotesList {
  margin-top: 70px;
  height: calc(100% - 70px);
  overflow-y: auto;
  position: relative;
}
</style>