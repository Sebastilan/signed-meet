/* Modified for the signed-link meeting edition. */
import crypto from 'crypto';

const SIGN_SECRET = process.env.MEET_SIGN_SECRET ?? '';

export type GateResult = { ok: true } | { ok: false; reason: string; code: number };

/**
 * 校验链接上的进场凭证 k=<到期时间戳>.<签名>。
 * 签名绑定房间名,所以改 URL 换房间一律无效。
 *
 * 2026-10-20 定死格式:exp 用 36 进制、签名取 base64url 前 16 位。
 * 早期(10-19)签的是 十进制 exp + 完整 22 位签名,与本实现不兼容——那批老链接
 * 打开必报「这个链接对不上」,只能重新签发。若将来再改格式,必须两版并存一段时间,
 * 否则已发到群里的链接会集体失效。实测 10-20:老格式 22 位 vs 现 16 位,前 16 位并不相同。
 */
export function canonicalRoom(room: string): string {
  // Next 的路由参数有时给的是未解码的百分号串,统一还原一次再比对
  let r = room;
  for (let i = 0; i < 2 && /%[0-9A-Fa-f]{2}/.test(r); i++) {
    try {
      const decoded = decodeURIComponent(r);
      if (decoded === r) break;
      r = decoded;
    } catch {
      break;
    }
  }
  return r;
}

export function checkTicket(roomRaw: string, k: string | null | undefined): GateResult {
  const room = canonicalRoom(roomRaw);
  if (!SIGN_SECRET) return { ok: false, reason: '服务端未配置签名密钥', code: 500 };
  if (!k) return { ok: false, reason: '这个链接不完整,缺少进场凭证。请让发起人重新发一条。', code: 403 };
  const dot = k.lastIndexOf('.');
  if (dot <= 0) return { ok: false, reason: '链接已损坏,请让发起人重新发一条。', code: 403 };
  const expStr = k.slice(0, dot);
  const sig = k.slice(dot + 1);

  // 两代签名并存(2026-10-20):早期链接是「十进制 exp + 完整 base64url 签名」,
  // 现在是「36 进制 exp + 前 16 位签名」。只认新格式会让已经发到群里、还没到期的老链接
  // 集体报「被改过」,所以老格式继续认。安全性不变:两种都是同一密钥的 HMAC,
  // 编码方式不承担安全职责,最终以签名是否匹配为准。
  const matchSig = (exp: number, len: number): boolean => {
    const expect = crypto
      .createHmac('sha256', SIGN_SECRET)
      .update(`${room}|${exp}`)
      .digest('base64url')
      .replace(/=+$/, '')
      .slice(0, len);
    const got = Buffer.from(sig);
    const want = Buffer.from(expect);
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  };

  let exp = NaN;
  if (/^[0-9a-z]+$/.test(expStr) && matchSig(parseInt(expStr, 36), 16)) {
    exp = parseInt(expStr, 36); // 现行格式
  } else if (/^[0-9]+$/.test(expStr) && matchSig(parseInt(expStr, 10), 22)) {
    exp = parseInt(expStr, 10); // 早期格式
  }
  if (!Number.isFinite(exp) || exp <= 0) {
    return { ok: false, reason: '这个链接对不上,可能是被改过。请让发起人重新发一条。', code: 403 };
  }
  const now = Math.floor(Date.now() / 1000);
  if (now > exp) {
    const when = new Date(exp * 1000).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
    return { ok: false, reason: `这个会议链接已在 ${when} 失效。想再开一次,让发起人重新发一条。`, code: 403 };
  }
  return { ok: true };
}
