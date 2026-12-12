# case-pq-20261211-003-001 · 石桥—磨坊修桥事件处置包

用 `/workspace` 的「乡村导览折页审校台」CLI 完整处置用户工单所述事件：
修桥告示分块送达（第一块只有同一个桥牌名）、旧折页已发两个领件柜（时段与往返方向不同），
要求在收到完整告示后核定**真正受影响的步行方向与停用范围**、其它路线继续发放，
并在同次领取与补印中可逐页追溯、不按桥名整批换柜、旧告示原字节可核。

完整结论与数值见 **[`处置报告.md`](./处置报告.md)**；机器可读交叉核查见 `work/impact.json`。

## 一键复跑

```bash
cd /workspace
npm run build
bash case-pq-20261211-003-001/run-case.sh
```

脚本幂等：每次先由 `scripts/generate-inputs.mjs` 重建 `input/` 并清空 `work/`，
然后按 README（仓库根）定义的合同依次调用 `issue/verify/compare/evidence/
issue-kiosk/lookup/issue-press/issue-dispatch/issue-physical/issue-reprint/verify-*`，
最后运行 `scripts/impact-report.mjs` 的 9 项处置闸门；全部通过时退出码为 0。

仓库自身合同：`npm test`（25/25）与 `npm run acceptance` 不受本案例影响。

## 场景映射（叙述 → 系统要素）

| 工单叙述 | 本包建模 | 关键产物 |
|---|---|---|
| 石桥→磨坊下午一段不能走 | 有向链路 `StoneBridge→BridgeWorks→Mill`；告示 closure `BridgeWorks [780,1080)`（13:00–18:00） | `work/new-foldout.json`（RiverOut `closed_stop`）、`work/impact.json#scopeFindings` |
| 返程另一个入口开放 | 独立有向路线 `RiverReturn: Mill→EastGate→StoneBridge`，不经 BridgeWorks | 新报告 `available`；`EastLocker` 卡与 lookup |
| 告示拆成几块送到 | 3 个通知帧文件（桥牌残片 + 完整 closure + 同窗口确认帧），帧边界/转义/精确跨度 | `input/wire/*.wire`、`input/frame-manifest.json`、`work/impact.json#byteChecks` |
| 第一张只写同一个桥牌 | `BridgePiece1` 为非编辑类型残片，台账 `flagged: unsupported editorial type`，不驱动停用 | `work/new-foldout.json#flagged`、`impact.json#plaquePiece` |
| 旧折页已发两个领件柜，库存时段/方向不同 | `WestLocker/RiverOut`（领取窗 12:00–12:41）与 `EastLocker/RiverReturn`（13:00–13:11） | `work/kiosk-archive.json`、`work/lookup-*.json` |
| 同次领取可查哪些已发页指向停用方向/时间 | 签署卡含逐站 visit 时刻；impact 按拓扑叠加停用窗 | `work/impact.json#lockers` |
| 补印按实际库存，另一柜不凭桥名整批换 | `reprint`：West `hold_for_material`(40)、East `unchanged`(30)、Farm `unchanged`(20) | `work/reprint-queue.json`、`verify-reprint.json` |
| 当天其它路线继续发放 | `FarmOnly` 排版→签收 20 份→实物字节 verified；去程页排版被扣留 | `work/press-archive.json`、`work/dispatch-audit.json`、`work/physical-audit.json` |
| 旧告示原字节仍可核 | `evidence` + `original()` 按跨度回读含边界帧，双 SHA-256 对帧清单 | `work/evidence-*.json`、`impact.json#byteChecks` |

## 目录

- `input/`：指南 `guide.json`、频道目录 `feeds.json`、原始帧 `wire/`、`frame-manifest.json`
- `scripts/`：`generate-inputs.mjs`（造数）、`derive.mjs`（由冻结摘要派生领取请求/库存/排版单/签收/实物清单）、`impact-report.mjs`（交叉核查 + 闸门）
- `work/`：全部签署产物、命令输出与 `impact.json`（运行后生成）
