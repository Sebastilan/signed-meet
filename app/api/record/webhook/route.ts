/* Modified for the signed-link meeting edition. */
// egress 回调:录完后上传 OSS,房间 rec.active 置 false,顺带清过期
import { EgressStatus, WebhookReceiver } from 'livekit-server-sdk';
import { NextRequest, NextResponse } from 'next/server';
import { sweep, uploadRec } from '@/lib/rec-oss';
import { updateRec } from '@/lib/rec-room';
import { listRecs, readRec, writeRec } from '@/lib/rec-store';

export async function POST(req: NextRequest) {
  const receiver = new WebhookReceiver(process.env.LIVEKIT_API_KEY!, process.env.LIVEKIT_API_SECRET!);
  let ev;
  try {
    ev = await receiver.receive(await req.text(), req.headers.get('authorization') ?? undefined);
  } catch {
    return new NextResponse('bad signature', { status: 401 });
  }
  try {
    if (ev.event === 'egress_ended' && ev.egressInfo) {
      const info = ev.egressInfo;
      const s = (await listRecs()).find((x) => x.egressId === info.egressId);
      if (s) {
        if (info.status === EgressStatus.EGRESS_COMPLETE) {
          void uploadRec(s.id);
        } else {
          const cur = (await readRec(s.id)) ?? s;
          cur.status = 'failed';
          cur.error = `录制未完成(egress 状态 ${EgressStatus[info.status] ?? info.status})`;
          await writeRec(cur);
        }
        await updateRec(s.room, (c) => ({ ...c, active: false })).catch(() => {});
      }
    }
    void sweep();
  } catch (e) {
    console.error('record webhook', e);
  }
  return NextResponse.json({ ok: true });
}
