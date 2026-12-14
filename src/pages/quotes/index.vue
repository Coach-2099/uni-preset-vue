<template>
  <div class="quotes-index">
    <div class="mt-15">
      <van-search
        v-model="searchValue"
        placeholder="BTC/USDT"
        shape="round"
        show-action
        @search="onClickButton"
      >
        <template #action>
          <div @click="onClickButton">搜索</div>
        </template>
      </van-search>
      <!-- @click="goSearchMore" -->
    </div>
    <div class="quotesList">
      <van-tabs
        v-model:active="active"
        @click-tab="onClickTab"
        background="var(--color-background-1)"
        title-active-color="var(--color-tab-text)"
        title-inactive-color="#B0B0B0"
        sticky
        shrink
      >
        <van-tab :title="$t('noun.spotGoods')">
          <quoteList
            ref="spotQuoteListRefs"
            type="SPOT"
          ></quoteList>
        </van-tab>
        <van-tab :title="$t('noun.futureGoods')">
          <quoteList
            ref="futuresQuoteListRefs"
            type="FUTURES"
          ></quoteList>
        </van-tab>
        <van-tab :title="$t('noun.metalsGoods')">
          <quoteList
            ref="metalsQuoteListRefs"
            type="METALS"
          ></quoteList>
        </van-tab>
      </van-tabs>
    </div>
    <CustomNavBar></CustomNavBar>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, nextTick, computed, onUnmounted } from 'vue'
import CustomNavBar from '@/components/customNavBar/index.vue'; // 使用大驼峰命名
import quoteList from '@/components/business/quoteList/index.vue'; // 使用大驼峰命名
import { useUserStore } from '@/stores/user';
import { onShow, onHide } from '@dcloudio/uni-app';
import { usePageAlive } from '@/composables/usePageAlive';

const spotQuoteListRefs = ref<InstanceType<typeof quoteList> | null>(null);
const futuresQuoteListRefs = ref<InstanceType<typeof quoteList> | null>(null);
const metalsQuoteListRefs = ref<InstanceType<typeof quoteList> | null>(null);

const userStore = useUserStore();

const socketService = computed(() => userStore.socketService);


const searchValue = ref('')
const active = ref(0)
const loading = ref(false)

const listData = ref([]); // 从API获取的真实数据
const sortField = ref('symbol');
const sortDirection = ref('asc');
const PAGE_ROUTE = 'pages/quotes/index'
/** 页面存活守卫：异步回调执行前必须仍在栈顶，onHide/onUnmounted 会取消待执行回调 */
const pageAlive = usePageAlive(PAGE_ROUTE, {
  onLeave: () => cleanupTicker()
})

let tickerHandler: any = null
let tickerSubscribed = false

const cleanupTicker = () => {
  if (!tickerSubscribed) return
  socketService.value?.unsubscribe('ticker');
  if (tickerHandler) socketService.value?.off('ticker', tickerHandler)
  tickerHandler = null
  tickerSubscribed = false
}

/**
 * 同步建立 ticker 订阅：订阅本身不依赖 DOM，无需 nextTick。
 * 旧实现把订阅放进 nextTick，0ms 快速切页时组件已销毁、onHide 已执行，
 * 订阅仍会在资产页建立且无人清理（B5）。这里改为“先校验页面存活/栈顶，再同步订阅”。
 */
const subTicker = () => {
  if (!pageAlive.isAlive() || tickerSubscribed || !socketService.value) return
  tickerSubscribed = true
  socketService.value.subscribe('ticker');
  tickerHandler = (data: any) => {
    let currentRef : any
    switch(active.value){
      case 0:
        currentRef = spotQuoteListRefs
        break
      case 1:
        currentRef = futuresQuoteListRefs
        break
      case 2:
        currentRef = metalsQuoteListRefs
        break
      default:
    }
    currentRef?.value?.refreshData(data);
  }
  socketService.value.on('ticker', tickerHandler);
}

onMounted(() => {
  // 数据加载依赖子组件 ref，放到宏任务里等 DOM 就绪；guard 保证切页后不再执行
  pageAlive.run(() => {
    onClickTab({ name: 0 })
    subTicker()
  })
})

onShow(() => {
  pageAlive.setVisible(true)
  subTicker()
})

onHide(() => {
  pageAlive.setVisible(false)
  cleanupTicker()
})

onUnmounted(() => {
  pageAlive.dispose()
  cleanupTicker()
});

const onClickTab = (name: any) => {
  nextTick(() => {
    if (!pageAlive.isAlive()) return
    const currentRef = active.value === 0 ? spotQuoteListRefs : active.value === 1 ? futuresQuoteListRefs : metalsQuoteListRefs;
    currentRef.value?.clearData();
    currentRef.value?.loadData();
  })
 };

const onClickButton = () => {
  if (active.value == 0) {
    spotQuoteListRefs.value?.searchFun(searchValue.value)
  } else if (active.value == 1) {
    futuresQuoteListRefs.value?.searchFun(searchValue.value)
  } else if (active.value == 2) {
    metalsQuoteListRefs.value?.searchFun(searchValue.value)
  }
}

const goSearchMore = () => {
  // let isType = 'SPOT'
  // if (active.value == 0) isType == 'SPOT'
  // if (active.value == 1) isType == 'FUTURES'
  // if (active.value == 2) isType == 'METALS'
  // uni.navigateTo({
  //   url: '/pages/searchMore/index?type=' + isType
  // })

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
.quotes-index {
  height: 100%;
  .quotesList {
    padding-bottom: 90px;
    .sortImg {
      width: 7px;
      height: 7px;
      margin-left: 3px;
    }
    .divLine {
      margin-left: 3px;
      margin-right: 3px ;
    }
  }
}
</style>