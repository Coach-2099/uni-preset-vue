import { resolve } from 'node:path';
import { existsSync, rmSync } from 'node:fs';
import process from 'node:process';
import { ConfigEnv, defineConfig, loadEnv, type Plugin } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'
// import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import tailwindcss from '@tailwindcss/postcss' // 修改导入来源


/**
 * 构建后清理：uni-app 会把 src/static/** 原样复制到 dist/build/<platform>/static/**，
 * 其中 static/fonts（7 个未被 @font-face 引用的 OTF + Binance-PLEX.ttf）与
 * static/hybrid（APP 图表测试页）均不是浏览器运行所需的文件。
 *
 * 唯一被浏览器请求的字体是 Vite 从 src/styles/common.css 的 @font-face 提取、
 * 带 hash 并写入 dist/assets/ 的 SourceHanSansSC-Normal-*.otf，因此这里
 * 在打包结束后删除上述两个目录，保留 assets 下的字体，避免每次标准构建
 * 都带回 115MB 未引用字体和测试页（可复现的交付清理）。
 */
function postBuildCleanup(): Plugin {
  let outDir: string | undefined
  return {
    name: 'post-build-cleanup',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      if (!outDir) return
      // 仅清理 H5 静态站点产物：APP-PLUS 等原生端通过 static/ 目录原样打包字体/资源，
      // 清理只针对浏览器交付目录 dist/build/h5。
      const normalized = outDir.replace(/\\/g, '/')
      if (!/dist\/build\/h5$/.test(normalized)) return
      for (const rel of ['static/fonts', 'static/hybrid']) {
        const target = resolve(outDir, rel)
        if (existsSync(target)) {
          rmSync(target, { recursive: true, force: true })
          console.log(`[post-build-cleanup] removed ${rel}`)
        }
      }
    }
  }
}


const postcssPlugin = [
  autoprefixer(),
  // @ts-ignore 忽略类型检查，因为当前类型定义可能不支持 config 属性
  tailwindcss({ config: './tailwind.config.js' }) // 添加配置文件路径
]

const viteConfig = defineConfig(({ mode }: ConfigEnv) => {
    const env = loadEnv(mode, process.cwd()); // 修改这里，直接使用 mode
    console.log('当前代理配置:', {
        运行模式: mode,
        目标地址: env.VITE_APP_BASE_URL,
        代理规则: {
            '/api': `-> ${env.VITE_APP_BASE_URL}`
        }
    });

    return {
        // 静态站点预览使用相对资源根，保证 dist/index.html 可在任意子路径直接打开
        base: './',
        plugins: [uni(), postBuildCleanup()],
        resolve: {
            alias: [
                /**
                 * @dcloudio/vite-plugin-uni 的 resolveId 固定解析 `pinia/dist/pinia.mjs`，
                 * 而 pinia@3 的 exports 不再暴露该子路径，构建会报
                 * "Package subpath './dist/pinia.mjs' is not defined by exports"。
                 * 在 alias（enforce: pre）阶段直接把 pinia 指到真实产物文件，绕开 uni 插件的裸模块解析，
                 * 从而保留 pinia 3.x，无需降级。
                 */
                {
                    find: /^pinia$/,
                    replacement: resolve(process.cwd(), 'node_modules/pinia/dist/pinia.mjs')
                }
            ]
        },
        css: {
            postcss: {
                plugins: postcssPlugin.filter(plugin => plugin) as any[] // 过滤掉可能的 void 值
            }
        },
        server: {
            port: 8088,
            // hmr: true, // 启用热更新
            hmr: { overlay: false }, // 启用热更新
            proxy: {
                '/api': {
                    target: env.VITE_APP_BASE_URL, // 目标服务器地址
                    changeOrigin: true, // 是否修改请求头中的 Origin 字段
                    rewrite: (path) => path.replace(/^\/api/, ''),
                },
            }
        },
        devSever: {
            hmr: {
                overlay: false
            },
        },
		esbuild: {
			drop: ["console","debugger"]
		}
    };
});


export default viteConfig
