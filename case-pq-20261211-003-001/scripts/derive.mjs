// 从已冻结的签署产物派生后续命令所需的输入：
//   pickup  -> work/kiosk-request.json + work/inventory.json（需要旧折页摘要）
//   press   -> work/press-order.json（需要新折页摘要）
//   deliver -> work/dispatch-log.json + work/physical-manifest.json + work/delivered/FarmPage.txt
//             （需要 press 签署包中 FarmPage 的实际排版摘要与字节）
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const work = join(here, "..", "work");
const stage = process.argv[2];

const readJson = async p => JSON.parse(await readFile(p, "utf8"));
const writeJson = async (p, value) => {
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, JSON.stringify(value, null, 2) + "\n");
};

if (stage === "pickup") {
  const oldEnv = await readJson(join(work, "old-foldout.json"));
  const oldChecksum = oldEnv.checksum;
  const edition = oldEnv.report.edition;

  // 两个领件柜：不同柜号、不同领取时段、不同往返方向（各只领对应方向的路线）。
  const kioskRequest = {
    format: "foldout-pickup/1",
    report: oldChecksum,
    kiosks: [
      { kiosk: "WestLocker", routes: ["RiverOut"], hours: { from: 660, to: 960 }, languages: ["base"] },
      { kiosk: "EastLocker", routes: ["RiverReturn"], hours: { from: 780, to: 1140 }, languages: ["base"] },
    ],
  };
  await writeJson(join(work, "kiosk-request.json"), kioskRequest);

  // 两柜实际库存（firstReceived 为旧折页下发到柜的分钟）；另加农具场纸质发放点。
  const inventory = {
    format: "foldout-printed-inventory/1",
    old: oldChecksum,
    runLimit: 60,
    locations: [
      { location: "FarmYardStand", route: "FarmOnly", quantity: 20, edition, firstReceived: 700 },
      { location: "WestLocker", route: "RiverOut", quantity: 40, edition, firstReceived: 725 },
      { location: "EastLocker", route: "RiverReturn", quantity: 30, edition, firstReceived: 730 },
    ],
  };
  await writeJson(join(work, "inventory.json"), inventory);
  console.log(JSON.stringify({ stage, oldChecksum, edition }, null, 2));
} else if (stage === "press") {
  const newEnv = await readJson(join(work, "new-foldout.json"));
  const order = {
    format: "foldout-press-order/1",
    review: newEnv.checksum,
    bound: 200000,
    pages: [
      // 受停用影响的去程页：新报告中 RiverOut 为 needs_material，排版台必须扣留。
      { page: "OutboundRiverPage", route: "RiverOut", language: "base", first: 0, last: 3, headings: true },
      // 返程（东入口）页：方向与时段均不受影响，可照常排版。
      { page: "ReturnRiverPage", route: "RiverReturn", language: "base", first: 0, last: 3, headings: true },
      // 当天其它路线：农具场页继续排版发放。
      { page: "FarmPage", route: "FarmOnly", language: "base", first: 0, last: 1, headings: true },
    ],
  };
  await writeJson(join(work, "press-order.json"), order);
  console.log(JSON.stringify({ stage, review: newEnv.checksum }, null, 2));
} else if (stage === "deliver") {
  const pressEnv = await readJson(join(work, "press-archive.json"));
  // issue-press 的签署信封字段是 { pack, digest }（digest 即 dispatch/physical 要引用的 press 摘要）。
  const pressDigest = pressEnv.digest;
  const farmPage = pressEnv.pack.pages.find(p => p.page === "FarmPage");
  if (!farmPage) throw new Error("FarmPage was not printed");

  // 写出纸页实际 UTF-8 文本，供 physical 按字节与摘要核验。
  await writeFile(join(work, "delivered", "FarmPage.txt"), farmPage.shown, "utf8");

  const dispatchLog = {
    format: "foldout-dispatch/1",
    press: pressDigest,
    stands: [
      { stand: "FarmStand", opens: 420, closes: 1200, languages: ["base"] },
    ],
    receipts: [
      { ticket: "FARM-20261212-01", stand: "FarmStand", page: "FarmPage",
        revision: farmPage.hash, instant: 960, copies: 20 },
    ],
  };
  await writeJson(join(work, "dispatch-log.json"), dispatchLog);

  const physicalManifest = {
    format: "foldout-physical/1",
    press: pressDigest,
    proofs: [{ page: "FarmPage", path: "delivered/FarmPage.txt" }],
  };
  await writeJson(join(work, "physical-manifest.json"), physicalManifest);
  console.log(JSON.stringify({ stage, pressDigest, farmBytes: farmPage.bytes, farmHash: farmPage.hash }, null, 2));
} else {
  throw new Error("unknown stage " + stage);
}
