// Generate one complete, privacy-safe document pair off the recorder's event loop.
// Only allowlisted, aggregated numbers enter either rendering, never free text or identifiers.
import { parentPort, workerData } from "node:worker_threads";
import Database from "better-sqlite3";
import PDFDocument from "pdfkit";
import { History } from "../server/history.ts";
import { report, type Report } from "../server/analysis.ts";

export type Period = { kind: "daily" | "weekly" | "monthly"; start: number; end: number };
export type Job = Period & { file: string; frozen?: Report; demo: boolean };
export type Rendered = { row: Report; pdf: Uint8Array; html: string };
const bearing = ["North", "North-east", "East", "South-east", "South", "South-west", "West", "North-west"];
function fmt(v: number | null, decimals = 0, unit = "") {
  return Number.isFinite(v) ? v!.toLocaleString("en-US", { maximumFractionDigits: decimals }) + unit : "—";
}
const utc = (v: number) => new Date(v * 1000).toISOString().slice(0, 16).replace("T", " ");

function measured(job: Job) {
  if (job.frozen) return job.frozen;
  const db = new Database(job.file, { readonly: true, fileMustExist: true, timeout: 1500 });
  try {
    return db.transaction(() => report(new History(db), job.start, job.end, job.kind === "weekly", job.end, job.demo))();
  } finally {
    db.close();
  }
}

