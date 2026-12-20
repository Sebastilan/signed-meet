/* Modified for the signed-link meeting edition. */
'use client';

import React from 'react';
import { decodePassphrase, getRememberedNickname, saveNickname } from '@/lib/client-utils';
import { DebugMode } from '@/lib/Debug';
import { MicMeter } from '@/lib/MicMeter';
import { MediaPermissionNote, isPermissionError } from '@/lib/MediaPermissionNote';
import { PreJoinMicMeter } from '@/lib/PreJoinMicMeter';
import { KeyboardShortcuts } from '@/lib/KeyboardShortcuts';
import { RecordPanel, RecLink } from '@/lib/RecordPanel';
import { SettingsMenu } from '@/lib/SettingsMenu';
import { MeetLayout } from '@/lib/MeetLayout';
import { useTelemetry } from '@/lib/useTelemetry';
import { ZhTranslate } from '@/lib/ZhTranslate';
import { ConnectionDetails } from '@/lib/types';
import {
  formatChatMessageLinks,
  LocalUserChoices,
  PreJoin,
  RoomContext,
} from '@livekit/components-react';
import {
  ExternalE2EEKeyProvider,
  RoomOptions,
  VideoCodec,
  VideoPresets,
  Room,
  DeviceUnsupportedError,
  RoomConnectOptions,
  RoomEvent,
  Track,
  TrackPublishDefaults,
  VideoCaptureOptions,
} from 'livekit-client';
import { useSetupE2EE } from '@/lib/useSetupE2EE';
import { useLowCPUOptimizer } from '@/lib/usePerfomanceOptimiser';
import { applyScreenShareDefaults } from '@/lib/screenShareDefaults';

const CONN_DETAILS_ENDPOINT =
  process.env.NEXT_PUBLIC_CONN_DETAILS_ENDPOINT ?? '/api/connection-details';
const SHOW_SETTINGS_MENU = process.env.NEXT_PUBLIC_SHOW_SETTINGS_MENU == 'true';

