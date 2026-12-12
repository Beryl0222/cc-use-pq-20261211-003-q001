#!/usr/bin/env bash
# pq-20261211-003-001 石桥—磨坊修桥事件：完整处置流水线（可重复执行）。
# 用法：bash case-pq-20261211-003-001/run-case.sh
# 所有产物落在 case-pq-20261211-003-001/work/；输入由 scripts/generate-inputs.mjs 重建。
set -euo pipefail

CASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$CASE_DIR/.." && pwd)"
SCRIPTS="$CASE_DIR/scripts"
INPUT="$CASE_DIR/input"
WORK="$CASE_DIR/work"
CLI="node $ROOT/dist/src/cli.js"
WIDTH=4096

cd "$ROOT"
echo "==> [0/9] 编译受审系统"
npm run build >/dev/null

echo "==> [1/9] 生成合成档案（指南、馈送帧、帧清单）"
node "$SCRIPTS/generate-inputs.mjs"

mkdir -p "$WORK"

echo "==> [2/9] 出具旧折页（cutoff=720，午前；告示后续块均未进入）"
$CLI issue --guide "$INPUT/guide.json" --feeds "$INPUT/feeds.json" --width "$WIDTH" \
  --at 720 --out "$WORK/old-foldout.json" > "$WORK/issue-old.stdout.json"
$CLI verify --guide "$INPUT/guide.json" --feeds "$INPUT/feeds.json" --width "$WIDTH" \
  --report "$WORK/old-foldout.json" | tee "$WORK/verify-old.json"

echo "==> [3/9] 收到完整告示后出具新折页（cutoff=960，16:00）"
$CLI issue --guide "$INPUT/guide.json" --feeds "$INPUT/feeds.json" --width "$WIDTH" \
  --at 960 --out "$WORK/new-foldout.json" > "$WORK/issue-new.stdout.json"
$CLI verify --guide "$INPUT/guide.json" --feeds "$INPUT/feeds.json" --width "$WIDTH" \
  --report "$WORK/new-foldout.json" | tee "$WORK/verify-new.json"

echo "==> [4/9] 版差比较与旧页原帧证据"
$CLI compare --before "$WORK/old-foldout.json" --after "$WORK/new-foldout.json" > "$WORK/compare.json"
$CLI evidence --report "$WORK/old-foldout.json" --feeds "$INPUT/feeds.json" \
  --route RiverOut --stop StoneBridge > "$WORK/evidence-stonebridge-old.json"
$CLI evidence --report "$WORK/new-foldout.json" --feeds "$INPUT/feeds.json" \
  --route FarmOnly --stop Barn > "$WORK/evidence-barn-new.json"

echo "==> [5/9] 两个领件柜：领取请求、签署领取卡、复验、同次 lookup"
node "$SCRIPTS/derive.mjs" pickup
$CLI issue-kiosk --report "$WORK/old-foldout.json" --request "$WORK/kiosk-request.json" \
  --out "$WORK/kiosk-archive.json" > "$WORK/issue-kiosk.stdout.json"
$CLI verify-kiosk --report "$WORK/old-foldout.json" --request "$WORK/kiosk-request.json" \
  --archive "$WORK/kiosk-archive.json" | tee "$WORK/verify-kiosk.json"
$CLI lookup --archive "$WORK/kiosk-archive.json" --kiosk WestLocker --route RiverOut --at 740 > "$WORK/lookup-west-740.json"
$CLI lookup --archive "$WORK/kiosk-archive.json" --kiosk WestLocker --route RiverOut --at 761 > "$WORK/lookup-west-761.json"
$CLI lookup --archive "$WORK/kiosk-archive.json" --kiosk EastLocker --route RiverReturn --at 785 > "$WORK/lookup-east-785.json"
$CLI lookup --archive "$WORK/kiosk-archive.json" --kiosk EastLocker --route RiverReturn --at 791 > "$WORK/lookup-east-791.json"
$CLI lookup --archive "$WORK/kiosk-archive.json" --kiosk EastLocker --route RiverOut --at 785 > "$WORK/lookup-cross-east-out.json"
$CLI lookup --archive "$WORK/kiosk-archive.json" --kiosk WestLocker --route RiverReturn --at 785 > "$WORK/lookup-cross-west-return.json"

echo "==> [6/9] 排版：受影响去程页扣留，返程页与农具场页照常"
node "$SCRIPTS/derive.mjs" press
$CLI issue-press --report "$WORK/new-foldout.json" --order "$WORK/press-order.json" \
  --out "$WORK/press-archive.json" > "$WORK/issue-press.stdout.json"
$CLI verify-press --report "$WORK/new-foldout.json" --order "$WORK/press-order.json" \
  --printed "$WORK/press-archive.json" | tee "$WORK/verify-press.json"

echo "==> [7/9] 农具场路线当天签收与实物字节核验"
node "$SCRIPTS/derive.mjs" deliver
$CLI issue-dispatch --report "$WORK/new-foldout.json" --printed "$WORK/press-archive.json" \
  --receipts "$WORK/dispatch-log.json" --at 960 --out "$WORK/dispatch-audit.json" > "$WORK/issue-dispatch.stdout.json"
$CLI verify-dispatch --report "$WORK/new-foldout.json" --printed "$WORK/press-archive.json" \
  --receipts "$WORK/dispatch-log.json" --archive "$WORK/dispatch-audit.json" | tee "$WORK/verify-dispatch.json"
$CLI issue-physical --printed "$WORK/press-archive.json" --manifest "$WORK/physical-manifest.json" \
  --out "$WORK/physical-audit.json" > "$WORK/issue-physical.stdout.json"

echo "==> [8/9] 按两柜实际库存安排补印队列并复验"
$CLI reprint --before "$WORK/old-foldout.json" --after "$WORK/new-foldout.json" \
  --inventory "$WORK/inventory.json" > "$WORK/reprint-preview.json"
$CLI issue-reprint --before "$WORK/old-foldout.json" --after "$WORK/new-foldout.json" \
  --inventory "$WORK/inventory.json" --out "$WORK/reprint-queue.json" > "$WORK/issue-reprint.stdout.json"
$CLI verify-reprint --before "$WORK/old-foldout.json" --after "$WORK/new-foldout.json" \
  --inventory "$WORK/inventory.json" --archive "$WORK/reprint-queue.json" | tee "$WORK/verify-reprint.json"

echo "==> [9/9] 交叉核查方向/时段/柜库存/原字节，生成 impact.json"
node "$SCRIPTS/impact-report.mjs" 2>&1 | tee "$WORK/impact-summary.txt"

echo
echo "全部步骤完成。关键产物："
echo "  $WORK/old-foldout.json / new-foldout.json"
echo "  $WORK/kiosk-archive.json + lookup-*.json"
echo "  $WORK/reprint-queue.json"
echo "  $WORK/press-archive.json / dispatch-audit.json / physical-audit.json"
echo "  $WORK/impact.json"
