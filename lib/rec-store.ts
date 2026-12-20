/* Modified for the signed-link meeting edition. */
// 录制状态文件、下载链接签名、id 与路径
import crypto from 'crypto';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';

export const REC_DIR = process.env.MEET_REC_DIR || path.join(os.homedir(), '.meet', 'rec');
export const REC_OUT = process.env.MEET_REC_OUT || '/out';
export const REC_TTL = 7 * 86400; // 秒

export type RecStatus = 'recording' | 'uploading' | 'ready' | 'failed';
export interface RecState {
  id: string;
  room: string;
  egressId: string;
  key: string;
  startedAt: number; // 秒
  exp: number; // 秒
  status: RecStatus;
  uploadAt?: number; // 开始上传的时刻(秒)
  error?: string;
}

const SIGN_SECRET = () => process.env.MEET_SIGN_SECRET ?? '';

export function newId(): string {
  let s = '';
  for (let i = 0; i < 8; i++) s += crypto.randomInt(36).toString(36);
  return s;
}

export function recSig(id: string, exp: number): string {
  return crypto
    .createHmac('sha256', SIGN_SECRET())
    .update(`rec:${id}|${exp}`)
    .digest('base64url')
    .replace(/=+$/, '')
    .slice(0, 16);
}

export function recPath(id: string, exp: number): string {
  return `/rec/${id}?k=${exp.toString(36)}.${recSig(id, exp)}`;
}

/** 校验 k=<exp36>.<sig16>;返回 exp(秒),对不上返回 null。 */
export function verifyRecKey(id: string, k: string | null): number | null {
  if (!k || !SIGN_SECRET()) return null;
  const dot = k.lastIndexOf('.');
  if (dot <= 0) return null;
  const expStr = k.slice(0, dot);
  if (!/^[0-9a-z]+$/.test(expStr)) return null;
  const exp = parseInt(expStr, 36);
  const want = Buffer.from(recSig(id, exp));
  const got = Buffer.from(k.slice(dot + 1));
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  return exp;
}

export function ossKey(room: string, id: string, at = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const day = `${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}`;
  const safe = room.replace(/[^\w一-龥-]+/g, '_').slice(0, 60);
  return `meet-rec/${day}/${safe}-${id}.mp4`;
}

const file = (id: string) => path.join(REC_DIR, `${id}.json`);
const valid = (id: string) => /^[0-9a-z]{8}$/.test(id);

export function localMp4(id: string): string {
  return path.join(REC_DIR, `${id}.mp4`);
}

// egress 每次录完在输出目录写的清单,随 mp4 一起清
export function localManifest(egressId: string): string {
  return path.join(REC_DIR, `${egressId}.json`);
}

export async function readRec(id: string): Promise<RecState | null> {
  if (!valid(id)) return null;
  try {
    return JSON.parse(await fs.readFile(file(id), 'utf8')) as RecState;
  } catch {
    return null;
  }
}

export async function writeRec(s: RecState): Promise<void> {
  await fs.mkdir(REC_DIR, { recursive: true });
  const tmp = `${file(s.id)}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(s), 'utf8');
  await fs.rename(tmp, file(s.id));
}

export async function deleteRec(id: string): Promise<void> {
  await fs.unlink(file(id)).catch(() => {});
}

export async function listRecs(): Promise<RecState[]> {
  let names: string[] = [];
  try {
    names = await fs.readdir(REC_DIR);
  } catch {
    return [];
  }
  const out: RecState[] = [];
  for (const n of names) {
    const m = /^([0-9a-z]{8})\.json$/.exec(n);
    if (!m) continue;
    const s = await readRec(m[1]);
    if (s) out.push(s);
  }
  return out;
}
