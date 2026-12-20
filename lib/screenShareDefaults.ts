/* Modified for the signed-link meeting edition. */
// 屏幕共享的默认约束。
//
// 为什么要有这个文件:livekit 的预制组件(VideoConference / ControlBar)不把采集参数透出来,
// 屏幕共享按钮走的是 createScreenTracks() → navigator.mediaDevices.getDisplayMedia(constraints),
// constraints 里原本没有 displaySurface / selfBrowserSurface。结果是:
//   ① 浏览器选择框默认停在「整个屏幕」,用户一点就把「会议自己的画面」拍了进去,画面里套画面;
//   ② 本标签页(也就是会议自己)也在候选里,选了就是无限套娃。
//
// 【2026-10-21 更新】下面第一、三条已改:整屏改为保留(include),默认停在「整个屏幕」(monitor)。
// 原因:套娃已由渲染端根治,删整屏会让用户共享不了真实桌面。以下为历史说明:
// 这里在页面层把 getDisplayMedia 包一层,强制加四个约束:
//   monitorTypeSurfaces:'exclude'  —— 【核心】把「整个屏幕」从候选里删掉,选不到就不会套娃
//   selfBrowserSurface:'exclude'   —— 自己这个标签页也不出现在候选里
//   displaySurface:'window'        —— 默认停在「窗口」页(仅预选,不承担禁止职责)
//   surfaceSwitching:'include'     —— 共享中仍可切换共享对象
// 只补「没设过」的字段,不改调用方已经显式指定的值。
//
// 2026-10-20 教训:只设 displaySurface:'window' 不管用——它只是把选择框的默认页挪到「窗口」,
// 「整个屏幕」那一栏还在,用户点一下就中招。真正删掉该项的是 monitorTypeSurfaces:'exclude'
// (Chrome 130+)。实测 Chrome 156:传非法值报 TypeError、传 'exclude' 被接受,证明参数名有效。
//
// 兼容性:以上都是 Chrome 专有。Firefox 158 实测既不认 monitorTypeSurfaces,getSettings()
// 里也读不到 displaySurface,拦不住用户选整屏。所以真正的兜底在渲染端:本端共享时
// globals.css 把自己的共享 tile 藏掉(不预览),PageClientImpl 的 SelfShareFrame 画四角框,
// 从渲染端断掉套娃链,跨浏览器都有效。

type DisplayMediaExtras = {
  displaySurface?: 'window' | 'browser' | 'monitor';
};

type DisplayMediaConstraintsWithSurfaces = DisplayMediaStreamOptions & {
  selfBrowserSurface?: 'include' | 'exclude';
  surfaceSwitching?: 'include' | 'exclude';
  preferCurrentTab?: boolean;
  monitorTypeSurfaces?: 'include' | 'exclude';
};

const PATCH_FLAG = '__meetScreenShareDefaults';

export function applyScreenShareDefaults(): void {
  if (typeof navigator === 'undefined') return;
  const md = navigator.mediaDevices as (MediaDevices & Record<string, unknown>) | undefined;
  if (!md || typeof md.getDisplayMedia !== 'function') return;
  if (md[PATCH_FLAG]) return; // 只包一次

  const original = md.getDisplayMedia.bind(md);

  md.getDisplayMedia = async (constraints?: DisplayMediaStreamOptions) => {
    const next: DisplayMediaConstraintsWithSurfaces = {
      ...((constraints ?? {}) as DisplayMediaConstraintsWithSurfaces),
    };

    // 2026-10-21 起整屏保留(include):套娃已由渲染端断掉(自己的共享 tile 隐藏 + 四角框),
    // 不必再删整屏选项;共享整个桌面是真实需求。浏览器不支持时参数被忽略。
    if (next.monitorTypeSurfaces === undefined) next.monitorTypeSurfaces = 'include';
    if (next.selfBrowserSurface === undefined) next.selfBrowserSurface = 'exclude';
    if (next.surfaceSwitching === undefined) next.surfaceSwitching = 'include';
    if (next.preferCurrentTab === undefined) next.preferCurrentTab = false;

    const video = next.video;
    if (video === undefined || video === true) {
      next.video = { displaySurface: 'monitor' } as MediaTrackConstraints;
    } else if (typeof video === 'object' && video !== null) {
      const v = video as MediaTrackConstraints & DisplayMediaExtras;
      if (v.displaySurface === undefined) next.video = { ...v, displaySurface: 'monitor' };
    }

    return original(next);
  };

  md[PATCH_FLAG] = true;
}
