import { controllerUrl, routesByHost, type MihomoConnections, type ObservedRoute } from '../core/mihomo';

export class MihomoError extends Error {}

/** 读取 mihomo 当前连接，整理成"主机名 → 线路"。 */
export async function fetchRoutes(baseUrl: string, secret: string): Promise<Map<string, ObservedRoute>> {
  const url = controllerUrl(baseUrl) + '/connections';
  let res: Response;
  try {
    res = await fetch(url, {
      headers: secret ? { Authorization: `Bearer ${secret}` } : {},
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    throw new MihomoError('连不上 mihomo 接口，请确认 Clash 已开启外部控制');
  }
  if (res.status === 401) throw new MihomoError('mihomo 接口密钥不正确');
  if (!res.ok) throw new MihomoError(`mihomo 接口返回 ${res.status}`);
  return routesByHost((await res.json()) as MihomoConnections);
}

/** 设置页"测试连接"用。 */
export async function testMihomo(baseUrl: string, secret: string): Promise<string> {
  const base = controllerUrl(baseUrl);
  const res = await fetch(base + '/version', {
    headers: secret ? { Authorization: `Bearer ${secret}` } : {},
    signal: AbortSignal.timeout(3000),
  }).catch(() => {
    throw new MihomoError('连不上，请确认地址正确且 Clash 已开启外部控制');
  });
  if (res.status === 401) throw new MihomoError('密钥不正确');
  if (!res.ok) throw new MihomoError(`接口返回 ${res.status}`);
  const body = (await res.json()) as { version?: string; meta?: boolean };
  return body.version ?? '未知版本';
}
