/* Modified for the signed-link meeting edition. */
// 权限没拿到时的小弹窗:一键打开,打不开按平台给一句指引
'use client';

import * as React from 'react';

// 是不是「拿不到权限」类错误(浏览器拒绝、或非安全上下文)。
export function isPermissionError(e: unknown): boolean {
  const name = (e as { name?: string } | null)?.name ?? '';
  return name === 'NotAllowedError' || name === 'SecurityError';
}

type Perm = 'granted' | 'denied' | 'prompt' | 'unknown';
type Dev = 'mic' | 'cam';

async function queryPerm(dev: Dev): Promise<PermissionStatus | null> {
  try {
    return await navigator.permissions.query({
      name: (dev === 'mic' ? 'microphone' : 'camera') as PermissionName,
    });
  } catch {
    return null; // 老 Safari 等不支持查询
  }
}


function platform() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const wechat = /MicroMessenger/i.test(ua);
  const desktopWechat = /WindowsWechat|MacWechat/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const firefox = /Firefox\//.test(ua) && !/Seamonkey/i.test(ua);
  const os = /Windows/.test(ua) ? 'win' : /Macintosh/.test(ua) ? 'mac' : 'other';
  if (wechat || desktopWechat) return { kind: desktopWechat ? 'wechat-pc' : 'wechat', firefox, os } as const;
  if (ios) return { kind: 'ios', firefox, os } as const;
  if (android) return { kind: 'android', firefox, os } as const;
  return { kind: 'pc', firefox, os } as const;
}

const RETRY_FLAG = 'meet-perm-retried'; // 新开页会继承 sessionStorage,用来判断「已经重试过」

