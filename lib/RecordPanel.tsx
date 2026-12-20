/* Modified for the signed-link meeting edition. */
// 房间录制界面:录制/停止按钮、顶部「正在录制」横幅、本场链接面板
import { useIsRecording, useRoomContext } from '@livekit/components-react';
import { RoomEvent } from 'livekit-client';
import * as React from 'react';
import toast from 'react-hot-toast';

export interface RecLink {
  id: string;
  path: string;
  at: number;
}

function readRec(metadata: string | undefined): { links: RecLink[]; active: boolean | undefined } {
  try {
    const rec = JSON.parse(metadata || '{}')?.rec;
    return {
      links: Array.isArray(rec?.links) ? rec.links : [],
      active: typeof rec?.active === 'boolean' ? rec.active : undefined,
    };
  } catch {
    return { links: [], active: undefined };
  }
}

const btn: React.CSSProperties = {
  background: 'rgba(24,26,32,.92)',
  color: '#e8eaed',
  border: '1px solid #3a4150',
  borderRadius: 8,
  padding: '6px 12px',
  fontSize: 13,
  cursor: 'pointer',
};

export function RecordPanel(props: {
  roomName: string;
  ticket?: string;
  onLinks?: (links: RecLink[]) => void;
}) {
  const room = useRoomContext();
  const egressRecording = useIsRecording();
  const [meta, setMeta] = React.useState(() => readRec(room.metadata));
  const links = meta.links;
  // 状态以 metadata 的 rec.active 为准(开/停/webhook 都当场写它);egress 收尾要 15~20 秒,useIsRecording 会滞后。
  // metadata 里没有 rec 时才退回 useIsRecording。
  const isRecording = meta.active ?? egressRecording;
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const was = React.useRef<boolean | null>(null);

  React.useEffect(() => {
    const sync = () => {
      const m = readRec(room.metadata);
      setMeta(m);
      props.onLinks?.(m.links);
    };
    sync();
    room.on(RoomEvent.RoomMetadataChanged, sync);
    room.on(RoomEvent.Connected, sync);
    return () => {
      room.off(RoomEvent.RoomMetadataChanged, sync);
      room.off(RoomEvent.Connected, sync);
    };
  }, [room]);

  // 开始/停止时全员弹中文提示;刚进房时的初始状态不弹(横幅已在顶部)
  React.useEffect(() => {
    if (was.current !== null && was.current !== isRecording) {
      if (isRecording) {
        toast('会议正在被录制', { icon: '🎥', duration: 3000, position: 'top-center' });
        setOpen(true);
      } else {
        toast('录制已停止,会议结束后可通过链接下载', { icon: '⏹', duration: 4000, position: 'top-center' });
      }
    }
    was.current = isRecording;
  }, [isRecording]);

  const call = async (what: 'start' | 'stop') => {
    setBusy(true);
    try {
      const r = await fetch(`/api/record/${what}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room: props.roomName, k: props.ticket }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        toast.error(d?.error ?? (what === 'start' ? '开始录制失败' : '停止录制失败'), { position: 'top-center' });
      }
    } catch {
      toast.error('网络出错,请重试', { position: 'top-center' });
    } finally {
      setBusy(false);
    }
  };

  const copy = async (path: string) => {
    const full = window.location.origin + path;
    try {
      await navigator.clipboard.writeText(full);
      toast.success('链接已复制', { position: 'top-center' });
    } catch {
      window.prompt('请手动复制链接:', full);
    }
  };

  return (
    <>
      {isRecording && (
        <div
          style={{
            position: 'fixed', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 60,
            background: 'rgba(200,30,30,.92)', color: '#fff', borderRadius: 14, padding: '3px 14px',
            fontSize: 13, pointerEvents: 'none',
          }}
        >
          ● 正在录制
        </div>
      )}
      <div style={{ position: 'fixed', top: 8, right: 8, zIndex: 60, display: 'flex', gap: 6 }}>
        {links.length > 0 && (
          <button style={btn} onClick={() => setOpen((v) => !v)}>
            录像链接({links.length})
          </button>
        )}
        <button
          style={{ ...btn, color: isRecording ? '#ff8a8a' : '#e8eaed' }}
          disabled={busy}
          onClick={() => call(isRecording ? 'stop' : 'start')}
        >
          {isRecording ? '停止录制' : '录制'}
        </button>
      </div>
      {open && links.length > 0 && (
        <div
          style={{
            position: 'fixed', top: 46, right: 8, zIndex: 60, width: 'min(380px, calc(100vw - 16px))',
            background: 'rgba(24,26,32,.97)', color: '#c9ced8', border: '1px solid #3a4150',
            borderRadius: 10, padding: 12, fontSize: 13, lineHeight: 1.6,
          }}
        >
          <b style={{ color: '#e8eaed' }}>本场录像链接</b>
          <div style={{ color: '#8f96a3', marginTop: 2 }}>会议结束后生效,7 天内有效</div>
          {links.map((l) => {
            const full = window.location.origin + l.path;
            return (
              <div key={l.id} style={{ marginTop: 8 }}>
                <div style={{ wordBreak: 'break-all', userSelect: 'all' }}>{full}</div>
                <button style={{ ...btn, marginTop: 4, padding: '3px 10px' }} onClick={() => copy(l.path)}>
                  复制
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
