/* Modified for the signed-link meeting edition. */
import * as React from 'react';
import { headers } from 'next/headers';
import { PageClientImpl } from './PageClientImpl';
import { isVideoCodec } from '@/lib/types';
import { checkTicket } from '@/lib/gate';
import { getNickname, ipFromHeaders } from '@/lib/nick-store';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ roomName: string }>;
  searchParams: Promise<{
    region?: string;
    hq?: string;
    codec?: string;
    singlePC?: string;
    k?: string;
  }>;
}) {
  const _params = await params;
  const _searchParams = await searchParams;

  // 开门先看票:无效就不渲染会议,直接告诉人为什么
  const ticket = checkTicket(_params.roomName, _searchParams.k);
  if (!ticket.ok) {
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
          fontFamily:
            '-apple-system, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
        }}
      >
        <div style={{ maxWidth: '420px', textAlign: 'center' }}>
          <div style={{ fontSize: '40px', marginBottom: '16px' }}>⌛</div>
          <h1 style={{ fontSize: '20px', fontWeight: 600, margin: '0 0 12px' }}>
            这个会议链接已经用不了
          </h1>
          <p style={{ fontSize: '15px', lineHeight: 1.7, color: '#a8adb8', margin: 0 }}>
            {ticket.reason}
          </p>
        </div>
      </main>
    );
  }

  const codec =
    typeof _searchParams.codec === 'string' && isVideoCodec(_searchParams.codec)
      ? _searchParams.codec
      : 'vp9';
  const hq = _searchParams.hq === 'true';
  const singlePC = _searchParams.singlePC !== 'false';

  // 在服务端就把这个 IP 记过的昵称读出来,首屏直接填好,
  // 免得客户端先渲染空框、等接口回来再补(那一下会闪一下白/黑)。
  const rememberedName = await getNickname(ipFromHeaders(await headers()));

  return (
    <PageClientImpl
      roomName={_params.roomName}
      region={_searchParams.region}
      hq={hq}
      codec={codec}
      singlePeerConnection={singlePC}
      ticket={_searchParams.k}
      initialName={rememberedName ?? ''}
    />
  );
}
