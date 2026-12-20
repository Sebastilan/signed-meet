/* Modified for the signed-link meeting edition. */
// 录像上传 OSS、签名下载、过期清理与上传兜底
import { execFile } from 'child_process';
import { promises as fs } from 'fs';


import { isEgressEnded } from './rec-room';
import { deleteRec, listRecs, localMp4, localManifest, readRec, RecState, writeRec } from './rec-store';

const adapter = process.env.MEET_STORAGE_BIN;
const RETRY_AFTER = 2 * 3600; // 秒

function storage(args: string[]): Promise<Record<string, any>> {
  return new Promise((resolve) => {
    if (!adapter) return resolve({ ok: false, msg: 'Storage not configured' });
    execFile(
      adapter,
      args,
      { maxBuffer: 8 << 20, timeout: 3600_000 },
      (err, stdout, stderr) => {
        const lines = `${stdout}\n${stderr}`.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('{'));
        for (let i = lines.length - 1; i >= 0; i--) {
          try {
            return resolve(JSON.parse(lines[i]));
          } catch {
            /* 继续往前找 */
          }
        }
        resolve({ ok: false, msg: err ? err.message : '无输出' });
      },
    );
  });
}

const now = () => Math.floor(Date.now() / 1000);
const running = new Set<string>();

/** 上传本地 mp4;已存在时用 head 确认后也算成功。成功删本地文件。 */
export async function uploadRec(id: string): Promise<void> {
  if (running.has(id)) return;
  running.add(id);
  try {
    const s = await readRec(id);
    if (!s || s.status === 'ready') return;
    s.status = 'uploading';
    s.uploadAt = now();
    delete s.error;
    await writeRec(s);
    const local = localMp4(id);
    let r = await storage(['up', local, s.key]);
    if (!r.ok && /已存在/.test(String(r.msg ?? ''))) {
      const h = await storage(['head', s.key]);
      if (h.ok) r = { ok: true };
    }
    const cur = (await readRec(id)) ?? s;
    if (r.ok) {
      cur.status = 'ready';
      delete cur.error;
      await writeRec(cur);
      await fs.unlink(local).catch(() => {});
      await fs.unlink(localManifest(cur.egressId)).catch(() => {});
    } else {
      cur.status = 'failed';
      cur.error = String(r.msg ?? r.error ?? '上传失败');
      await writeRec(cur);
    }
  } finally {
    running.delete(id);
  }
}

export async function signRec(key: string): Promise<string | null> {
  const r = await storage(['sign', key, '3600']);
  return r.ok && r.url ? String(r.url) : null;
}

/** 单条兜底:recording 但 egress 已结束且文件在 → 补传;uploading 超 2 小时 → 重试。 */
export async function reconcile(s: RecState): Promise<void> {
  if (s.status === 'recording') {
    const exists = await fs.stat(localMp4(s.id)).then(() => true, () => false);
    if (exists && (await isEgressEnded(s.egressId))) void uploadRec(s.id);
  } else if (s.status === 'uploading' && !running.has(s.id) && now() - (s.uploadAt ?? 0) > RETRY_AFTER) {
    void uploadRec(s.id);
  }
}

/** 清过期:exp 已过的录像删 OSS 对象并删状态。 */
export async function sweep(): Promise<void> {
  for (const s of await listRecs()) {
    if (s.exp < now() && s.status === 'ready') {
      const r = await storage(['rm', s.key]);
      if (r.ok || /不存在|NoSuchKey/i.test(String(r.msg ?? ''))) await deleteRec(s.id);
    } else if (s.exp < now() - 86400 && s.status === 'failed') {
      await fs.unlink(localMp4(s.id)).catch(() => {});
      await fs.unlink(localManifest(s.egressId)).catch(() => {});
      await deleteRec(s.id);
    } else {
      await reconcile(s);
    }
  }
}
