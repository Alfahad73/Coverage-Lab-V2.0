import Database from "better-sqlite3";
import { join } from "node:path";

/**
 * OS file lock via SQLite's existing cross-platform locking layer. No rows,
 * PID reuse or stale timeout. The kernel releases it even if the process dies.
 * The zero-length lock file stays put so every start locks the same inode.
 */
export function lockRecorder(dataDir: string): () => void {
  const fd = new Database(join(dataDir, "recorder.lock"), { timeout: 0 });
  try {
    fd.exec("BEGIN EXCLUSIVE");
  } catch {
    fd.close();
    throw Error("Cannot lock DATA_DIR. Check permissions and stop any other recorder using this folder.");
  }
  return () => fd.close();
}
