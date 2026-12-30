# 复现模块拼接实验

[交互教程](../index.html)可离线打开，无须安装依赖。以下步骤用于重新编译和核对结果。

开篇的菱形图对应 `demo.cjs` 的 `diamond` 和 `cut`。为沿用主例的字母，图中把计数器 D 标成了 C。

## 运行 13 个用例

验证环境为 Node.js 22.22.3。按[构建指引](https://github.com/web-infra-dev/rspack/blob/7617731d98127e715e12e11aeeba6288d761eebb/.agents/DEVELOPMENT.md#build)准备同一版本的 JS 包和原生 binding。在 `lab` 目录执行以下命令。如果环境已能解析相应版本的 `@rspack/core`，可省略第一行。

```sh
export RSPACK_CORE=/path/to/rspack/packages/rspack/dist/index.js
node complex.cjs
node demo.cjs
```

若 binding 另存，设置 `NAPI_RS_NATIVE_LIBRARY_PATH` 指向对应的 `.node` 文件。

两个脚本使用 production，关闭缓存、压缩、source map 和 splitChunks。每例分别开关 `concatenateModules`，验证两次执行输出一致，再对照 JSON 检查开启拼接后的分组和输出。各入口按顺序在同一 VM 中运行。有独立 runtime 文件时先加载它。脚本结束后清理临时目录。

**读结果**　`ACD` 表示 A 是根，C、D 是成员。单个字母表示独立模块。成员按名称排列，执行顺序另由导入关系决定。修改样例时可在实验副本中移走对应的 JSON，保留开关拼接的输出对照。

## 主例和对照组

[complex.cjs](complex.cjs) 包含 11 个模块。依次运行 a、b、t，对照 [complex.json](complex.json)。

| CASE | 输入 | 观察 |
|---|---|---|
| fork | A 通过 require 加载 R | 依次固定 E@a、X@b、Y@b |
| join | 只把 A 对 R 的引用改成 import | b 保留 [E,X,Y,Z]，三个入口输出不变 |
| single | 从 fork 出发，只改为共用 runtime | A 和 B 共用计数器，B 从 3 开始计数 |

[demo.cjs](demo.cjs) 包含 10 个独立用例，结果见 [expected.json](expected.json)。

| 主题 | CASE | 观察 |
|---|---|---|
| 双入口 | mixed、both-import、one-runtime | 只有共用 runtime 时 B 输出 3 |
| 菱形依赖 | diamond、cut | A 对 R 的引用改为 require 后，D 独立，输出仍为 1 2 |
| 公开副本 | public、private | C 在 a 并入 A 后可以带上 E。A 的调用次数也从一次变为两次 |
| 环 | cycle、cycle-joined、cycle-single | 分别测试两个入口、环外同根、仅从 Y 进入。最后一例也调整了调用函数和参数 |

## 核对两张图的变化

运行 `node complex.cjs --graphs`，脚本在 `afterCompile` 读取原例 fork 的两次构建结果，和 [graphs.json](graphs.json) 对比。`before` 关闭拼接，`after` 开启拼接。两者是分别构建的最终状态。用 `moduleGraph.getOutgoingConnections` 记录直接目标，按目标去重。用 `chunkGraph.getChunkModulesIterable` 读取各 chunk 的成员。对所有原模块和新模块取并集，包含已不单独出现在 chunk 里的组内成员。

`outgoing` 中的 `C*` 表示以 C 为根的新模块，和 `groups` 里的 `CD` 对应。字母及星号便于阅读，不代表实际 ID。教程按 7617731d981 的 Rust 实现说明更新顺序，图快照在 099e92f7c36 的构建上采集，两版的 graph_updates.rs 相同。

## 核对示例求解轨迹

已在 [030694d74c3](https://github.com/web-infra-dev/rspack/commit/030694d74c307b42ad60b2eeab2d9e205c384dc6) 和 [7617731d981](https://github.com/web-infra-dev/rspack/commit/7617731d98127e715e12e11aeeba6288d761eebb) 复核 13 个用例。两个版本的分组与执行输出一致。教程引用后者的源码，示例中的引用者表统一命名为 `importers`。原始日志和复现补丁保留当时的命名。

普通构建不打印求解轨迹。每个补丁单独使用。在表中指定提交的干净工作区根目录执行 `git apply /path/to/lab/补丁文件`，重新构建 binding，再运行对应脚本。日志写入标准错误。

| 内容 | 提交 | 补丁 | 脚本 | 日志 |
|---|---|---|---|---|
| 主例求解过程 | 030694d74c3 | [complex.patch](complex.patch) | complex.cjs | [complex-trace.txt](complex-trace.txt) |
| 第一轮的 X、Y、Z | 7617731d981 | [shared-check.patch](shared-check.patch) | complex.cjs | [shared-check.txt](shared-check.txt) |
| 10 个小例子 | 030694d74c3 | [trace.patch](trace.patch) | demo.cjs | [trace.txt](trace.txt) |

按 CASE 名查日志。编号、入边顺序和并行输出顺序可能变化，优先比较模块关系、最终分组和执行输出。

| 标记 | 含义 |
|---|---|
| ID、PART | 候选编号与资格、分区候选列表 |
| LOCAL、SHARED | 第一轮的 `importers`（局部编号）、换回候选号后的成员与根 |
| CHECK、STOP | CHECK 额外查询每个 runtime 的激活状态和 chunk 匹配结果。STOP 才表示实际命中的 partial 或 placement 分支 |
| LOCAL_OWNERS | 第一轮的归属，顺序为 C、D、E、X、Y、Z。single 跳过此轮 |
| SCOPE、ROWS | 候选号到顶点和 runtime 的映射、第二轮的 `importers`（顶点编号） |
| INIT、VISIT | 初始化和每次扫描后的 owner 数组。4294967295 表示尚未确定 |
| DFS、CLOSE、DONE | 当前顶点、下一个下标、active、low、owners，以及分量闭合前后的状态 |
| DOM | 原顶点号、支配图编号、父节点、半支配点、直接支配点、owner |
| SPLIT、CLEAR | 重算前的 owner 与新边界、被清空的成员。小例子另用 BEFORE 和 BOUNDARY 记录边界 |
| FINAL、OWNERS | 最终归属。第一轮已确定的成员保留原编号，跳过独立求解，生成分组时再展开 |
| REPLACE | 末尾为部分替换的 chunk 数量，None 表示全部替换 |
