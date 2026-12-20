/* Modified for the signed-link meeting edition. */
import { promises as fs } from 'fs';
import path from 'path';

// 按 IP 记昵称的存储层(只在服务端用)。
// 页面(page.tsx,服务端渲染)和接口(/api/nickname)共用这一份,
// 避免两处各写一遍路径与读写逻辑。
//


const DB_PATH =
  process.env.MEET_NICK_DB || path.resolve(process.cwd(), '.nicknames.json');

type Db = Record<string, { name: string; at: number }>;

const NAME_MAX = 24;

/** 昵称清洗:去控制字符、去首尾空白、限长。空则 null。 */
export function cleanNickname(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const n = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, NAME_MAX);
  return n || null;
}

async function readDb(): Promise<Db> {
  try {
    return JSON.parse(await fs.readFile(DB_PATH, 'utf-8')) as Db;
  } catch {
    return {};
  }
}

export async function getNickname(ip: string | null): Promise<string | null> {
  if (!ip) return null;
  const db = await readDb();
  return db[ip]?.name ?? null;
}

export async function setNickname(ip: string | null, name: unknown): Promise<string | null> {
  const clean = cleanNickname(name);
  if (!ip || !clean) return null;
  const db = await readDb();
  db[ip] = { name: clean, at: Date.now() };
  // 只留最近 2000 条,防无限增长
  const entries = Object.entries(db)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, 2000);
  await fs.mkdir(path.dirname(DB_PATH), { recursive: true });
  const tmp = `${DB_PATH}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(Object.fromEntries(entries)), 'utf-8');
  await fs.rename(tmp, DB_PATH);
  return clean;
}

/** 取真实客户端 IP:VPS nginx 传 X-Real-IP,兜底取 X-Forwarded-For 第一段。 */
export function ipFromHeaders(h: Headers): string | null {
  const real = h.get('x-real-ip');
  if (real && real.trim()) return real.trim();
  const xff = h.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return null;
}
