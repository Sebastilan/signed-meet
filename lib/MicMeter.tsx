/* Modified for the signed-link meeting edition. */
// lib/MicMeter.tsx — 会议内浮动音量条（"我说话对方听得到吗"的心理保险）
'use client';

import * as React from 'react';
import {
  useLocalParticipant,
  useMultibandTrackVolume,
  type TrackReferenceOrPlaceholder,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import styles from '../styles/MicMeter.module.css';

const BANDS = 5;

export function MicMeter() {
  const { localParticipant, microphoneTrack, isMicrophoneEnabled } = useLocalParticipant();

  // 组成 TrackReference 喂给 useMultibandTrackVolume
  const trackRef: TrackReferenceOrPlaceholder = React.useMemo(
    () => ({
      participant: localParticipant,
      publication: microphoneTrack,
      source: Track.Source.Microphone,
    }),
    [localParticipant, microphoneTrack],
  );

  const bands = useMultibandTrackVolume(trackRef, {
    bands: BANDS,
    updateInterval: 80,
  });

  const muted = !isMicrophoneEnabled;

  return (
    <div className={styles.meter} data-muted={muted ? 'true' : 'false'} title={muted ? '麦克风已静音' : '麦克风正常'}>
      <span className={styles.icon}>{muted ? '🔇' : '🎤'}</span>
      <div className={styles.bars}>
        {Array.from({ length: BANDS }).map((_, i) => {
          const v = bands[i] ?? 0;
          // 0..1 → 高度 4..22px，开麦时绿色，静音时灰
          const h = 4 + Math.min(1, v * 2.5) * 18;
          return (
            <div
              key={i}
              className={styles.bar}
              style={{
                height: `${h}px`,
                opacity: muted ? 0.25 : 0.4 + Math.min(1, v * 2) * 0.6,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
