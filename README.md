# Rspack 怎样决定哪些模块能拼在一起？

一份中文交互教程，跟着 [Rspack PR #17956](https://github.com/web-infra-dev/rspack/pull/17956) 手算模块拼接。

```text
       A
      ↙ ↘
     L   R
      ↘ ↙
       C
```

L 和 R 共用 C 里的计数器。只把 A 对 R 的引用从 `import` 改成 `require`，为什么 C 就得单独保留？

## 打开教程

**[在线阅读交互教程](https://symind.github.io/rspack-concat-workshop/)**

[下载 ZIP](https://github.com/SyMind/rspack-concat-workshop/archive/refs/heads/main.zip)，解压后用浏览器打开 `index.html`。网页可以离线使用，无需安装依赖。

1. 在菱形图中逐步计算 `owner`，切换导入方式，观察 C 的归属。
2. 用同一张图对比旧版逐根尝试和新版按引用者求解，看看哪些检查可以省掉。
3. 在 11 个模块的例子里，跟踪多 runtime、环与分组重算，查看 ModuleGraph 和 ChunkGraph 的变化。

[讲者手册](讲者手册.md) 提供 25 分钟的演示路线。[实验说明](lab/README.md) 包含 13 个教学用例的复现步骤。

## 源码与版本

教程以 [Rspack 7617731d981](https://github.com/web-infra-dev/rspack/commit/7617731d98127e715e12e11aeeba6288d761eebb) 为主。性能图使用早期版本的合成基准，计时范围为模块拼接阶段。

引用及改写的 Rspack 源码片段和补丁中的上游代码遵循 [Rspack 的 MIT 许可](RSPACK-LICENSE.txt)。
