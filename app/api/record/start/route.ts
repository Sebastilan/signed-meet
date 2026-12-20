/* Modified for the signed-link meeting edition. */
// 开始录制:验票后起房间合成 egress,写状态文件与房间 metadata
import { EncodedFileOutput, EncodingOptions, VideoCodec, AudioCodec } from 'livekit-server-sdk';
import { NextRequest, NextResponse } from 'next/server';
import { canonicalRoom, checkTicket } from '@/lib/gate';
import { egressClient, updateRec } from '@/lib/rec-room';
import { newId, ossKey, recPath, REC_OUT, REC_TTL, writeRec, listRecs } from '@/lib/rec-store';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const room = canonicalRoom(String(body.room ?? ''));
    if (!room) return NextResponse.json({ error: '缺少房间名' }, { status: 400 });
    const t = checkTicket(room, body.k);
    if (!t.ok) return NextResponse.json({ error: t.reason }, { status: t.code });

    if (!process.env.MEET_STORAGE_BIN || !process.env.LIVEKIT_API_URL)
      return NextResponse.json({ error: '未配置录制服务' }, { status: 503 });
    const eg = egressClient();
    const active = (await eg.listEgress({ roomName: room, active: true })).filter((e) => e.status < 2);
    if (active.length > 0) {
      const cur = (await listRecs()).find((s) => s.room === room && s.status === 'recording');
      return NextResponse.json(
        { error: '这个会议已经在录制了', path: cur ? recPath(cur.id, cur.exp) : undefined },
        { status: 409 },
      );
    }

    const id = newId();
    const startedAt = Math.floor(Date.now() / 1000);
    const exp = startedAt + REC_TTL;
    const info = await eg.startRoomCompositeEgress(
      room,
      { file: new EncodedFileOutput({ filepath: `${REC_OUT}/${id}.mp4` }) },
      {
        layout: 'speaker',
        encodingOptions: new EncodingOptions({
          width: 1920,
          height: 1080,
          framerate: 30,
          videoBitrate: 2000,
          audioBitrate: 128,
          videoCodec: VideoCodec.H264_MAIN,
          audioCodec: AudioCodec.AAC,
        }),
      },
    );
    await writeRec({ id, room, egressId: info.egressId, key: ossKey(room, id), startedAt, exp, status: 'recording' });
    const path = recPath(id, exp);
    await updateRec(room, (c) => ({ active: true, links: [...c.links, { id, path, at: startedAt }] }));
    return NextResponse.json({ path });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '开录失败' }, { status: 500 });
  }
}
