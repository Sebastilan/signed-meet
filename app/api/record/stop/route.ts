/* Modified for the signed-link meeting edition. */
// 停止录制:验票后停该房间进行中的 egress,rec.active 置 false
import { NextRequest, NextResponse } from 'next/server';
import { canonicalRoom, checkTicket } from '@/lib/gate';
import { egressClient, updateRec } from '@/lib/rec-room';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const room = canonicalRoom(String(body.room ?? ''));
    if (!room) return NextResponse.json({ error: '缺少房间名' }, { status: 400 });
    const t = checkTicket(room, body.k);
    if (!t.ok) return NextResponse.json({ error: t.reason }, { status: t.code });

    const eg = egressClient();
    const active = (await eg.listEgress({ roomName: room, active: true })).filter((e) => e.status < 2);
    if (active.length === 0) return NextResponse.json({ error: '当前没有在录制' }, { status: 404 });
    await Promise.all(active.map((e) => eg.stopEgress(e.egressId)));
    await updateRec(room, (c) => ({ ...c, active: false }));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '停止失败' }, { status: 500 });
  }
}