export function MediaPermissionNote(props: {
  video: boolean; // 摄像头要不要一起管
  inRoom?: boolean; // 会内:不能新开一页(会变成同一人进两次)
  onGranted: () => void; // 拿到权限后:进会前重建预览 / 会内重开麦克风摄像头
  onDismiss: () => void;
}) {
  const plat = React.useMemo(platform, []);
  const [perm, setPerm] = React.useState<Record<Dev, Perm>>({ mic: 'unknown', cam: 'unknown' });
  const [blocked, setBlocked] = React.useState(false); // 点了按钮但没弹框就被拒
  const [systemBlocked, setSystemBlocked] = React.useState(false); // 浏览器已允许,系统挡住
  const [copied, setCopied] = React.useState<'' | 'ok' | 'fail'>('');
  const linkRef = React.useRef<HTMLInputElement>(null);
  const onGranted = React.useRef(props.onGranted);
  onGranted.current = props.onGranted;

  const devs: Dev[] = props.video ? ['mic', 'cam'] : ['mic'];

  // 读权限状态,并监听变化:用户在地址栏改成「允许」后自动恢复,不用刷新
  React.useEffect(() => {
    const subs: PermissionStatus[] = [];
    let alive = true;
    Promise.all(devs.map(queryPerm)).then((sts) => {
      if (!alive) return;
      const next = { mic: 'unknown', cam: 'unknown' } as Record<Dev, Perm>;
      sts.forEach((st, i) => {
        const d = devs[i];
        if (!st) return;
        next[d] = st.state as Perm;
        subs.push(st);
        st.onchange = () => {
          setPerm((p) => ({ ...p, [d]: st.state as Perm }));
          if (st.state === 'granted') onGranted.current();
        };
      });
      setPerm(next);
      // 出错时浏览器却标着「已允许」,只能是系统层挡住
      if (devs.every((d) => next[d] === 'granted')) setSystemBlocked(true);
    });
    return () => {
      alive = false;
      subs.forEach((s) => (s.onchange = null));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.video]);

  const missing = devs.filter((d) => perm[d] !== 'granted' || systemBlocked);
  const denied = blocked || devs.some((d) => perm[d] === 'denied');

  const open = async (d: Dev) => {
    const t0 = performance.now();
    try {
      const s = await navigator.mediaDevices.getUserMedia(d === 'mic' ? { audio: true } : { video: true });
      s.getTracks().forEach((t) => t.stop());
      setPerm((p) => ({ ...p, [d]: 'granted' }));
      try {
        sessionStorage.removeItem(RETRY_FLAG);
      } catch {}
      onGranted.current();
    } catch (e) {
      const st = await queryPerm(d);
      if (st) setPerm((p) => ({ ...p, [d]: st.state as Perm }));
      // 不到半秒就被拒 = 浏览器根本没弹框
      if (isPermissionError(e) && performance.now() - t0 < 500) setBlocked(true);
      if (st?.state === 'granted') setSystemBlocked(true);
    }
  };

  const reload = () => window.location.reload();
  // Firefox 默认「阻止」只管当前标签:页面自己 reload 清不掉,用户按 F5 或新开一页才会再问(实测)
  const reopen = () => {
    try {
      sessionStorage.setItem(RETRY_FLAG, '1');
    } catch {}
    window.open(window.location.href, '_blank');
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied('ok');
    } catch {
      setCopied('fail');
      setTimeout(() => {
        linkRef.current?.focus();
        linkRef.current?.select();
      }, 0);
    }
  };

  const names = missing.map((d) => (d === 'mic' ? '麦克风' : '摄像头')).join('和') || '麦克风';
  const title =
    missing.length === 2
      ? '麦克风和摄像头没打开'
      : missing[0] === 'cam'
        ? '摄像头没打开,别人看不到你'
        : '麦克风没打开,别人听不到你';

  // 正文:一句话 + 一个主动作
  let hint: React.ReactNode = null;
  let actions: React.ReactNode = null;
  const firefoxNotRetried =
    plat.firefox && typeof sessionStorage !== 'undefined' && !sessionStorage.getItem(RETRY_FLAG);

  if (systemBlocked) {
    hint =
      plat.os === 'win'
        ? `Windows 设置 → 隐私和安全性 → ${names},打开「允许桌面应用访问」。`
        : plat.os === 'mac'
          ? `系统设置 → 隐私与安全性 → ${names},勾上这个浏览器。`
          : `系统设置里允许这个浏览器使用${names}。`;
    actions = <Btn primary onClick={reload}>改好了,刷新</Btn>;
  } else if (plat.kind === 'wechat' || plat.kind === 'wechat-pc') {
    if (!denied) {
      actions = devs.filter((d) => missing.includes(d)).map((d, i) => (
        <Btn key={d} primary={i === 0} onClick={() => open(d)}>
          打开{d === 'mic' ? '麦克风' : '摄像头'}
        </Btn>
      ));
    } else {
      hint =
        plat.kind === 'wechat-pc'
          ? `微信里开不了${names},点窗口右上角「用默认浏览器打开」。`
          : `微信里开不了${names},点右上角「⋯」→「在浏览器打开」。`;
      actions = (
        <Btn primary onClick={copyLink}>
          {copied === 'ok' ? '已复制,去浏览器粘贴' : '复制链接'}
        </Btn>
      );
    }
  } else if (!denied) {
    // 只是关掉了授权框:点一下就会再弹(实测 Chrome / Firefox)
    actions = devs.filter((d) => missing.includes(d)).map((d, i) => (
      <Btn key={d} primary={i === 0} onClick={() => open(d)}>
        打开{d === 'mic' ? '麦克风' : '摄像头'}
      </Btn>
    ));
  } else if (firefoxNotRetried) {
    if (props.inRoom) {
      hint = '按 F5 刷新页面,浏览器会重新询问。';
      actions = null;
    } else {
      actions = <Btn primary onClick={reopen}>新开一页重试</Btn>;
    }
  } else {
    hint =
      plat.kind === 'ios'
        ? `点地址栏左边的图标 → 网站设置 → ${names}选「允许」。`
        : plat.kind === 'android'
          ? `点地址栏左边的图标 → 权限 → 打开${names}。`
          : plat.firefox
            ? `点地址栏里划线的${names}图标,去掉「已阻止」。`
            : `点地址栏左边的图标,打开${names}的开关。`;
    // Chrome 实测刷新/新标签/重开都没用,只能改设置
    actions = <Btn primary onClick={reload}>改好了,刷新</Btn>;
  }

  return (
    <div style={backdrop}>
      <div role="alertdialog" aria-label={title} style={card}>
        <button type="button" aria-label="关闭" onClick={props.onDismiss} style={closeBtn}>
          ×
        </button>
        <div style={{ fontSize: 17, fontWeight: 600, paddingRight: 24 }}>{title}</div>
        {hint && <div style={{ marginTop: 8, fontSize: 14, color: '#c3c8d0', lineHeight: 1.6 }}>{hint}</div>}
        {copied === 'fail' && (
          <input
            ref={linkRef}
            readOnly
            value={typeof window === 'undefined' ? '' : window.location.href}
            style={{ marginTop: 10, width: '100%', padding: 8, fontSize: 13, boxSizing: 'border-box' }}
          />
        )}
        {actions && <div style={{ marginTop: 16, display: 'flex', gap: 10, flexDirection: 'column' }}>{actions}</div>}
      </div>
    </div>
  );
}

function Btn(props: { primary?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      style={{
        padding: '11px 16px',
        borderRadius: 10,
        border: props.primary ? 'none' : '1px solid #4a5160',
        background: props.primary ? '#1f6feb' : 'transparent',
        color: '#fff',
        fontSize: 16,
        fontWeight: props.primary ? 600 : 400,
        cursor: 'pointer',
        width: '100%',
      }}
    >
      {props.children}
    </button>
  );
}

const backdrop: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 10000,
  background: 'rgba(0,0,0,0.45)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
};
const card: React.CSSProperties = {
  position: 'relative',
  width: 'min(100%, 340px)',
  background: '#1f2329',
  border: '1px solid #343a44',
  borderRadius: 14,
  padding: '20px 20px 18px',
  color: '#e8eaed',
  boxShadow: '0 10px 40px rgba(0,0,0,0.5)',
};
const closeBtn: React.CSSProperties = {
  position: 'absolute',
  top: 8,
  right: 10,
  width: 32,
  height: 32,
  border: 'none',
  background: 'transparent',
  color: '#9aa0a6',
  fontSize: 22,
  cursor: 'pointer',
};
