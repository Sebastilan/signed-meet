/* Modified for the signed-link meeting edition. */
// lib/PreJoinMicMeter.tsx — pre-join 阶段独立的麦克风音量条
// 用 Web Audio API 直接读 getUserMedia，不依赖 LiveKit（pre-join 还没连）
'use client';

import * as React from 'react';
import styles from '../styles/PreJoinMicMeter.module.css';

const BANDS = 5;

export function PreJoinMicMeter() {
  const [bands, setBands] = React.useState<number[]>(() => new Array(BANDS).fill(0));
  const [state, setState] = React.useState<'loading' | 'ok' | 'denied'>('loading');

  React.useEffect(() => {
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let raf = 0;
    let canceled = false;

    // 不自己弹授权框:等 PreJoin 那次合并请求拿到权限再取。
    // 否则一进页就连弹两三个框,用户关满 3 次 Chrome 会自动屏蔽(p6 实测)。
    let perm: PermissionStatus | null = null;
    const waitGranted = async () => {
      try {
        perm = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      } catch {
        return; // 不支持查询就直接取
      }
      if (perm.state === 'granted') return;
      if (perm.state === 'denied' && !canceled) setState('denied');
      await new Promise<void>((resolve) => {
        perm!.onchange = () => {
          if (perm!.state === 'granted') resolve();
          else if (perm!.state === 'denied' && !canceled) setState('denied');
        };
      });
    };

    (async () => {
      try {
        await waitGranted();
        if (canceled) return;
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (canceled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const AC = (window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
        audioCtx = new AC();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.6;
        source.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        setState('ok');

        const tick = () => {
          analyser.getByteFrequencyData(buf);
          const bandSize = Math.floor(buf.length / BANDS);
          const next: number[] = [];
          for (let i = 0; i < BANDS; i++) {
            let sum = 0;
            for (let j = 0; j < bandSize; j++) sum += buf[i * bandSize + j];
            next.push(sum / bandSize / 255);
          }
          setBands(next);
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        if (!canceled) setState('denied');
      }
    })();

    return () => {
      canceled = true;
      if (perm) perm.onchange = null;
      if (raf) cancelAnimationFrame(raf);
      audioCtx?.close().catch(() => undefined);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const label =
    state === 'loading' ? '检测麦克风…' : state === 'denied' ? '🔇 麦克风未授权' : '🎤 试着说一句';

  return (
    <div className={styles.meter} data-state={state}>
      <span className={styles.label}>{label}</span>
      <div className={styles.bars}>
        {Array.from({ length: BANDS }).map((_, i) => {
          const v = bands[i] ?? 0;
          return (
            <div
              key={i}
              className={styles.bar}
              style={{
                height: `${4 + Math.min(1, v * 2.5) * 22}px`,
                opacity: state === 'denied' ? 0.3 : 0.4 + Math.min(1, v * 2) * 0.6,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