export function PageClientImpl(props: {
  roomName: string;
  region?: string;
  hq: boolean;
  codec: VideoCodec;
  singlePeerConnection: boolean;
  ticket?: string;
  /** 服务端已按 IP 查到的昵称,首屏直接用,省掉一次等待。 */
  initialName?: string;
}) {
  // 屏幕共享默认约束(只选窗口、排除会议自己这个标签页)。必须在用户点「共享屏幕」之前挂上。
  React.useEffect(() => {
    applyScreenShareDefaults();
  }, []);

  const [preJoinChoices, setPreJoinChoices] = React.useState<LocalUserChoices | undefined>(
    undefined,
  );
  // 昵称:先看本浏览器记的,再按 IP 问服务端,都没有就留空让用户自己填。
  // 不再自动生成随机名字——参会人得知道自己叫什么,对方也才认得出是谁。
  // 昵称来源,优先级:本浏览器记的(最准) > 服务端按 IP 查到的 > 空(让用户自己填)。
  // initialName 由 page.tsx 在服务端读好传进来,所以首屏就有值,不需要先黑一下再出现输入框。
  const initialName = props.initialName ?? '';
  const [rememberedName] = React.useState<string>(() => {
    const local = getRememberedNickname();
    return local || initialName;
  });

  // 权限弹窗里授权成功后要重建 PreJoin 重新取设备;重建时带回用户已填的昵称、摄像头开关
  const lastChoices = React.useRef<LocalUserChoices | null>(null);
  const [preJoinKey, setPreJoinKey] = React.useState(0);
  const preJoinDefaults = React.useMemo(
    () => ({
      username: lastChoices.current?.username ?? rememberedName,
      videoEnabled: lastChoices.current?.videoEnabled ?? true,
      audioEnabled: true,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rememberedName, preJoinKey],
  );

  // 昵称校验:只做判断,绝不在这里弹窗、不在这里动副作用。
  // PreJoin 在 useEffect 里每次状态变化都会调用它(不是只在点「进入会议」时),
  // 早先在这里 alert 会一进页面就弹「请填昵称」——就是那个莫名的黑屏弹窗。
  // 必填提示挪到 handlePreJoinSubmit(真正点击时才提示)。
  const handleValidate = React.useCallback((values: LocalUserChoices) => {
    lastChoices.current = values;
    return (values.username ?? '').trim().length > 0;
  }, []);
  const [connectionDetails, setConnectionDetails] = React.useState<ConnectionDetails | undefined>(
    undefined,
  );

  const handlePreJoinSubmit = React.useCallback(async (values: LocalUserChoices) => {
    const name = (values.username ?? '').trim();
    if (!name) {
      alert('请先填一个昵称,对方才知道是谁在说话。');
      return;
    }
    setPreJoinChoices({ ...values, username: name });
    saveNickname(name);
    // 按 IP 也记一份:换浏览器、清缓存后同一网络再来,还能自动带出
    fetch('/api/nickname', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }).catch(() => {});
    const url = new URL(CONN_DETAILS_ENDPOINT, window.location.origin);
    url.searchParams.append('roomName', props.roomName);
    url.searchParams.append('participantName', values.username);
    if (props.ticket) {
      url.searchParams.append('k', props.ticket);
    }
    if (props.region) {
      url.searchParams.append('region', props.region);
    }
    const connectionDetailsResp = await fetch(url.toString());
    const connectionDetailsData = await connectionDetailsResp.json();
    if (!connectionDetailsResp.ok) {
      alert(connectionDetailsData?.error ?? '进不了这个会议,请让发起人重新发一条链接。');
      return;
    }
    setConnectionDetails(connectionDetailsData);
  }, []);
  const [preJoinDenied, setPreJoinDenied] = React.useState(false);
  const handlePreJoinError = React.useCallback((e: any) => {
    console.error(e);
    if (isPermissionError(e)) setPreJoinDenied(true);
  }, []);

  return (
    <main data-lk-theme="default" style={{ height: '100%' }}>
      {preJoinDenied && connectionDetails === undefined && (
        <MediaPermissionNote
          video={lastChoices.current?.videoEnabled ?? true}
          onGranted={() => {
            setPreJoinDenied(false);
            setPreJoinKey((k) => k + 1);
          }}
          onDismiss={() => setPreJoinDenied(false)}
        />
      )}
      {connectionDetails === undefined || preJoinChoices === undefined ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            height: '100%',
            overflowY: 'auto',
            padding: '24px 16px',
          }}
        >
          {/* 居中用 margin:auto 而不是 justifyContent:center:屏幕矮时内容从顶部开始、可滚动,不被裁掉 */}
          <div style={{ margin: 'auto 0', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {/* persistUserChoices=false 是必须的——组件自带存储会把用户名存进 lk-user-choices,
              加载时覆盖我们传的 defaults,导致旧版生成的随机名(如「远山的蜻蜓」)一直被填回来。 */}
          <>
          <PreJoinMicMeter key={`m${preJoinKey}`} />
          <PreJoin
            key={preJoinKey}
            defaults={preJoinDefaults}
            onSubmit={handlePreJoinSubmit}
            onValidate={handleValidate}
            onError={handlePreJoinError}
            persistUserChoices={false}
            joinLabel="进入会议"
            micLabel="麦克风"
            camLabel="摄像头"
            userLabel="您的昵称"
          />
          </>
          </div>
        </div>
      ) : (
        <VideoConferenceComponent
          connectionDetails={connectionDetails}
          userChoices={preJoinChoices}
          ticket={props.ticket}
          options={{
            codec: props.codec,
            hq: props.hq,
            singlePeerConnection: props.singlePeerConnection,
          }}
        />
      )}
    </main>
  );
}

