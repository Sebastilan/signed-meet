/* Modified for the signed-link meeting edition. */
import { NextRequest, NextResponse } from 'next/server';
import { canonicalRoom, checkTicket } from '@/lib/gate';
import { appendLog } from '@/lib/meet-log';

// 浏览器上报「进会/离会」和每 10 秒一次的质量快照(丝滑性:丢包、延迟、卡顿)。
// 只收数字与昵称,没有有效进场凭证的请求一律拒绝;不记 IP、不记画面声音内容。

const lastSeen = new Map<string, number>(); // sid → 上次质量上报时间,防刷
const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v)) * 100) / 100 : undefined;
const str = (v: unknown, n: number): string => (typeof v === 'string' ? v.slice(0, n) : '');

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 2048) return new NextResponse(null, { status: 413 });
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const room = canonicalRoom(str(b.room, 200));
  if (!checkTicket(room, str(b.k, 200)).ok) return new NextResponse(null, { status: 403 });

  const sid = str(b.sid, 16).replace(/[^0-9a-z]/gi, '');
  if (!sid) return new NextResponse(null, { status: 400 });
  const base = {
    room,
    sid,
    name: str(b.name, 40),
    dev: b.dev === 'mobile' ? 'mobile' : 'desktop',
    br: ['firefox', 'chrome', 'safari', 'edge', 'wechat', 'other'].includes(str(b.br, 10)) ? str(b.br, 10) : 'other',
  };

  if (b.type === 'join' || b.type === 'leave') {
    await appendLog('events', { ...base, type: b.type });
  } else if (b.type === 'quality') {
    const now = Date.now();
    if (now - (lastSeen.get(sid) ?? 0) < 3000) return new NextResponse(null, { status: 429 });
    lastSeen.set(sid, now);
    if (lastSeen.size > 5000) lastSeen.clear();
    const q = ['excellent', 'good', 'poor', 'lost'].includes(str(b.q, 10)) ? str(b.q, 10) : 'unknown';
    await appendLog('quality', {
      ...base,
      q,
      rtt: num(b.rtt, 0, 60000), // 往返延迟 ms
      recvLoss: num(b.recvLoss, 0, 100), // 接收丢包 %(本窗口)
      sendLoss: num(b.sendLoss, 0, 100), // 发送丢包 %
      jitter: num(b.jitter, 0, 60000), // 抖动 ms
      fps: num(b.fps, 0, 240), // 接收视频帧率
      freeze: num(b.freeze, 0, 10000), // 视频卡顿次数(本窗口)
      freezeSec: num(b.freezeSec, 0, 10000), // 卡顿总时长 s
      shareFps: num(b.shareFps, 0, 240), // 屏幕共享接收帧率
      shareFreeze: num(b.shareFreeze, 0, 10000), // 共享画面卡顿次数(静止画面也会计,仅参考)
      shareFreezeSec: num(b.shareFreezeSec, 0, 10000), // 共享卡顿总时长 s
      limit: ['cpu', 'bandwidth', 'other'].includes(str(b.limit, 10)) ? str(b.limit, 10) : undefined, // 本地发送视频受限原因
      conceal: num(b.conceal, 0, 100), // 声音被补偿(断续)占比 %
      dropped: num(b.dropped, 0, 100000), // 丢弃帧数
    });
  } else {
    return new NextResponse(null, { status: 400 });
  }
  return new NextResponse(null, { status: 204 });
}
