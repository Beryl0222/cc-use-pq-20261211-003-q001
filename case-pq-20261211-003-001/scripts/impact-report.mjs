// 事件影响核查：把“完整告示的停用区间”与
//   1) 底稿有向连线/路线顺序（真正的步行方向与范围）
//   2) 旧折页冻结报告中每一页的 visit/walk 时刻
//   3) 两个领件柜的签署领取卡与 lookup 结果
//   4) 补印队列的逐柜决策
//   5) 原帧字节（evidence/original）与帧清单摘要
// 交叉核对，产出 work/impact.json 并打印中文结论。
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readIssue } from "../../dist/src/office/archive.js";
import { ingest, original } from "../../dist/src/ingest/index.js";
import { edits } from "../../dist/src/editor/edits.js";
import { guide } from "../../dist/src/editor/route-book.js";
import { readJson } from "../../dist/src/files.js";
import { sha256 } from "../../dist/src/ingest/records.js";

const here = dirname(fileURLToPath(import.meta.url));
const caseDir = join(here, "..");
const input = join(caseDir, "input");
const work = join(caseDir, "work");
const at = 960; // 收到完整告示后的核查时刻 16:00

const readText = p => readFile(p, "utf8");
const readJsonFile = async p => JSON.parse(await readText(p));
const clock = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const overlaps = (a, b) => a.from < b.to && b.from < a.to;

// 按 records.ts 的帧合同，从包含 30/31 边界符的原帧字节中还原 JSON 载荷（处理 27 转义）。
function unframe(bytes) {
  const out = [];
  let escaped = false;
  for (let i = 1; i < bytes.length - 1; i += 1) {
    const b = bytes[i];
    if (escaped) { out.push(b ^ 32); escaped = false; }
    else if (b === 27) { escaped = true; }
    else { out.push(b); }
  }
  return Buffer.from(out);
}
async function extractSpan(span) {
  const stamp = newIssue.report.sources.find(s => s.channel === span.channel);
  if (!stamp) throw new Error("no source stamp for channel " + span.channel);
  return Buffer.from(await original(feedsPath, stamp, span), "base64");
}
function frameVerification(bytes, mf) {
  const payload = unframe(bytes);
  return {
    wireSha256: sha256(bytes),
    payloadSha256: sha256(payload),
    wireMatchesManifest: mf ? mf.wireSha256 === sha256(bytes) : false,
    payloadMatchesManifest: mf ? mf.digest === sha256(payload) : false,
    parsed: JSON.parse(payload.toString("utf8")),
  };
}

const [guideRaw, feedsPath, manifest] = [
  join(input, "guide.json"),
  join(input, "feeds.json"),
  await readJsonFile(join(input, "frame-manifest.json")),
];
const rules = guide(await readJson(guideRaw));

// 用与 issue 完全相同的流水线在 cutoff=960 重建编辑台账，取得告示的权威窗口与帧跨度。
const pulled = await ingest(feedsPath, 4096);
const desk = edits(pulled.frames, rules, at);

const oldIssue = await readIssue(join(work, "old-foldout.json"));
const newIssue = await readIssue(join(work, "new-foldout.json"));
const kioskEnvelope = await readJsonFile(join(work, "kiosk-archive.json"));
const reprintEnvelope = await readJsonFile(join(work, "reprint-queue.json"));
const kioskArchive = kioskEnvelope.record;
const reprintQueue = reprintEnvelope.queue;

const sourceStamp = channel => newIssue.report.sources.find(s => s.channel === channel);
const manifestFrame = (channel, span) =>
  manifest.channels.find(c => c.channel === channel)?.frames.find(f =>
    f.span.from === span.from && f.span.to === span.to);