function VideoConferenceComponent(props: {
  ticket?: string;
  userChoices: LocalUserChoices;
  connectionDetails: ConnectionDetails;
  options: {
    hq: boolean;
    codec: VideoCodec;
    singlePeerConnection: boolean;
  };
}) {
  const keyProvider = new ExternalE2EEKeyProvider();
  const { worker, e2eePassphrase } = useSetupE2EE();
  const e2eeEnabled = !!(e2eePassphrase && worker);

  const [e2eeSetupComplete, setE2eeSetupComplete] = React.useState(false);

  const roomOptions = React.useMemo((): RoomOptions => {
    let videoCodec: VideoCodec | undefined = props.options.codec ? props.options.codec : 'vp9';
    if (e2eeEnabled && (videoCodec === 'av1' || videoCodec === 'vp9')) {
      videoCodec = undefined;
    }
    const videoCaptureDefaults: VideoCaptureOptions = {
      deviceId: props.userChoices.videoDeviceId ?? undefined,
      resolution: props.options.hq ? VideoPresets.h2160 : VideoPresets.h720,
    };
    const publishDefaults: TrackPublishDefaults = {
      dtx: false,
      videoSimulcastLayers: props.options.hq
        ? [VideoPresets.h1080, VideoPresets.h720]
        : [VideoPresets.h540, VideoPresets.h216],
      // VP9 下 livekit 对屏幕共享强制单层 L1T3(时间分层)+ contentHint=motion,
      // screenShareSimulcastLayers 只对 VP8 备用编码生效,并不是「开三层」。
      // 码率上限 3Mbps:11-11 探针(1080p 文字页,收端 1920 窗口)静态/翻页画质各档 PSNR 约 57dB 无差别,
      // 滚动时码率顶满上限,收端帧率 1.5M=4fps、3M=12fps、5M=14fps,故取 3M。VP8 静态更差(49dB),保留 VP9。
      screenShareEncoding: { maxBitrate: 3_000_000, maxFramerate: 15 },
      screenShareSimulcastLayers: [VideoPresets.h720, VideoPresets.h360],
      red: !e2eeEnabled,
      videoCodec,
    };
    return {
      videoCaptureDefaults: videoCaptureDefaults,
      publishDefaults: publishDefaults,
      audioCaptureDefaults: {
        deviceId: props.userChoices.audioDeviceId ?? undefined,
      },
      adaptiveStream: true,
      dynacast: true,
      e2ee: keyProvider && worker && e2eeEnabled ? { keyProvider, worker } : undefined,
      singlePeerConnection: props.options.singlePeerConnection,
    };
  }, [props.userChoices, props.options.hq, props.options.codec]);

  const room = React.useMemo(() => new Room(roomOptions), []);

  React.useEffect(() => {
    if (e2eeEnabled) {
      keyProvider
        .setKey(decodePassphrase(e2eePassphrase))
        .then(() => {
          room.setE2EEEnabled(true).catch((e) => {
            if (e instanceof DeviceUnsupportedError) {
              alert(
                `这个会议启用了端到端加密,但您的浏览器不支持。请升级到最新版后重试。`,
              );
              console.error(e);
            } else {
              throw e;
            }
          });
        })
        .then(() => setE2eeSetupComplete(true));
    } else {
      setE2eeSetupComplete(true);
    }
  }, [e2eeEnabled, room, e2eePassphrase]);

  const connectOptions = React.useMemo((): RoomConnectOptions => {
    return {
      autoSubscribe: true,
    };
  }, []);

  React.useEffect(() => {
    room.on(RoomEvent.Disconnected, handleOnLeave);
    room.on(RoomEvent.EncryptionError, handleEncryptionError);
    room.on(RoomEvent.MediaDevicesError, handleError);

    if (e2eeSetupComplete) {
      room
        .connect(
          props.connectionDetails.serverUrl,
          props.connectionDetails.participantToken,
          connectOptions,
        )
        .catch((error) => {
          handleError(error);
        });
      if (props.userChoices.videoEnabled) {
        room.localParticipant.setCameraEnabled(true).catch((error) => {
          handleError(error);
        });
      }
      if (props.userChoices.audioEnabled) {
        room.localParticipant.setMicrophoneEnabled(true).catch((error) => {
          handleError(error);
        });
      }
    }
    return () => {
      room.off(RoomEvent.Disconnected, handleOnLeave);
      room.off(RoomEvent.EncryptionError, handleEncryptionError);
      room.off(RoomEvent.MediaDevicesError, handleError);
    };
  }, [e2eeSetupComplete, room, props.connectionDetails, props.userChoices]);

  // 本端是否正在共享屏幕。
  // 用途:共享时显示四角框(SelfShareFrame),同时 CSS 把自己的共享 tile 藏掉——
  // 浏览器采整屏会把会议页自己拍进去,若页面还预览着自己的共享画面就会套娃。
  // 不用 displaySurface 判断——Firefox 158 实测读不到该字段,也不认 monitorTypeSurfaces。
  const [sharingSelf, setSharingSelf] = React.useState(false);
  React.useEffect(() => {
    const check = () => {
      const pub = room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
      setSharingSelf(!!pub && !pub.isMuted);
    };
    check();
    room.on(RoomEvent.LocalTrackPublished, check);
    room.on(RoomEvent.LocalTrackUnpublished, check);
    room.on(RoomEvent.TrackMuted, check);
    room.on(RoomEvent.TrackUnmuted, check);
    return () => {
      room.off(RoomEvent.LocalTrackPublished, check);
      room.off(RoomEvent.LocalTrackUnpublished, check);
      room.off(RoomEvent.TrackMuted, check);
      room.off(RoomEvent.TrackUnmuted, check);
    };
  }, [room]);

  // 共享中的「切走也看得见」标记:页内四角框只在本标签页可见,切到别的标签页就看不到了。
  // 所以共享时同时把标签页标题改成「🔴 正在共享屏幕」,切走后标签栏上仍有提示。
  // 另外关页面/刷新时主动停掉共享轨,避免浏览器还留着采集。
  React.useEffect(() => {
    if (!sharingSelf) return;
    const orig = document.title;
    document.title = '🔴 正在共享屏幕 · ' + orig.replace(/^🔴 正在共享屏幕 · /, '');
    const stop = () => {
      room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track?.stop();
    };
    window.addEventListener('pagehide', stop);
    return () => {
      document.title = orig;
      window.removeEventListener('pagehide', stop);
    };
  }, [sharingSelf, room]);

  const lowPowerMode = useLowCPUOptimizer(room);
  useTelemetry(room, props.connectionDetails.roomName);

  const [recLinks, setRecLinks] = React.useState<RecLink[]>([]);
  const [left, setLeft] = React.useState(false);
  const handleOnLeave = React.useCallback(() => setLeft(true), []);
  const [permDenied, setPermDenied] = React.useState(false);
  const handleError = React.useCallback((error: Error) => {
    console.error(error);
    // 权限被拒交常驻提示条(微信内置浏览器没有地址栏,alert 里的指引没法照做)
    if (isPermissionError(error)) {
      setPermDenied(true);
      return;
    }
    // 浏览器给的原文是英文,按错误名翻成人话
    const name = (error as Error & { name?: string }).name ?? '';
    const msg =
      name === 'NotFoundError' || /object can not be found|Requested device not found/i.test(error.message)
        ? '没有找到摄像头或麦克风。请检查设备是否插好;没有摄像头可以在底部先关掉摄像头,不影响开会。'
        : name === 'NotReadableError'
          ? '设备被别的程序占用了。关掉占用它的程序后重试。'
          : /pc connection|could not establish/i.test(error.message)
            ? '连不上会议的音视频通道。请换一个网络重试,或刷新页面。'
            : `出了点问题:${error.message}`;
    alert(msg);
  }, []);
  const retryMedia = React.useCallback(() => {
    setPermDenied(false);
    room.localParticipant.setMicrophoneEnabled(true).catch(handleError);
    if (props.userChoices.videoEnabled) {
      room.localParticipant.setCameraEnabled(true).catch(handleError);
    }
  }, [room, props.userChoices.videoEnabled, handleError]);
  const handleEncryptionError = React.useCallback((error: Error) => {
    console.error(error);
    alert(
      `加密出错,详情见控制台:${error.message}`,
    );
  }, []);

  React.useEffect(() => {
    if (lowPowerMode) {
      console.warn('Low power mode enabled');
    }
  }, [lowPowerMode]);

  if (left) {
    return <MeetingEnded links={recLinks} />;
  }

  return (
    <div className="lk-room-container">
      <RoomContext.Provider value={room}>
        <KeyboardShortcuts />
        <ZhTranslate />
        <MeetLayout
          chatMessageFormatter={formatChatMessageLinks}
          SettingsComponent={SHOW_SETTINGS_MENU ? SettingsMenu : undefined}
        />
        <ScreenShareUnavailableNote />
        {permDenied && (
          <MediaPermissionNote
            video={props.userChoices.videoEnabled}
            inRoom
            onGranted={retryMedia}
            onDismiss={() => setPermDenied(false)}
          />
        )}
        {sharingSelf && <SelfShareFrame />}
        <MicMeter />
        <DebugMode />
        <RecordPanel roomName={props.connectionDetails.roomName} ticket={props.ticket} onLinks={setRecLinks} />
      </RoomContext.Provider>
    </div>
  );
}

