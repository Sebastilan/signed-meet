/* Modified for the signed-link meeting edition. */
'use client';

// 浏览器端上报:进会/离会 + 每 10 秒一次的质量快照(丢包、往返延迟、抖动、帧率、卡顿)。
// 只发数字与昵称,不碰画面和声音内容。接口见 app/api/telemetry/route.ts。
import * as React from 'react';
import { RoomEvent, Track } from 'livekit-client';
import type { Room } from 'livekit-client';

const PERIOD_MS = 10_000;

function device(): { dev: 'mobile' | 'desktop'; br: string } {
  const ua = navigator.userAgent;
  const dev = /Mobi|Android|iPhone|iPad/i.test(ua) ? 'mobile' : 'desktop';
  const br = /MicroMessenger/i.test(ua)
    ? 'wechat'
    : /Edg\//.test(ua)
      ? 'edge'
      : /Firefox\//.test(ua)
        ? 'firefox'
        : /Chrome\//.test(ua)
          ? 'chrome'
          : /Safari\//.test(ua)
            ? 'safari'
            : 'other';
  return { dev, br };
}

type Num = Record<string, number>;

export function useTelemetry(room: Room, roomName: string) {
  React.useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('k');
    if (!k) return;
    const sid = Math.random().toString(36).slice(2, 10);
    const env = device();
    let joined = false;
    let left = false;
    const prev = new Map<string, Num>(); // 累计值上次读数,用来算本窗口增量

    const send = (body: Record<string, unknown>, beacon = false) => {
      const payload = JSON.stringify({
        room: roomName,
        k,
        sid,
        name: room.localParticipant?.name || room.localParticipant?.identity || '',
        ...env,
        ...body,
      });
      try {
        if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/telemetry', payload);
        else
          void fetch('/api/telemetry', {
            method: 'POST',
            body: payload,
            keepalive: true,
            headers: { 'content-type': 'text/plain' },
          }).catch(() => {});
      } catch {
        // 上报失败不影响开会
      }
    };

    const delta = (key: string, cur: Num): Num => {
      const p = prev.get(key);
      prev.set(key, cur);
      if (!p) return {};
      const d: Num = {};
      for (const f of Object.keys(cur)) d[f] = Math.max(0, (cur[f] ?? 0) - (p[f] ?? 0));
      return d;
    };

    const sample = async () => {
      let rtt = 0;
      let inLost = 0, inRecv = 0, outLossSum = 0, outLossN = 0;
      let jitter = 0, fpsSum = 0, fpsN = 0, freeze = 0, freezeSec = 0, dropped = 0;
      let shFpsSum = 0, shFpsN = 0, shFreeze = 0, shFreezeSec = 0;
      let limitRank = 0; // 发送端受限:1 other 2 bandwidth 3 cpu
      let concealed = 0, samples = 0;
      const pubs = [
        ...Array.from(room.localParticipant.trackPublications.values()),
        ...Array.from(room.remoteParticipants.values()).flatMap((p) =>
          Array.from(p.trackPublications.values()),
        ),
      ];
      const tracks = pubs
        .map((p) => ({ t: p.track, muted: p.isMuted, share: p.source === Track.Source.ScreenShare }))
        .filter((x): x is { t: NonNullable<typeof x.t>; muted: boolean; share: boolean } => !!x.t && 'getRTCStatsReport' in x.t);

      for (const { t, muted, share } of tracks) {
        const rep = await (t as unknown as { getRTCStatsReport(): Promise<RTCStatsReport | undefined> })
          .getRTCStatsReport()
          .catch(() => undefined);
        rep?.forEach((s: Record<string, unknown> & { type: string; id: string }) => {
          const id = `${(t as { sid?: string }).sid ?? ''}:${s.id}`;
          if (s.type === 'candidate-pair' && (s.nominated || s.state === 'succeeded')) {
            rtt = Math.max(rtt, ((s.currentRoundTripTime as number) || 0) * 1000);
          } else if (s.type === 'remote-inbound-rtp') {
            outLossSum += ((s.fractionLost as number) || 0) * 100;
            outLossN++;
            rtt = Math.max(rtt, ((s.roundTripTime as number) || 0) * 1000);
          } else if (s.type === 'inbound-rtp') {
            const d = delta(id, {
              lost: (s.packetsLost as number) || 0,
              recv: (s.packetsReceived as number) || 0,
              frz: (s.freezeCount as number) || 0,
              frzS: (s.totalFreezesDuration as number) || 0,
              drop: (s.framesDropped as number) || 0,
              conc: Math.max(0, ((s.concealedSamples as number) || 0) - ((s.silentConcealedSamples as number) || 0)),
              samp: (s.totalSamplesReceived as number) || 0,
            });
            inLost += d.lost ?? 0;
            inRecv += d.recv ?? 0;
            dropped += d.drop ?? 0;
            // 闭麦远端:服务端停转发,接收端一直补声,不算断续
            if (!(s.kind === 'audio' && muted)) {
              concealed += d.conc ?? 0;
              samples += d.samp ?? 0;
            }
            jitter = Math.max(jitter, ((s.jitter as number) || 0) * 1000);
            if (share) {
              shFreeze += d.frz ?? 0;
              shFreezeSec += d.frzS ?? 0;
              if (s.kind === 'video' && typeof s.framesPerSecond === 'number') {
                shFpsSum += s.framesPerSecond;
                shFpsN++;
              }
            } else {
              freeze += d.frz ?? 0;
              freezeSec += d.frzS ?? 0;
              if (s.kind === 'video' && typeof s.framesPerSecond === 'number') {
                fpsSum += s.framesPerSecond;
                fpsN++;
              }
            }
          } else if (s.type === 'outbound-rtp' && s.kind === 'video') {
            const r = { cpu: 3, bandwidth: 2, other: 1 }[s.qualityLimitationReason as string] ?? 0;
            limitRank = Math.max(limitRank, r);
          }
        });
      }
      const r1 = (v: number) => Math.round(v * 10) / 10;
      send({
        type: 'quality',
        q: room.localParticipant.connectionQuality,
        rtt: rtt ? r1(rtt) : undefined,
        recvLoss: inLost + inRecv > 0 ? r1((inLost / (inLost + inRecv)) * 100) : undefined,
        sendLoss: outLossN ? r1(outLossSum / outLossN) : undefined,
        jitter: jitter ? r1(jitter) : undefined,
        fps: fpsN ? r1(fpsSum / fpsN) : undefined,
        freeze,
        freezeSec: r1(freezeSec),
        shareFps: shFpsN ? r1(shFpsSum / shFpsN) : undefined,
        shareFreeze: shFreeze,
        shareFreezeSec: r1(shFreezeSec),
        limit: limitRank ? ['', 'other', 'bandwidth', 'cpu'][limitRank] : undefined,
        conceal: samples > 0 ? r1((concealed / samples) * 100) : undefined,
        dropped,
      });
    };

    const onJoin = () => {
      if (joined) return;
      joined = true;
      send({ type: 'join' });
    };
    const onLeave = (beacon = false) => {
      if (!joined || left) return;
      left = true;
      send({ type: 'leave' }, beacon);
    };
    const onDisc = () => onLeave(false);
    const onHide = () => onLeave(true);

    if (room.state === 'connected') onJoin();
    room.on(RoomEvent.Connected, onJoin);
    room.on(RoomEvent.Disconnected, onDisc);
    window.addEventListener('pagehide', onHide);
    const timer = window.setInterval(() => {
      if (room.state === 'connected') void sample();
    }, PERIOD_MS);

    return () => {
      window.clearInterval(timer);
      room.off(RoomEvent.Connected, onJoin);
      room.off(RoomEvent.Disconnected, onDisc);
      window.removeEventListener('pagehide', onHide);
      onLeave(true);
    };
  }, [room, roomName]);
}
