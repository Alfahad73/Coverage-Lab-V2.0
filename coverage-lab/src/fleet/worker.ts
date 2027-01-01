import Database from "better-sqlite3";
import { parentPort, workerData } from "node:worker_threads";
import { frames, manual, profile } from "./tracks.ts";
import { study, type StudyQuery } from "./study.ts";
import { History } from "../server/history.ts";
import { report } from "../server/analysis.ts";
export type Work = { files: string[]; query: StudyQuery; reports?: boolean };
export function compute({ files, query: q, reports }: Work) {
  const connections: Database.Database[] = [];
  try {
    for (const file of files) connections.push(new Database(file, { readonly: true, fileMustExist: true, timeout: 1500 }));
    if (reports) return connections.map((db) => report(new History(db), q.from, q.to, false, q.to));
    const details = connections.map((db) => new History(db).receiverMinutes(q.from, q.to));
    const summary = details.map((rows) => {
      const mean = (a: (number | null)[]) => {
        let sum = 0,
          n = 0;
        for (const v of a)
          if (v !== null) {
            sum += v;
            n++;
          }
        return n ? sum / n : null;
      };
      const valid = rows.filter((r) => r.messagesValid !== null && r.strongSignals !== null);
      const messages = valid.reduce((n, r) => n + r.messagesValid!, 0);
      const byGain = new Map<number, typeof rows>();
      for (const r of rows)
        if (r.gainDb !== null) {
          if (!byGain.has(r.gainDb)) byGain.set(r.gainDb, []);
          byGain.get(r.gainDb)!.push(r);
        }
      return {
        minutes: rows.length,
        msg: mean(rows.map((r) => (r.messagesValid === null ? null : r.messagesValid / 60))),
        noise: mean(rows.map((r) => r.noiseDbfs)),
        signal: mean(rows.map((r) => r.signalDbfs)),
        gain: mean(rows.map((r) => r.gainDb)),
        strong: messages ? (100 * valid.reduce((n, r) => n + r.strongSignals!, 0)) / messages : null,
        gainRows: Array.from(byGain, ([gain, r]) => ({
          gain,
          n: r.length,
          msg: mean(r.map((x) => (x.messagesValid === null ? null : x.messagesValid / 60))),
          pos: mean(r.map((x) => x.positions)),
          strong: mean(
            r.map((x) => (x.messagesValid && x.strongSignals !== null ? (100 * x.strongSignals) / x.messagesValid : null)),
          ),
        })),
      };
    });
    const result = study(
      connections.map((db) => frames(db, q.from, q.to)),
      q,
      connections.map((db) => manual(profile(db))),
    );
    return { ...result, summary };
  } finally {
    for (const db of connections) db.close();
  }
}
export type Result = Exclude<ReturnType<typeof compute>, unknown[]>;
if (parentPort && workerData?.fleet) {
  try {
    parentPort.postMessage({ data: compute(workerData.fleet) });
  } catch (e) {
    parentPort.postMessage({ error: String(e).includes("REPLAY_LIMIT") ? "limit" : "read" });
  }
}