// 会议结束后不再回首页:首页是自助建房页,它生成的链接没有进场票据,点进去必然被拒。
function MeetingEnded({ links }: { links: RecLink[] }) {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: '#0f1115',
        color: '#e8eaed',
        fontFamily: '-apple-system, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
      }}
    >
      <div style={{ maxWidth: '420px', textAlign: 'center' }}>
        <div style={{ fontSize: '40px', marginBottom: '16px' }}>👋</div>
        <h1 style={{ fontSize: '20px', fontWeight: 600, margin: '0 0 12px' }}>会议已结束</h1>
        <p style={{ fontSize: '15px', lineHeight: 1.7, color: '#a8adb8', margin: 0 }}>
          如需再次开会，请向发起人索取新的邀请链接。
        </p>
        {links.length > 0 && (
          <div style={{ marginTop: 20, fontSize: 14, lineHeight: 1.7, color: '#a8adb8', textAlign: 'left' }}>
            <b style={{ color: '#e8eaed' }}>本场录像(7 天内有效)</b>
            {links.map((l) => (
              <div key={l.id} style={{ marginTop: 6, wordBreak: 'break-all' }}>
                <a href={l.path} style={{ color: '#8ab4f8' }}>
                  {window.location.origin + l.path}
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

// 共享中的标记:视口四角直角框 + 顶部「正在共享屏幕」(仿腾讯会议)。
// 样式见 globals.css .meet-share-frame。只含角标和一行字,被采进共享画面也不会套娃。
function SelfShareFrame() {
  return (
    <div className="meet-share-frame" aria-hidden="true">
      <span className="corner tl" />
      <span className="corner tr" />
      <span className="corner bl" />
      <span className="corner br" />
      <span className="label">正在共享屏幕</span>
    </div>
  );
}

// 手机浏览器没有 getDisplayMedia,所以控制栏里不会出现「共享屏幕」按钮。
// 依据:Chromium 官方 issue 40666175「This feature is not supported on Android」,
// LiveKit 自己也用 !!navigator.mediaDevices.getDisplayMedia 做能力检测,不支持就不渲染按钮。
// 不说明的话,用手机的人会以为功能坏了,所以这里补一句原因和办法。
function ScreenShareUnavailableNote() {
  const [show, setShow] = React.useState(false);
  const KEY = 'meet:noshare-tip-seen';

  React.useEffect(() => {
    try {
      if (window.localStorage.getItem(KEY)) return;
    } catch {
      // 隐私模式读写可能抛错,照常显示即可
    }
    const md = navigator.mediaDevices as MediaDevices | undefined;
    if (!md || typeof md.getDisplayMedia !== 'function') setShow(true);
  }, []);

  if (!show) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(KEY, '1');
    } catch {
      // 存不了就只关掉本次
    }
    setShow(false);
  };

  return (
    <div
      style={{
        position: 'fixed',
        left: 12,
        right: 12,
        bottom: 96,
        zIndex: 55,
        background: 'rgba(24,26,32,.96)',
        color: '#c9ced8',
        border: '1px solid #3a4150',
        borderRadius: 10,
        padding: '10px 12px',
        fontSize: 13,
        lineHeight: 1.6,
        textAlign: 'left',
      }}
    >
      <b style={{ color: '#e8eaed' }}>手机上不能共享屏幕</b>
      <div style={{ marginTop: 4 }}>
        手机浏览器没有这个能力(安卓、iPhone 都不行),所以你这里看不到共享按钮。
        要共享画面,请用电脑打开同一条链接。
      </div>
      <button
        onClick={dismiss}
        style={{
          marginTop: 8,
          background: 'transparent',
          color: '#8ab4f8',
          border: '1px solid #444b58',
          borderRadius: 6,
          padding: '4px 12px',
          fontSize: 12,
          cursor: 'pointer',
        }}
      >
        知道了
      </button>
    </div>
  );
}