export async function render(job: Job): Promise<Rendered> {
  const r = measured(job);
  const title = { daily: "Daily", weekly: "Weekly", monthly: "Monthly" }[job.kind] + " reception report";
  const span = utc(r.start) + "   /   " + utc(r.end) + " UTC   ·   End excluded";
  const label = job.demo ? "DEMO DATA" : "RECORDED DATA";
  const cards = [
    ["Recorded positions", fmt(r.blocks ? r.positions : null)],
    ["Maximum range", fmt(r.max, 1, " km")],
    ["Usable 10-min blocks", fmt(r.valid) + " / " + fmt(r.expected)],
    ["Successful polls", fmt(r.success, 2, "%")],
    ["Peak aircraft in 10 min", fmt(r.peak)],
    ["Gain span", r.gainMin === null || r.gainMax === null ? "—" : fmt(r.gainMin, 1) + " – " + fmt(r.gainMax, 1, " dB")],
  ] as const;
  const max = Math.max(1, ...r.dirs.map((d) => d.max ?? 0));
  const directions = r.dirs.map((d, i) => ({
    name: bearing[i]!,
    samples: fmt(r.blocks ? d.positions : null),
    max: fmt(d.max, 1, " km"),
    share: Math.round((100 * (d.max ?? 0)) / max),
  }));
  const detail =
    fmt(r.blocks) +
    " saved blocks   ·   " +
    fmt(r.minutes) +
    " receiver samples   ·   " +
    fmt(r.changes) +
    " manual markers   ·   " +
    fmt(r.attempts ? r.errors : null) +
    " poll errors";
  const note = !r.blocks
    ? "No saved ten-minute blocks. Check the recorder and the selected period before interpreting coverage."
    : r.valid < r.expected * 0.85
      ? "Partial recording. Check gaps and compare equivalent periods with similar traffic before judging the antenna."
      : "Compare similar traffic, altitudes and independent passes before testing a receiver or antenna change.";
  const foot =
    "Each bar shows the farthest position recorded in a sector. Sparse or empty sectors may reflect traffic. These figures do not estimate missed flights.";
  const html =
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">" +
    "<title>Coverage Lab · " +
    title +
    "</title><style>body{max-width:820px;margin:3vw auto;padding:18px;font:16px/1.5 system-ui,sans-serif;color:#102b40}header{background:#102b40;color:#fff;padding:26px;border-radius:18px}h1{line-height:1.15}header b{color:#80e7d6;letter-spacing:1.8px;font-size:12px}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,198px),1fr));gap:10px;margin:20px 0}article,aside{background:#eef7f6;border-radius:8px;padding:16px}strong{display:block;color:#006c65;font-size:1.42rem}table{width:100%;border-collapse:collapse}td,th{padding:8px 3px;text-align:right;border-bottom:1px solid #dce6ed}td:first-child,th:first-child{text-align:left}td:nth-child(2){width:40%}i{background:#008877;height:10px;display:block;border-radius:3px}aside{margin:18px 0}small{color:#4c6379}@media(max-width:490px){td:nth-child(2){width:14%}td,th{font-size:12px}}@media print{body{font-size:12px}*{print-color-adjust:exact}header{padding:16px}section{grid-template-columns:repeat(3,1fr)}}</style>" +
    "<header><b>COVERAGE LAB &nbsp; / &nbsp; " +
    label +
    "</b><h1>" +
    title +
    "</h1>" +
    span +
    "</header><section>" +
    cards.map(([k, v]) => "<article>" + k + "<strong>" + v + "</strong></article>").join("") +
    "</section><small>" +
    detail +
    "</small>" +
    "<h2>Maximum observed range</h2><table><thead><tr><th>Bearing</th><th></th><th>Range</th><th>Positions</th></tr></thead><tbody>" +
    directions
      .map(
        (d) =>
          "<tr><td>" +
          d.name +
          '</td><td><i style="width:' +
          d.share +
          '%"></i></td><td>' +
          d.max +
          "</td><td>" +
          d.samples +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table><aside>" +
    note +
    "</aside><small>" +
    foot +
    "</small></html>";
  const doc = new PDFDocument({ size: "A4", margin: 0, info: { Title: title, Author: "Coverage Lab" } });
  const bytes: Buffer[] = [];
  const pdf = new Promise<Buffer>((ok, fail) => {
    doc
      .on("data", (chunk) => bytes.push(chunk))
      .on("end", () => ok(Buffer.concat(bytes)))
      .on("error", fail);
  });
  const ink = "#102b40",
    teal = "#00776d",
    muted = "#4c6379";
  function line(v: string, x: number, y: number, size: number, shade = ink, bold = false, right?: number) {
    doc
      .font(bold ? "Helvetica-Bold" : "Helvetica")
      .fontSize(size)
      .fillColor(shade)
      .text(v, x, y, { width: right ?? 595 - x, align: right ? "right" : "left", lineBreak: false });
  }
  doc.roundedRect(30, 30, 535, 108, 12).fill(ink);
  line("COVERAGE LAB    /    " + label, 49, 51, 10, "#7ce6d4", true);
  line(title, 49, 74, 23, "#ffffff", true);
  line(span, 49, 109, 10, "#dae8ef");
  cards.forEach(([k, v], i) => {
    const x = 30 + (i % 3) * 181,
      y = 156 + Math.floor(i / 3) * 77;
    doc.roundedRect(x, y, 173, 69, 7).fill("#eef7f6");
    line(k, x + 12, y + 13, 10, muted);
    line(v, x + 12, y + 33, 16, teal, true);
  });
  line(detail, 31, 321, 10, muted);
  line("Maximum observed range", 31, 355, 16, ink, true);
  line("Bearing", 31, 392, 10, muted, true);
  line("Range", 367, 392, 10, muted, true, 83);
  line("Positions", 460, 392, 10, muted, true, 102);
  directions.forEach((d, i) => {
    const y = 421 + i * 31;
    line(d.name, 31, y, 11);
    if (d.share) doc.roundedRect(128, y + 1, 2.28 * d.share, 9, 2).fill(teal);
    line(d.max, 367, y, 11, ink, false, 83);
    line(d.samples, 460, y, 11, ink, false, 102);
    doc.rect(31, y + 19, 531, 0.5).fill("#dce6ed");
  });
  doc.roundedRect(30, 681, 535, 59, 9).fill("#eef7f6");
  doc.font("Helvetica-Bold").fontSize(11).fillColor(teal).text(note, 44, 695, { width: 503, lineGap: 3 });
  doc.font("Helvetica").fontSize(10).fillColor(muted).text(foot, 31, 763, { width: 531, lineGap: 3 });
  doc.end();
  return { row: r, pdf: await pdf, html };
}
if (parentPort && workerData?.receptionDocument) {
  render(workerData.receptionDocument).then(
    (result) => parentPort!.postMessage(result),
    () => parentPort!.postMessage(null),
  );
}
