// 生成 pq-20261211-003-001 石桥—磨坊修桥事件的全部本地合成输入。
// 帧字节由受审系统自身的 framed() 产生，保证与线上合同一致；
// 同时记录每一帧在所属频道文件中的确切字节跨度，供 evidence / impact 复核。
import { mkdir, writeFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { framed, sha256 } from "../../dist/src/ingest/records.js";

const here = dirname(fileURLToPath(import.meta.url));
const caseDir = join(here, "..");
const inputDir = join(caseDir, "input");
const wireDir = join(inputDir, "wire");

// 所有时间为同一日历的整数分钟（自 00:00 起），区间左闭右开。
// 下午 13:00–18:00 = [780, 1080)。
const guide = {
  format: "foldout/1",
  edition: "StoneMillFold-2026-12",
  stops: [
    { stop: "StoneBridge", office: "River", minutes: 10, windows: [{ from: 480, to: 1080 }] },
    // 修桥作业卡口：位于“石桥 -> 磨坊”的顺向临河段上，返程链路不经过它。
    { stop: "BridgeWorks", office: "River", minutes: 5, windows: [{ from: 480, to: 1080 }] },
    { stop: "Mill", office: "River", minutes: 15, windows: [{ from: 480, to: 1080 }] },
    // 返程使用的另一个入口（磨坊东侧偏门）。
    { stop: "EastGate", office: "River", minutes: 8, windows: [{ from: 480, to: 1080 }] },
    { stop: "Barn", office: "Farm", minutes: 10, windows: [{ from: 420, to: 1080 }] },
  ],
  links: [
    { from: "StoneBridge", to: "BridgeWorks", minutes: 6, windows: [{ from: 480, to: 1080 }] },
    { from: "BridgeWorks", to: "Mill", minutes: 6, windows: [{ from: 480, to: 1080 }] },
    // 返程方向：磨坊 -> 东入口 -> 石桥，独立的有向连线，午后开放。
    { from: "Mill", to: "EastGate", minutes: 5, windows: [{ from: 480, to: 1080 }] },
    { from: "EastGate", to: "StoneBridge", minutes: 8, windows: [{ from: 480, to: 1080 }] },
  ],
  routes: [
    // 去程（石桥 -> 磨坊）：下午行经修桥段，是唯一真正受影响的方向。
    { route: "RiverOut", language: "base", first: 760, latest: 1100, stops: ["StoneBridge", "BridgeWorks", "Mill"] },
    // 返程（磨坊 -> 石桥，经东入口）：另一个入口，不经过停用卡口。
    { route: "RiverReturn", language: "base", first: 790, latest: 1120, stops: ["Mill", "EastGate", "StoneBridge"] },
    // 当天无关路线：农具场，继续发放。
    { route: "FarmOnly", language: "base", first: 840, latest: 1020, stops: ["Barn"] },
  ],
};

const feeds = {
  files: [
    { channel: "RiverBase", office: "River", file: "wire/river-baseline.wire" },
    { channel: "FarmBase", office: "Farm", file: "wire/farm-baseline.wire" },
    // 修桥告示第一块：只拓下同一个桥牌名称，方向/时段缺失（非编辑类型，会被台账标记，不驱动任何停用）。
    { channel: "BridgePiece1", office: "River", file: "wire/piece-1-plaque.wire" },
    // 修桥告示第二块：完整停用告示（目标是顺向段上的 BridgeWorks 卡口 + 下午区间）。
    { channel: "BridgeNotice", office: "River", file: "wire/piece-2-notice.wire" },
    // 修桥告示第三块：同告示的确认帧（同窗口、同告示号，字节独立留档）。
    { channel: "BridgeNoticeConfirm", office: "River", file: "wire/piece-3-confirm.wire" },
  ],
};

const riverBaseline = [
  { type: "prose", stop: "StoneBridge", language: "base", revision: 1, received: 430,
    text: "石桥是村西的老拱桥，桥牌刻着“石桥”二字；桥北接石阶，南连去磨坊的临河步道。" },
  { type: "prose", stop: "BridgeWorks", language: "base", revision: 1, received: 432,
    text: "修桥段：石桥到磨坊之间的临河步道，施工期间以 BridgeWorks 卡口为准，按告示时段绕行或等候。" },
  { type: "prose", stop: "Mill", language: "base", revision: 1, received: 434,
    text: "磨坊在河东，第一个水轮旁可歇脚；返程不必走修桥段，可由磨坊东入口沿水渠回石桥。" },
  { type: "prose", stop: "EastGate", language: "base", revision: 1, received: 436,
    text: "东入口是磨坊东侧的偏门，沿水渠步道回到石桥，午后照常开放，不受石桥修桥告示影响。" },
];

const farmBaseline = [
  { type: "prose", stop: "Barn", language: "base", revision: 1, received: 440,
    text: "农具场说明：蓝布柜在仓房一柜，凭本折页在 FarmStand 领取农具与蓝布。" },
];

const piece1Plaque = {
  type: "bridge-plaque",
  stop: "StoneBridge",
  notice: "BridgeRepair-20261212",
  received: 700,
  plaque: "石桥",
  text: "第一张收件材料只拓下同一个桥牌：石桥。步行方向与停用时段均未写明，不能据此换页。",
};

const closureNotice = {
  type: "closure",
  stop: "BridgeWorks",
  notice: "BridgeRepair-20261212",
  from: 780,
  to: 1080,
  received: 860,
};

const closureConfirm = { ...closureNotice, received: 900 };

const files = [
  { name: "river-baseline.wire", channel: "RiverBase", office: "River", records: riverBaseline },
  { name: "farm-baseline.wire", channel: "FarmBase", office: "Farm", records: farmBaseline },
  { name: "piece-1-plaque.wire", channel: "BridgePiece1", office: "River", records: [piece1Plaque] },
  { name: "piece-2-notice.wire", channel: "BridgeNotice", office: "River", records: [closureNotice] },
  { name: "piece-3-confirm.wire", channel: "BridgeNoticeConfirm", office: "River", records: [closureConfirm] },
];

await rm(join(caseDir, "work"), { recursive: true, force: true });
await mkdir(wireDir, { recursive: true });
await mkdir(join(caseDir, "work", "delivered"), { recursive: true });

await writeFile(join(inputDir, "guide.json"), JSON.stringify(guide, null, 2) + "\n");
await writeFile(join(inputDir, "feeds.json"), JSON.stringify(feeds, null, 2) + "\n");

const manifest = {
  case: "pq-20261211-003-001",
  clock: "minutes since 00:00, intervals [from,to)",
  closureWindow: { from: 780, to: 1080, label: "13:00-18:00" },
  channels: [],
};

for (const file of files) {
  const chunks = [];
  const frames = [];
  let pos = 0;
  for (const [index, record] of file.records.entries()) {
    const frame = framed(record);
    const from = pos;
    const to = pos + frame.length;
    chunks.push(frame);
    frames.push({
      index,
      recordType: record.type,
      received: record.received ?? null,
      span: { channel: file.channel, from, to },
      payloadBytes: Buffer.byteLength(JSON.stringify(record), "utf8"),
      // digest：解码器对“去转义后的 JSON 载荷”计算的帧摘要（frame.digest）。
      digest: sha256(JSON.stringify(record)),
      // wireSha256：包含 30/31 边界符与转义的确切原字节跨度摘要（evidence/original 回读对象）。
      wireSha256: sha256(frame),
    });
    pos = to;
  }
  const buffer = Buffer.concat(chunks);
  await writeFile(join(wireDir, file.name), buffer);
  manifest.channels.push({
    channel: file.channel,
    office: file.office,
    file: "wire/" + file.name,
    size: buffer.length,
    sha256: sha256(buffer),
    frames,
  });
}

await writeFile(join(inputDir, "frame-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify({
  generated: files.map(f => f.name),
  guideEdition: guide.edition,
  closure: closureNotice,
}, null, 2));