// ---- 1) 告示原字节回读与哈希核验 ----
const byteChecks = [];
const allNotices = desk.closures;
const closureRecords = [...allNotices.values()].flat();
for (const notice of closureRecords) {
  const bytes = await extractSpan(notice.span);
  const mf = manifestFrame(notice.span.channel, notice.span);
  const verified = frameVerification(bytes, mf);
  byteChecks.push({
    kind: "closure-frame",
    notice: notice.notice,
    stop: notice.stop,
    window: notice.window,
    received: notice.received,
    span: notice.span,
    wireSha256: verified.wireSha256,
    payloadSha256: verified.payloadSha256,
    wireMatchesManifest: verified.wireMatchesManifest,
    payloadMatchesManifest: verified.payloadMatchesManifest,
    parsed: verified.parsed,
  });
}
// 第一块“只有桥牌”的残片：从新报告 flagged 中定位并回读原字节。
const plaqueFlag = newIssue.report.flagged.find(f => f.reason === "unsupported editorial type");
let plaqueCheck = null;
if (plaqueFlag) {
  const bytes = await extractSpan(plaqueFlag.span);
  const mf = manifestFrame(plaqueFlag.span.channel, plaqueFlag.span);
  const verified = frameVerification(bytes, mf);
  plaqueCheck = {
    kind: "plaque-only-piece",
    span: plaqueFlag.span,
    flagReason: plaqueFlag.reason,
    wireSha256: verified.wireSha256,
    wireMatchesManifest: verified.wireMatchesManifest,
    payloadMatchesManifest: verified.payloadMatchesManifest,
    parsed: verified.parsed,
  };
}
// 旧折页中 RiverOut/StoneBridge 已发页的原文帧（evidence 同源，含边界符的确切字节）。
const oldStoneRibbon = oldIssue.report.routes.find(r => r.route === "RiverOut").ribbon.find(x => x.stop === "StoneBridge");
{
  const bytes = await extractSpan(oldStoneRibbon.source);
  const mf = manifestFrame(oldStoneRibbon.source.channel, oldStoneRibbon.source);
  const verified = frameVerification(bytes, mf);
  byteChecks.push({
    kind: "old-issued-page-frame",
    route: "RiverOut", stop: "StoneBridge",
    span: oldStoneRibbon.source,
    wireSha256: verified.wireSha256,
    wireMatchesManifest: verified.wireMatchesManifest,
    payloadMatchesManifest: verified.payloadMatchesManifest,
  });
}

// ---- 2) 方向与停用范围：按路线拓扑把告示窗口落到有向链路时刻 ----
const routeById = new Map(rules.routes.map(r => [r.route, r]));
const oldRouteReport = new Map(oldIssue.report.routes.map(r => [r.route, r]));

const scopeFindings = [];
for (const notice of closureRecords) {
  for (const route of rules.routes) {
    const idx = route.stops.indexOf(notice.stop);
    if (idx < 0) continue; // 路线不经过被告示点名的卡口 -> 方向/范围均不沾边
    const oldR = oldRouteReport.get(route.route);
    const ribbonByStop = new Map(oldR.ribbon.map(item => [item.stop, item]));
    const target = ribbonByStop.get(notice.stop);
    const nextStop = route.stops[idx + 1];
    const nextItem = nextStop ? ribbonByStop.get(nextStop) : undefined;
    const intervals = [];
    if (target?.visit) intervals.push({ label: `${notice.stop} 到停/参观窗口`, interval: target.visit });
    if (target?.walk) intervals.push({ label: `驶入 ${notice.stop} 的有向步行段`, interval: target.walk });
    if (nextItem?.walk) intervals.push({ label: `驶出 ${notice.stop} -> ${nextStop} 的有向步行段`, interval: nextItem.walk });
    const matched = intervals.filter(x => overlaps(x.interval, notice.window));
    scopeFindings.push({
      route: route.route,
      direction: `${route.stops[0]} -> ${route.stops.at(-1)}`,
      orderedStops: route.stops,
      closureStop: notice.stop,
      closureWindow: notice.window,
      closureClock: `${clock(notice.window.from)}-${clock(notice.window.to)}`,
      inScopeIntervals: intervals,
      overlappingIntervals: matched.map(x => ({ label: x.label, ...x.interval,
        clock: `${clock(x.interval.from)}-${clock(x.interval.to)}` })),
      affected: matched.length > 0,
    });
  }
}

// ---- 3) 领件柜卡片 + lookup 实测结果 + 补印决策串联 ----
const lookupSpecs = [
  { key: "westAt740", file: "lookup-west-740.json", kiosk: "WestLocker", route: "RiverOut", at: 740 },
  { key: "westAt761", file: "lookup-west-761.json", kiosk: "WestLocker", route: "RiverOut", at: 761 },
  { key: "eastAt785", file: "lookup-east-785.json", kiosk: "EastLocker", route: "RiverReturn", at: 785 },
  { key: "eastAt791", file: "lookup-east-791.json", kiosk: "EastLocker", route: "RiverReturn", at: 791 },
  { key: "crossEastOut", file: "lookup-cross-east-out.json", kiosk: "EastLocker", route: "RiverOut", at: 785 },
  { key: "crossWestReturn", file: "lookup-cross-west-return.json", kiosk: "WestLocker", route: "RiverReturn", at: 785 },
];
const lookups = {};
for (const spec of lookupSpecs) {
  let value = null;
  try { value = await readJsonFile(join(work, spec.file)); } catch { value = null; }
  lookups[spec.key] = { ...spec, result: value };
}
const reprintByKey = new Map(reprintQueue.records.map(r => [`${r.location}/${r.route}`, r]));

