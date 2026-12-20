/* Modified for the signed-link meeting edition. */
// 房间与 egress 客户端:合并写房间 metadata 的 rec 字段
import { EgressClient, EgressStatus, RoomServiceClient } from 'livekit-server-sdk';

export const API_URL = () => process.env.LIVEKIT_API_URL || 'http://localhost:7880';
const creds = () => [API_URL(), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET] as const;

export const egressClient = () => new EgressClient(...creds());
const roomClient = () => new RoomServiceClient(...creds());

export interface RecLink {
  id: string;
  path: string;
  at: number;
}
export interface RecMeta {
  active: boolean;
  links: RecLink[];
}

let chain: Promise<unknown> = Promise.resolve();

/** 读-改-写房间 metadata 的 rec 键,保留其它键;同进程内串行。 */
export function updateRec(room: string, fn: (cur: RecMeta) => RecMeta): Promise<RecMeta | null> {
  const run = async (): Promise<RecMeta | null> => {
    const c = roomClient();
    const [r] = await c.listRooms([room]);
    if (!r) return null;
    let meta: Record<string, any> = {};
    try {
      const p = r.metadata ? JSON.parse(r.metadata) : {};
      if (p && typeof p === 'object' && !Array.isArray(p)) meta = p;
    } catch {
      /* 非 JSON 的旧值不动,丢弃重写 */
    }
    const cur: RecMeta = { active: !!meta.rec?.active, links: Array.isArray(meta.rec?.links) ? meta.rec.links : [] };
    const next = fn(cur);
    meta.rec = next;
    await c.updateRoomMetadata(room, JSON.stringify(meta));
    return next;
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}

export async function readRecMeta(room: string): Promise<RecMeta | null> {
  const [r] = await roomClient().listRooms([room]);
  if (!r) return null;
  try {
    const m = JSON.parse(r.metadata || '{}');
    return { active: !!m.rec?.active, links: Array.isArray(m.rec?.links) ? m.rec.links : [] };
  } catch {
    return { active: false, links: [] };
  }
}

export async function isEgressEnded(egressId: string): Promise<boolean> {
  const [e] = await egressClient().listEgress({ egressId });
  return !!e && e.status >= EgressStatus.EGRESS_COMPLETE;
}
