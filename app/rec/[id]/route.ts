/* Modified for the signed-link meeting edition. */
// 录像下载链接:验签后按状态跳转 OSS 限时链接或显示说明页
import { NextRequest, NextResponse } from 'next/server';
import { reconcile, signRec } from '@/lib/rec-oss';
import { readRec, verifyRecKey } from '@/lib/rec-store';

const page = (title: string, body: string, status = 200, refresh = false) =>
  new NextResponse(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${
      refresh ? '<meta http-equiv="refresh" content="30">' : ''
    }<title>${title}</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f1115;color:#e8eaed;font-family:-apple-system,'PingFang SC','Microsoft YaHei',system-ui,sans-serif"><div style="max-width:420px;padding:24px;text-align:center"><h1 style="font-size:20px">${title}</h1><p style="font-size:15px;line-height:1.7;color:#a8adb8">${body}</p></div></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const exp = verifyRecKey(id, req.nextUrl.searchParams.get('k'));
  if (exp === null) return page('链接对不上', '这个录像链接不完整或被改过。', 403);
  const when = new Date(exp * 1000).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
  if (Math.floor(Date.now() / 1000) > exp) return page('录像已失效', `已于 ${when} 失效。`, 410);
  const s = await readRec(id);
  if (!s) return page('找不到这个录像', '它可能已被清理。', 404);
  void reconcile(s);
  switch (s.status) {
    case 'ready': {
      const url = await signRec(s.key);
      if (!url) return page('暂时取不到录像', '请稍后刷新重试。', 502);
      return NextResponse.redirect(url, 302);
    }
    case 'recording':
      return page('会议结束后生效', '录制还在进行,会议结束后这个链接才能下载。');
    case 'uploading':
      return page('录像处理中', '稍后刷新(页面每 30 秒自动刷新)。', 200, true);
    default:
      return page('录像失败', `这场录像没有成功:${(s.error ?? '未知原因').replace(/[<>&]/g, '')}`, 500);
  }
}
