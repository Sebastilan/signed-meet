/* Modified for the signed-link meeting edition. */
export function encodePassphrase(passphrase: string) {
  return encodeURIComponent(passphrase);
}

export function decodePassphrase(base64String: string) {
  return decodeURIComponent(base64String);
}

export function generateRoomId(): string {
  return `${randomString(4)}-${randomString(4)}`;
}

export function randomString(length: number): string {
  let result = '';
  const characters = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const charactersLength = characters.length;
  for (let i = 0; i < length; i++) {
    result += characters.charAt(Math.floor(Math.random() * charactersLength));
  }
  return result;
}

// 中文随机昵称：意象词 × 动物名（如 "晨雾的麋鹿"）。
const NICKNAME_ADJECTIVES = [
  '晨雾', '暮色', '月光', '清风', '细雨', '远山', '微光', '浅夏',
  '初雪', '霜叶', '星河', '云隙', '潮汐', '林间', '荒野', '夜航',
];
const NICKNAME_NOUNS = [
  '麋鹿', '狐狸', '山雀', '海豹', '游隼', '水獭', '云豹', '雪兔',
  '萤火', '蜻蜓', '信天翁', '蝴蝶', '小熊', '老虎', '羚羊', '鲸鱼',
];

export function generateNickname(): string {
  const adj = NICKNAME_ADJECTIVES[Math.floor(Math.random() * NICKNAME_ADJECTIVES.length)];
  const noun = NICKNAME_NOUNS[Math.floor(Math.random() * NICKNAME_NOUNS.length)];
  return `${adj}的${noun}`;
}

// 判断是不是旧版自动生成的随机昵称（形如「晨雾的麋鹿」= 意象词 + 的 + 动物）。
// 旧版会把这种名字存进本地，升级后必须认出来并丢掉，否则用户一进来又被填了随机名。
export function isGeneratedNickname(name: string): boolean {
  const n = name.trim();
  if (!n) return false;
  const m = /^(.+)的(.+)$/.exec(n);
  if (!m) return false;
  return (
    (NICKNAME_ADJECTIVES as string[]).includes(m[1]) &&
    (NICKNAME_NOUNS as string[]).includes(m[2])
  );
}

// 取本浏览器记下的昵称。没记过就返回空串——不再随机生成，改为让用户自己填。
// 2026-10-20 改：以前自动生成「晨雾的麋鹿」，参会人不知道自己叫什么，对方也认不出。
//           旧版存下的随机名一并清掉（用户自己填的真名会保留）。
export function getRememberedNickname(): string {
  if (typeof window === 'undefined') return '';
  const KEY = 'meet:nickname';
  const saved = window.localStorage.getItem(KEY) ?? '';
  if (saved && isGeneratedNickname(saved)) {
    window.localStorage.removeItem(KEY);
    return '';
  }
  return saved;
}

export function saveNickname(n: string): void {
  if (typeof window === 'undefined' || !n) return;
  window.localStorage.setItem('meet:nickname', n);
}

export function isLowPowerDevice() {
  return navigator.hardwareConcurrency < 6;
}

export function isMeetStaging() {
  return new URL(location.origin).host === 'meet.staging.livekit.io';
}
