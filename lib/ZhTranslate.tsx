/* Modified for the signed-link meeting edition. */
'use client';

import { useEffect } from 'react';

// 组件库把界面文案写死在 JS 里,没有语言开关。这里在 DOM 层做一次中文替换:
// 只动 title 属性与纯文本节点,不改结构、不碰用户输入区。
const TITLE_MAP: Record<string, string> = {
  Microphone: '麦克风',
  Camera: '摄像头',
  'Screen Share': '共享屏幕',
  'Stop Screen Share': '停止共享',
  Chat: '聊天',
  Settings: '设置',
  Leave: '离开',
  'Toggle Microphone': '开关麦克风',
  'Toggle Camera': '开关摄像头',
  'Toggle Screen Share': '开关共享屏幕',
  'End Meeting': '结束会议',
  'Send message': '发送消息',
  'Share screen': '共享屏幕',
  'Stop sharing': '停止共享',
  'Start Audio': '开启声音',
  'Disconnect': '断开连接',
  'Toggle screen share': '开关共享屏幕',
  Messages: '聊天消息',
  Send: '发送',
  'Enter a message...': '输入消息…',
  'Send a message': '发消息',
  'Allow Audio': '允许声音',
  Audio: '音频',
  Video: '视频',
  'Audio inputs': '音频输入',
  'Video inputs': '视频输入',
  Username: '昵称',
  Disconnected: '已断开',
  Recording: '录制',
};

const TEXT_MAP: Record<string, string> = {
  'Join Room': '进入会议',
  Chat: '聊天',
  Settings: '设置',
  Leave: '离开',
  Camera: '摄像头',
  Microphone: '麦克风',
  'Screen Share': '共享屏幕',
  'Stop Screen Share': '停止共享',
  'Send a message': '发消息',
  'Share screen': '共享屏幕',
  'Stop sharing': '停止共享',
  'Start Audio': '开启声音',
  Messages: '聊天消息',
  Send: '发送',
  'Allow Audio': '允许声音',
  Audio: '音频',
  Video: '视频',
  'Audio inputs': '音频输入',
  'Video inputs': '视频输入',
  Username: '昵称',
  Disconnected: '已断开',
  Recording: '录制',
  Desk: '书桌',
  Nature: '自然',
};

// 句内词(整句不固定,按片段替换):降噪开关等
const PHRASES: Array<[string, string]> = [
  ['Enable Enhanced Noise Cancellation', '开启增强降噪'],
  ['Disable Enhanced Noise Cancellation', '关闭增强降噪'],
  ['Enhanced Noise Cancellation', '增强降噪'],
  ['Stop screen share', '停止共享'],
  ['Share screen', '共享屏幕'],
];

// 大小写不敏感查表:组件库同一个词在不同处大小写不一(Stop Screen Share / Stop screen share)
function lookup(map: Record<string, string>, raw: string): string | undefined {
  if (map[raw]) return map[raw];
  const l = raw.toLowerCase();
  for (const k of Object.keys(map)) if (k.toLowerCase() === l) return map[k];
  return undefined;
}

function translateNode(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('[title]').forEach((el) => {
    const t = el.getAttribute('title');
    const z = t ? lookup(TITLE_MAP, t) : undefined;
    if (z) el.setAttribute('title', z);
  });
  root.querySelectorAll<HTMLElement>('[placeholder]').forEach((el) => {
    const t = el.getAttribute('placeholder');
    const z = t ? lookup(TITLE_MAP, t) : undefined;
    if (z) el.setAttribute('placeholder', z);
  });
  root.querySelectorAll<HTMLElement>('[aria-label]').forEach((el) => {
    const t = el.getAttribute('aria-label');
    const z = t ? lookup(TITLE_MAP, t) : undefined;
    if (z) el.setAttribute('aria-label', z);
  });
  const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
  let n: Node | null;
  while ((n = walker.nextNode())) {
    const raw = n.nodeValue ?? '';
    const key = raw.trim();
    if (!key) continue;
    // 不碰输入框内的文字
    const parent = n.parentElement;
    if (parent && (parent.tagName === 'TEXTAREA' || parent.tagName === 'INPUT')) continue;
    const z = lookup(TEXT_MAP, key);
    if (z) {
      n.nodeValue = raw.replace(key, z);
      continue;
    }
    for (const [en, zh] of PHRASES) {
      if (raw.includes(en)) {
        n.nodeValue = raw.replace(en, zh);
        break;
      }
    }
  }
}

export function ZhTranslate() {
  useEffect(() => {
    translateNode(document);
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        r.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) translateNode(node as ParentNode);
          else if (node.nodeType === Node.TEXT_NODE && node.nodeValue) {
            const key = node.nodeValue.trim();
            const z = lookup(TEXT_MAP, key);
            if (z) node.nodeValue = node.nodeValue.replace(key, z);
          }
        });
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    // 兜底:部分按钮(如自动播放被拦截后的「开启声音」)插入时机不定,前 30 秒每 400ms 扫一次
    let ticks = 0;
    const timer = window.setInterval(() => {
      translateNode(document);
      if (++ticks >= 75) window.clearInterval(timer);
    }, 400);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }, []);
  return null;
}
