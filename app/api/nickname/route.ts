/* Modified for the signed-link meeting edition. */
import { NextRequest, NextResponse } from 'next/server';
import { getNickname, ipFromHeaders, setNickname } from '@/lib/nick-store';

// 按 IP 记住参会人昵称的读写接口。
//
// 主要供客户端在首屏之后补查/上报;首屏的昵称由 page.tsx 在服务端直接读好,
// 避免「先黑一下再出现输入框」。真正读写的逻辑在 lib/nick-store.ts。
//
// 局限:同一 WiFi 多人共用公网 IP 会互相覆盖;换网/重拨号后 IP 变了就记不住。
// 所以前端同时用 localStorage 兜一层:同浏览器优先本地。

export async function GET(req: NextRequest) {
  const ip = ipFromHeaders(req.headers);
  const name = await getNickname(ip);
  return NextResponse.json({ name, ip });
}

export async function POST(req: NextRequest) {
  const ip = ipFromHeaders(req.headers);
  if (!ip) return NextResponse.json({ ok: false, error: '拿不到来源 IP' }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const saved = await setNickname(ip, (body as { name?: unknown }).name);
  if (!saved) return NextResponse.json({ ok: false, error: '昵称无效' }, { status: 400 });
  return NextResponse.json({ ok: true, name: saved });
}