const lockers = kioskArchive.cards.map(card => {
  const scope = scopeFindings.find(s => s.route === card.route);
  const reprint = reprintByKey.get(`${card.kiosk}/${card.route}`) ?? null;
  const cardIntervals = card.stops.flatMap(s => [{ stop: s.stop, visit: { from: s.starts, to: s.ends } }]);
  return {
    kiosk: card.kiosk,
    route: card.route,
    language: card.language,
    pickupDate: card.date,
    pickupClock: `${clock(card.date.from)}-${clock(card.date.to)}`,
    firstWalkStart: card.starts,
    lastStopEnd: card.lastStop,
    cardStops: card.stops.map(s => ({ ...s, clock: `${clock(s.starts)}-${clock(s.ends)}` })),
    nameMentioningStoneBridge: card.stops.some(s => s.stop === "StoneBridge") || card.route === "RiverReturn",
    directionScopedAffected: scope?.affected ?? false,
    overlappingIntervals: scope?.overlappingIntervals ?? [],
    lookupSamples: Object.fromEntries(Object.values(lookups)
      .filter(spec => spec.result && spec.kiosk === card.kiosk && spec.route === card.route)
      .map(spec => [spec.key, { at: spec.at, atClock: clock(spec.at), state: spec.result.state,
        date: spec.result.date ?? spec.result.card?.date ?? null }])),
    crossLookup: Object.fromEntries(Object.values(lookups)
      .filter(spec => spec.key.startsWith("cross") && spec.result && spec.kiosk !== card.kiosk)
      .map(spec => [spec.key, { queriedKiosk: spec.kiosk, queriedRoute: spec.route, at: spec.at,
        state: spec.result.state }])),
    reprint: reprint ? {
      location: reprint.location, route: reprint.route, previousCopies: reprint.previousCopies,
      replacement: reprint.replacement, status: reprint.status,
    } : null,
  };
});

// ---- 4) 其它路线的继续发放证据（press/dispatch/physical 产物存在性与关键字段） ----
const pressEnv = await readJsonFile(join(work, "press-archive.json"));
const dispatchEnv = await readJsonFile(join(work, "dispatch-audit.json"));
const physicalEnv = await readJsonFile(join(work, "physical-audit.json"));
const otherRoutes = {
  FarmOnly: {
    newReportState: newIssue.report.routes.find(r => r.route === "FarmOnly").state,
    pressPages: pressEnv.pack.pages.map(p => ({ page: p.page, route: p.route, bytes: p.bytes })),
    pressHeld: pressEnv.pack.held.map(h => ({ page: h.page, route: h.route, reason: h.reason })),
    dispatchVerified: dispatchEnv.audit.verified.map(r => ({ ticket: r.ticket, stand: r.stand, page: r.page, copies: r.copies })),
    dispatchTotals: dispatchEnv.audit.totals,
    physicalReceived: physicalEnv.review.received,
    physicalMissing: physicalEnv.review.missing,
  },
  RiverReturn: {
    newReportState: newIssue.report.routes.find(r => r.route === "RiverReturn").state,
    pressPages: pressEnv.pack.pages.map(p => ({ page: p.page, route: p.route, bytes: p.bytes }))
      .filter(p => p.route === "RiverReturn"),
  },
};

const impact = {
  case: "pq-20261211-003-001",
  generatedAtCutoff: at,
  cutoffClock: clock(at),
  conclusion: {
    affectedDirection: "StoneBridge -> BridgeWorks -> Mill (RiverOut，石桥到磨坊顺向临河段)",
    closureStop: "BridgeWorks",
    closureWindow: { from: 780, to: 1080, clock: "13:00-18:00", boundary: "左闭右开；18:00 整已恢复" },
    unaffectedDirection: "Mill -> EastGate -> StoneBridge (RiverReturn，返程经东入口)",
    otherContinuingRoutes: ["FarmOnly"],
    nameOnlyTrap: "RiverOut 与 RiverReturn 的页都含/经同一桥牌 StoneBridge；按桥名整批更换会误伤 EastLocker 的返程库存。",
  },
  reports: {
    oldChecksum: oldIssue.checksum,
    newChecksum: newIssue.checksum,
    oldRoutes: oldIssue.report.routes.map(r => ({ route: r.route, state: r.state, issues: r.issues.map(i => ({ stop: i.stop, reason: i.reason })) })),
    newRoutes: newIssue.report.routes.map(r => ({ route: r.route, state: r.state, issues: r.issues.map(i => ({ stop: i.stop, reason: i.reason, blockerChannel: i.blocker?.channel ?? null })) })),
    newFlagged: newIssue.report.flagged,
  },
  scopeFindings,
  lockers,
  reprintQueue: {
    before: reprintQueue.before, after: reprintQueue.after, remainingRunLimit: reprintQueue.remaining,
    records: reprintQueue.records,
  },
  byteChecks,
  plaquePiece: plaqueCheck,
  otherRoutes,
  lookups,
};

