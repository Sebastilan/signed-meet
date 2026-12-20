/* Modified for the signed-link meeting edition. */
'use client';

// 会议布局:开了视频的人给一个画面格;没开视频的人不占格,收成一排「名字条」(无头像)。
// 本端自己的屏幕共享不渲染(浏览器采整屏会把预览拍进去造成套娃,见 screenShareDefaults.ts)。
// 由 livekit 预制 VideoConference 改写:焦点(屏幕共享)逻辑、聊天、设置、控制栏沿用,只换「谁占格」。

import * as React from 'react';
import { RoomEvent, Track } from 'livekit-client';
import type { Participant } from 'livekit-client';
import {
  CarouselLayout,
  Chat,
  ConnectionStateToast,
  ControlBar,
  FocusLayout,
  FocusLayoutContainer,
  GridLayout,
  LayoutContextProvider,
  ParticipantTile,
  RoomAudioRenderer,
  isTrackReference,
  useCreateLayoutContext,
  useIsMuted,
  useIsSpeaking,
  useParticipants,
  usePinnedTracks,
  useRoomContext,
  useTracks,
} from '@livekit/components-react';
import type {
  MessageFormatter,
  TrackReferenceOrPlaceholder,
  WidgetState,
} from '@livekit/components-react';

// 两个轨道引用是不是同一个:同一人、同一来源、同一条轨(无轨的占位只比人和来源)。
function sameTrack(a?: TrackReferenceOrPlaceholder, b?: TrackReferenceOrPlaceholder) {
  if (!a || !b) return false;
  if (a.participant.identity !== b.participant.identity || a.source !== b.source) return false;
  const sa = isTrackReference(a) ? a.publication.trackSid : '';
  const sb = isTrackReference(b) ? b.publication.trackSid : '';
  return sa === sb;
}

type Props = {
  chatMessageFormatter?: MessageFormatter;
  SettingsComponent?: React.ComponentType;
};

// 焦点屏幕共享的「全屏」按钮:全屏焦点容器,观看窗口小于 1080p 时不被缩小发糊。
// 不支持 Fullscreen API 的浏览器(如 iOS Safari)不显示。
function FullscreenButton({ targetRef }: { targetRef: React.RefObject<HTMLElement | null> }) {
  const [supported, setSupported] = React.useState(false);
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    setSupported(typeof document !== 'undefined' && !!document.fullscreenEnabled);
    const h = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);
  if (!supported) return null;
  const toggle = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else targetRef.current?.requestFullscreen().catch(() => {});
  };
  return (
    <button
      type="button"
      className="meet-fs-btn"
      onClick={toggle}
      style={{
        position: 'absolute',
        top: 8,
        left: 8, // 右上角是录制按钮(RecordPanel,fixed),放左上免被盖住
        zIndex: 5,
        padding: '4px 10px',
        borderRadius: 6,
        border: 'none',
        background: 'rgba(0,0,0,0.6)',
        color: '#fff',
        fontSize: 13,
        cursor: 'pointer',
      }}
    >
      {on ? '退出全屏' : '全屏'}
    </button>
  );
}

