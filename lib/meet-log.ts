/* Modified for the signed-link meeting edition. */

// 只记元数据与质量数字,不记画面、声音、聊天内容,不记 IP 与链接签名。
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';

export const LOG_DIR = process.env.MEET_LOG_DIR || path.join(os.homedir(), '.meet', 'log');
const KEEP_DAYS = 90;
let lastPrune = '';

function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 每天首次写入时顺手清掉超过保留期的按天文件。
async function prune(day: string) {
  if (lastPrune === day) return;
  lastPrune = day;
  const cutoff = Date.now() - KEEP_DAYS * 86400_000;
  try {
    for (const f of await fs.readdir(LOG_DIR)) {
      const m = /^(events|quality)-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(f);
      if (m && new Date(m[2]).getTime() < cutoff) await fs.unlink(path.join(LOG_DIR, f)).catch(() => {});
    }
  } catch {
    // 目录还不存在等,忽略
  }
}

export async function appendLog(kind: 'events' | 'quality', rec: Record<string, unknown>) {
  const day = today();
  await fs.mkdir(LOG_DIR, { recursive: true });
  const line = JSON.stringify({ t: new Date().toISOString(), ...rec }) + '\n';
  await fs.appendFile(path.join(LOG_DIR, `${kind}-${day}.jsonl`), line, 'utf8');
  void prune(day);
}
