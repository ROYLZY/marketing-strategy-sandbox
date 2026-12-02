# 全域策略营销沙盘 / Marketing Strategy Sandbox

AI Business Intelligence Lab

使用合成案例比较三种获客打法，追溯转化和容量限制，记录可复核的决策。  
Compare three acquisition strategies, stress-test their assumptions, and export a reproducible decision.

## 五分钟体验

1. 打开策略工作台，拖动预算滑块或在 75%、100%、125% 预设之间切换。读两条预算响应曲线，查看当前预算的基准与压力结果。
2. 进入「流量池与压力」，在同一组合中配置各品线的预算份额、容量份额以及 CPC、CVR、客单价系数。回到首页比较品线贡献。
3. 进入「决策与方法」，记录理由、验证指标及复核条件，下载 JSON 快照或 CSV。JSON 可导入复算。

默认组合以成熟、增长和培育三条虚构品线示范，支持配置 1–8 条品线。所有计算与导入在浏览器中运行。

## 本地运行

需要 Node ≥22.18 和 npm。

```sh
npm ci
npm run dev
npm test
npm run build
npm run verify:release
npm run preview
```

静态产物在 `dist/`。可以从相对路径托管，并使用 `#workbench`、`#compare`、`#drivers`、`#decision` 打开页面。在 GitHub 项目仓库将 Pages 来源设为 GitHub Actions，完成项目资料审核后从 `main` 手动运行发布工作流。 [GitHub Pages 工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## 方法与许可

- [方法论与复算](docs/methodology.md)
- [数据字典与交接契约](docs/data-dictionary.md)
- [变更说明](CHANGELOG.md)

代码使用 [Apache-2.0](LICENSE)。原创 `docs/` 文档使用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)；演示数据值使用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。