// 一个名字条:麦克风图标 + 名字;说话时描绿边。
function NameChip({ participant }: { participant: Participant }) {
  const speaking = useIsSpeaking(participant);
  const muted = useIsMuted({ participant, source: Track.Source.Microphone });
  const name = (participant.name || participant.identity || '').trim();
  return (
    <div className={`meet-chip${speaking ? ' speaking' : ''}`} title={name}>
      <svg className={`mic${muted ? ' off' : ''}`} viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"
        />
        {muted && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
      </svg>
      <span className="nm">{name}</span>
      {participant.isLocal && <span className="me">(我)</span>}
    </div>
  );
}

export function MeetLayout({ chatMessageFormatter, SettingsComponent }: Props) {
  const room = useRoomContext();
  const [widgetState, setWidgetState] = React.useState<WidgetState>({
    showChat: false,
    unreadMessages: 0,
    showSettings: false,
  });
  const focusBoxRef = React.useRef<HTMLDivElement>(null);
  const lastAutoFocused = React.useRef<TrackReferenceOrPlaceholder | null>(null);

  const allTracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { updateOnlyOn: [RoomEvent.ActiveSpeakersChanged], onlySubscribed: false },
  );
  const participants = useParticipants();

  // 摄像头开/关要立刻重排,预制 hook 只在说话人变化时刷新,这里补监听。
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const evs = [
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed,
      RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished,
    ];
    evs.forEach((e) => room.on(e, bump));
    return () => {
      evs.forEach((e) => room.off(e, bump));
    };
  }, [room]);

  // 本端自己的屏幕共享不渲染。
  const tracks = allTracks.filter(
    (t) => !(t.source === Track.Source.ScreenShare && t.participant.isLocal),
  );
  const layoutContext = useCreateLayoutContext();

  const screenShareTracks = tracks
    .filter(isTrackReference)
    .filter((t) => t.publication.source === Track.Source.ScreenShare);

  const focusTrack = usePinnedTracks(layoutContext)?.[0];

  // 摄像头真的在出画面:有轨、没静音。
  const camOn = (t: TrackReferenceOrPlaceholder) =>
    t.source === Track.Source.Camera &&
    isTrackReference(t) &&
    !t.publication.isMuted &&
    !!t.publication.track;

  const videoTracks = tracks.filter(
    (t) => t.source === Track.Source.ScreenShare || camOn(t),
  );
  const carouselTracks = videoTracks.filter((t) => !sameTrack(t, focusTrack));
  const videoIds = new Set(tracks.filter(camOn).map((t) => t.participant.identity));
  const nameOnly = participants.filter((p) => !videoIds.has(p.identity));

  React.useEffect(() => {
    // 有人共享屏幕且没手动钉选时,自动把共享设为焦点;共享结束自动取消。
    if (
      screenShareTracks.some((t) => t.publication.isSubscribed) &&
      lastAutoFocused.current === null
    ) {
      layoutContext.pin.dispatch?.({ msg: 'set_pin', trackReference: screenShareTracks[0] });
      lastAutoFocused.current = screenShareTracks[0];
    } else if (
      lastAutoFocused.current &&
      !screenShareTracks.some(
        (t) => t.publication.trackSid === lastAutoFocused.current?.publication?.trackSid,
      )
    ) {
      layoutContext.pin.dispatch?.({ msg: 'clear_pin' });
      lastAutoFocused.current = null;
    }
    if (focusTrack && !isTrackReference(focusTrack)) {
      const updated = tracks.find(
        (tr) =>
          tr.participant.identity === focusTrack.participant.identity &&
          tr.source === focusTrack.source,
      );
      if (updated !== focusTrack && isTrackReference(updated)) {
        layoutContext.pin.dispatch?.({ msg: 'set_pin', trackReference: updated });
      }
    }
  }, [
    screenShareTracks.map((r) => `${r.publication.trackSid}_${r.publication.isSubscribed}`).join(),
    focusTrack?.publication?.trackSid,
    tracks,
  ]);

  // 主区显示什么:有焦点 → 焦点布局;否则有人开视频 → 网格;都没有 → 只剩名字条。
  const hasMain = !!focusTrack || videoTracks.length > 0;

  return (
    <div className="lk-video-conference">
      <LayoutContextProvider
        value={layoutContext}
        onWidgetChange={(s: WidgetState) => setWidgetState(s)}
      >
        <div className="lk-video-conference-inner">
          <div className="meet-main">
            {nameOnly.length > 0 && (
              <div className={`meet-namebar ${hasMain ? 'strip' : 'full'}`}>
                {nameOnly.map((p) => (
                  <NameChip key={p.identity} participant={p} />
                ))}
              </div>
            )}
            {hasMain &&
              (!focusTrack ? (
                <div className="lk-grid-layout-wrapper">
                  <GridLayout tracks={videoTracks}>
                    <ParticipantTile />
                  </GridLayout>
                </div>
              ) : (
                <div className="lk-focus-layout-wrapper">
                  <FocusLayoutContainer className={carouselTracks.length ? '' : 'meet-focus-solo'}>
                    {carouselTracks.length > 0 && (
                      <CarouselLayout tracks={carouselTracks}>
                        <ParticipantTile />
                      </CarouselLayout>
                    )}
                    <div
                      ref={focusBoxRef}
                      style={{ position: 'relative', minHeight: 0, minWidth: 0, display: 'flex', background: '#000' }}
                    >
                      <FocusLayout trackRef={focusTrack} style={{ flex: 1, minWidth: 0 }} />
                      {focusTrack.source === Track.Source.ScreenShare && (
                        <FullscreenButton targetRef={focusBoxRef} />
                      )}
                    </div>
                  </FocusLayoutContainer>
                </div>
              ))}
          </div>
          <ControlBar controls={{ chat: true, settings: !!SettingsComponent }} />
        </div>
        <Chat
          style={{ display: widgetState.showChat ? 'grid' : 'none' }}
          messageFormatter={chatMessageFormatter}
        />
        {SettingsComponent && (
          <div
            className="lk-settings-menu-modal"
            style={{ display: widgetState.showSettings ? 'block' : 'none' }}
          >
            <SettingsComponent />
          </div>
        )}
      </LayoutContextProvider>
      <RoomAudioRenderer />
      <ConnectionStateToast />
    </div>
  );
}
