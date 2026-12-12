# CASE pq-20261211-003-001 · 石桥—磨坊修桥事件处置结果（入口）

完整报告：[`case-pq-20261211-003-001/处置报告.md`](case-pq-20261211-003-001/处置报告.md)
机器核查：[`case-pq-20261211-003-001/work/impact.json`](case-pq-20261211-003-001/work/impact.json)（`gate` 9/9 通过）
一键复跑：`bash case-pq-20261211-003-001/run-case.sh`（`npm test` 仍为 25/25）

## 核对结论（2026-12-12 16:00，分钟 960；区间左闭右开）

- **真正受影响的方向**：去程 `RiverOut`＝石桥 `StoneBridge → BridgeWorks 修桥卡口 → 磨坊 Mill`；
  完整告示 `BridgeRepair-20261212` 停用 `BridgeWorks [780,1080)`＝**13:00–18:00**。
  旧已发页排程中卡口到停 `[12:56,13:01)`、驶出步行段 `BridgeWorks→Mill [13:01,13:07)` 与停用窗交叠；
  新折页判定 `RiverOut = needs_material / closed_stop @BridgeWorks`（阻断帧 `BridgeNotice[0,110)`）。
- **返程开放、不换柜**：`RiverReturn`＝`Mill → EastGate（另一个入口）→ StoneBridge`，走独立有向连线、
  不经 `BridgeWorks`，新报告仍 `available`。`EastLocker` 的 30 册返程书补印决策 `unchanged`，
  **未因两路线共用“石桥”桥牌而整批更换**。
- **第一块材料**只有桥牌名（`BridgePiece1` 帧 `[0,243)`），被台账标记 `unsupported editorial type`，
  不驱动停用；完整告示由 `BridgeNotice`（recv 860）与同窗口确认帧（recv 900）构成。
- **两个领件柜同次领取可逐页追溯**：`WestLocker/RiverOut` 领取窗 `[720,761)`（12:00–12:41），
  lookup @740 `available`；`EastLocker/RiverReturn` 窗 `[780,791)`（13:00–13:11），lookup @785 `available`；
  交叉查询均 `not_issued`。卡片逐站时刻与停用窗的拓扑叠加见 `impact.json#lockers`。
- **补印队列**（`reprint-queue.json`，复验通过）：`WestLocker/RiverOut` 40 册 `hold_for_material`
  （新方向不可用，不出承诺通行的新印件，旧库存按影响清单待料）；`EastLocker/RiverReturn` 30 册 `unchanged`；
  `FarmYardStand/FarmOnly` 20 册 `unchanged`；限额剩余 60。
- **当天其它路线继续发放**：`FarmOnly` 可用；排版扣留 `OutboundRiverPage(needs_material)`，
  `FarmPage`（101  UTF-8 字节）在 FarmStand 签收 20 份（dispatch 复验通过），实物文件 `verified`。
- **旧告示原字节可核**：旧/新折页 `verify` 均 `verified:true`；`evidence` 回读旧石桥页帧
  `RiverBase[0,209)`（含 30/31 边界）与帧清单双 SHA-256 一致；告示主帧/确认帧/桥牌残片同样逐字节核验通过。