await writeFile(join(work, "impact.json"), JSON.stringify(impact, null, 2) + "\n");

// 控制台中文摘要
const line = "=".repeat(72);
console.log(line);
console.log("事件 pq-20261211-003-001 影响核查（cutoff " + clock(at) + "）");
console.log(line);
for (const s of scopeFindings) {
  console.log(`[方向范围] ${s.route} ${s.direction} 经 ${s.closureStop}；告示 ${s.closureClock}`);
  for (const m of s.overlappingIntervals) console.log(`    交叠 -> ${m.label} [${m.clock})`);
  if (!s.affected) console.log("    无时刻交叠（不在停用范围）");
}
console.log("-".repeat(72));
for (const l of lockers) {
  console.log(`[领件柜] ${l.kiosk} / ${l.route} 领取时段 ${l.pickupClock}；方向受影响=${l.directionScopedAffected}`);
  console.log(`    补印决策: ${l.reprint?.status} replacement=${l.reprint?.replacement} copies=${l.reprint?.previousCopies}`);
  for (const [k, v] of Object.entries(l.lookupSamples)) if (v) console.log(`    lookup ${k} @${v.at}: ${v.state}${v.date ? " " + JSON.stringify(v.date) : ""}`);
  for (const [k, v] of Object.entries(l.crossLookup)) if (v) console.log(`    跨柜查询 ${k}: ${v.state} (${v.queriedKiosk}/${v.queriedRoute} @${v.at})`);
}
console.log("-".repeat(72));
console.log("[原字节核验]");
for (const c of byteChecks) console.log(`    ${c.kind} ${c.span.channel}[${c.span.from},${c.span.to}) wire=${c.wireMatchesManifest} payload=${c.payloadMatchesManifest} sha256=${c.wireSha256.slice(0, 16)}…`);
if (plaqueCheck) console.log(`    ${plaqueCheck.kind} wire=${plaqueCheck.wireMatchesManifest} payload=${plaqueCheck.payloadMatchesManifest} 解析=${JSON.stringify(plaqueCheck.parsed)}`);
console.log("[其它路线] FarmOnly 报告状态=" + otherRoutes.FarmOnly.newReportState +
  "；press held=" + JSON.stringify(otherRoutes.FarmOnly.pressHeld.map(h => h.reason)) +
  "；dispatch=" + JSON.stringify(otherRoutes.FarmOnly.dispatchTotals) +
  "；physical=" + otherRoutes.FarmOnly.physicalReceived[0]?.state);
console.log(line);
console.log("完整机器可读结果: " + join(work, "impact.json"));

// ---- 处置合同闸门：任一关键结论不成立则以非零码退出 ----
const west = lockers.find(l => l.kiosk === "WestLocker");
const east = lockers.find(l => l.kiosk === "EastLocker");
const gate = {
  closureFramesAllVerified: byteChecks.filter(c => c.kind === "closure-frame")
    .every(c => c.wireMatchesManifest && c.payloadMatchesManifest),
  plaqueBytesVerified: plaqueCheck ? plaqueCheck.wireMatchesManifest && plaqueCheck.payloadMatchesManifest : false,
  oldPageBytesVerified: byteChecks.some(c => c.kind === "old-issued-page-frame" && c.wireMatchesManifest),
  westOutboundAffected: west?.directionScopedAffected === true && west?.reprint?.status === "hold_for_material",
  eastReturnUnaffected: east?.directionScopedAffected === false && east?.reprint?.status === "unchanged",
  farmOnlyUnchanged: reprintQueue.records.some(r => r.location === "FarmYardStand" && r.status === "unchanged"),
  outboundPressWithheld: otherRoutes.FarmOnly.pressHeld.some(h => h.page === "OutboundRiverPage" && h.reason === "needs_material"),
  farmDispatchedAndPhysical: otherRoutes.FarmOnly.dispatchVerified.length === 1 &&
    otherRoutes.FarmOnly.physicalReceived[0]?.state === "verified",
  crossLookupsNotIssued: lookups.crossEastOut.result?.state === "not_issued" &&
    lookups.crossWestReturn.result?.state === "not_issued",
};
impact.gate = gate;
await writeFile(join(work, "impact.json"), JSON.stringify(impact, null, 2) + "\n");
const failed = Object.entries(gate).filter(([, ok]) => !ok).map(([k]) => k);
if (failed.length) {
  console.error("处置核查闸门未通过: " + failed.join(", "));
  process.exitCode = 1;
} else {
  console.log("处置核查闸门全部通过: " + Object.keys(gate).length + " 项");
}
