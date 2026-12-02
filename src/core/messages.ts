import type { TabView } from './view';

export const PORT_NAME = 'ip-view';

/** 弹窗/浮层 → 后台 */
export type ClientMessage =
  | { type: 'subscribe'; tabId?: number } // 浮层不带 tabId，后台从 sender 取
  | { type: 'refresh' };

/** 后台 → 弹窗/浮层 */
export type ServerMessage = { type: 'view'; view: TabView };
