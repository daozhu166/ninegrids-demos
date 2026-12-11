# NineGrids V1.6 AI 运营协同

[打开 GitHub Pages 试用](https://daozhu166.github.io/ninegrids-demos/pilot/)

## 试用流程

1. 总部使用一次性开通码注册，可同时创建两区三店的样例组织。
2. 在「组织与账号」中选择区域或门店，生成邀请链接，分别交给督导和店长。每个链接有效期为三天，限指定邮箱使用一次。
3. 总部在「数据接入」为门店建立 POS 日报或巡检数据源。可导入真实 CSV，或创建「演练」来源再填入七天样例。分别接收数据后，可选择同店、同类型来源生成体检。
4. 在「AI 问题与草稿」核对触发依据、维度、模型和打法，或点击「用大模型解释与拟稿」。总部能编辑正文和截止日期后确认下发。
5. 店长提交整改说明与照片。督导可通过或退回，退回后门店可以补传。
6. 通过后，店长从原任务点击「录入整改后复测」。体检和任务详情会显示前后数值、评分及变化。工作台在前台每六秒请求最新状态，也可以手动刷新。

| 角色 | 可见范围 | 操作 |
| --- | --- | --- |
| 品牌总部 | 本品牌全部区域、门店、体检和任务 | 管理账号，审核草稿并下发 |
| 区域督导 | 被指派区域的门店、体检和任务 | 录入巡检，复核、退回或结案 |
| 门店店长 | 被指派的单家门店和相关体检、任务 | 录入数据，提交整改材料，录入同口径复测 |

每次提交存一张 JPG、PNG 或 WebP，服务端上限为 750 KiB。邀请链接由总部自行转交，试用应用未启用邮件发送、邮箱所有权验证或密码找回。

## 数据与代码

- GitHub Pages 提供前端，持久数据和照片保存在托管 Worker 的 D1 中。每次读取和写入都由服务端校验登录与范围，照片使用需登录的授权接口。
- 按服务端任务版本写入，提交与新增记录在同一数据库事务内执行。版本失配时返回 409，工作台刷新当前状态。
- 密码存为带盐 PBKDF2 衍生值，浏览器保存独立会话，服务端保存会话令牌哈希。会话有效期为 12 小时，停用账号同时撤销该账号的会话。
- `worker.mjs` 为 Worker 入口，`drizzle/` 为 D1 迁移。托管环境配置 `DB` 持久绑定和 `WORKSPACE_CODES` 开通码密钥，开通码使用后不能重放。
- 评分沿用 V1.3 的 29 项经营定义。历史异常使用同店、同来源、等长且不重叠的最近 4–6 期计算中位数和稳健偏差。巡检从结果、关键标记、编号缺失和重复模式检测问题。预警保留规则草稿，模型补充带证据的解释与可编辑整改正文。
- 基线与复测必须使用同店、同来源、同数据类型、等长且不重叠的周期。综合分变化按共同有分数的指标计算，检查项复测显示合格数和关键项变化。
- 在 Node.js 24 运行 `node pilot-server/smoke.mjs`，可通过内存 SQLite 检查数据源权限、回执幂等、凭据撤销、证据引用校验、草稿审批和同源复测。可用 `node pilot-server/build-hosting.mjs <Worker 入口路径>` 生成部署入口。

## 正式数据与自动同步

POS 数据源按门店营业日和币种接收聚合日报。净销售按品牌已定义的订单结算口径填写，完成订单数应剔除未成交和取消单；整个周期使用一致的本地营业日边界。缺当天文件时生成体检会提示补齐，休业日可提交零销售和零订单。可选指标只有周期内原始字段齐全时才参与计算，缺值不填零。

| 数据源 | CSV 必填列 | 可选列 |
| --- | --- | --- |
| POS 日报 | `date,currency,net_sales,orders` | `error_orders,food_cost,labor_cost,operating_cost,prior_year_sales,actual_hours,shifts,ready_on_time,updated_at`，以及 V1.3 出餐分段列 |
| 巡检 | `id,date,metric,name,result` | `critical,evidence,updated_at` |

- 日期为 `YYYY-MM-DD`，币种为三字母代码，金额以门店币种主单位填写。巡检结果填 `pass` 或 `fail`，关键未闭环填 `critical=1`。证据使用巡检台账或照片编号。
- V1.3 出餐分段列为 `minutes0to4,minutes4to6,minutes6to8,minutes8to10,minutes10to12,minutes12to14,minutes14to20,minutes20to30,minutes30Plus`，每列填写对应区间的实际订单数。
- POS 使用营业日、巡检使用记录 ID 去重。更正历史数据需要更晚的源系统 `updated_at`（ISO 时间含时区），早到的旧版本保留为回执且不会覆盖现行记录。数据源可以撤销推送凭据或换发。
- 外部程序可向网页显示的 HTTPS 地址发送 `POST`，使用 `Authorization: Bearer <数据源凭据>` 与 `Content-Type: application/json`。JSON 为 `{"batch":"稳定的批次编号","rows":[...]}`，每批 1–100 条。相同批次重试会返回原回执，批次内容变更需使用新编号。
- 带自定义格式的收银或巡检系统需先映射到上述列。若系统定时导出 CSV，将输出目录交给 `node pilot-server/sync-csv.mjs pos|inspection <目录> --watch`。由品牌在运行环境注入 `NINEGRIDS_FEED_TOKEN`。同步器每分钟检查目录、失败重试，重启后依靠服务端去重。每类来源单独运行，也可由计划任务调用单次模式。

## 大模型配置

本机推理使用 Qwen2.5 0.5B 指令模型。第一次需从公开站点下载约 512 MB 权重，推理在浏览器内运行，正式数据无需发给模型下载站点。服务器保存生成的解释、原始证据编号及可匹配的九宫格打法；总部审批时可改正文。 [ONNX 模型文件](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct/tree/main/onnx) · [Transformers.js](https://huggingface.co/docs/transformers.js/en/index)

本机权重分段保存在浏览器缓存中，下次运行可复用已完成的分段。有已授权的外部模型时，也可从诊断框复制当前问题的提示词、导入模型返回的 JSON，应用会校验引用和打法并标出来源。

部署环境可另行设置 `NINEGRIDS_GEMINI_KEY` 来开启可选云端模型，`NINEGRIDS_GEMINI_MODEL` 默认 `gemini-3.5-flash-lite`。选择云端模式时发送整理后的指标、历史事实和候选打法。 [Gemini 结构化输出](https://ai.google.dev/gemini-api/docs/structured-output)
