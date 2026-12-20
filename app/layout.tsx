/* Modified for the signed-link meeting edition. */
import '../styles/globals.css';
import '@livekit/components-styles';
import '@livekit/components-styles/prefabs';
import type { Metadata, Viewport } from 'next';
import { Toaster } from 'react-hot-toast';

export const metadata: Metadata = {
  title: {
    default: '开会 · 点开链接就进',
    template: '%s',
  },
  description: '点开链接就进,不用注册,不用装软件。多人语音、共享屏幕、录屏。',
};

export const viewport: Viewport = {
  themeColor: '#070707',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body data-lk-theme="default">
        <Toaster />
        {children}
      </body>
    </html>
  );
}
