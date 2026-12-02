import { describe, expect, it } from 'vitest';
import { routeLabel, routesByHost } from './mihomo';

describe('routesByHost', () => {
  it('按主机名整理线路，链路外层在前', () => {
    const m = routesByHost({
      connections: [
        { start: '2026-12-02T10:00:00Z', chains: ['🇺🇸 US 01', 'AI'], metadata: { host: 'chatgpt.com' } },
        { start: '2026-12-02T10:00:00Z', chains: ['DIRECT'], metadata: { host: 'cdn.example.cn' } },
      ],
    });
    expect(m.get('chatgpt.com')?.route).toEqual({ name: '🇺🇸 US 01', chain: ['AI', '🇺🇸 US 01'] });
    expect(m.get('cdn.example.cn')?.route.name).toBe('DIRECT');
  });

  it('同一主机名取最新的连接', () => {
    const m = routesByHost({
      connections: [
        { start: '2026-12-02T10:00:05Z', chains: ['B'], metadata: { host: 'a.com' } },
        { start: '2026-12-02T10:00:00Z', chains: ['A'], metadata: { host: 'a.com' } },
      ],
    });
    expect(m.get('a.com')?.route.name).toBe('B');
  });

  it('没有 host 时退回 sniffHost / 目标 IP，缺 chains 的忽略', () => {
    const m = routesByHost({
      connections: [
        { chains: ['X'], metadata: { host: '', sniffHost: 'Sniffed.com' } },
        { chains: ['Y'], metadata: { destinationIP: '1.1.1.1' } },
        { chains: [], metadata: { host: 'nochain.com' } },
      ],
    });
    expect([...m.keys()].sort()).toEqual(['1.1.1.1', 'sniffed.com']);
  });

  it('记下服务器真实 IP，忽略 fake-ip', () => {
    const m = routesByHost({
      connections: [
        { chains: ['DIRECT'], metadata: { host: 'a.cn', destinationIP: '198.18.0.5', remoteDestination: '220.181.1.1' } },
        { chains: ['DIRECT'], metadata: { host: 'b.cn', destinationIP: '198.18.0.6' } },
        { chains: ['US'], metadata: { host: 'c.com', destinationIP: '1.2.3.4' } },
      ],
    });
    expect(m.get('a.cn')?.remoteIp).toBe('220.181.1.1');
    expect(m.get('b.cn')?.remoteIp).toBeUndefined();
    expect(m.get('c.com')?.remoteIp).toBe('1.2.3.4');
  });

  it('connections 为 null 时返回空', () => {
    expect(routesByHost({ connections: null }).size).toBe(0);
  });

  it('routeLabel', () => {
    expect(routeLabel({ name: 'DIRECT', chain: ['DIRECT'] })).toBe('直连');
    expect(routeLabel({ name: 'REJECT', chain: ['REJECT'] })).toBe('已拦截');
    expect(routeLabel({ name: 'JP 01', chain: ['Proxy', 'JP 01'] })).toBe('JP 01');
  });
});

describe('controllerUrl', () => {
  it('不带协议时补上 http://', async () => {
    const { controllerUrl } = await import('./mihomo');
    expect(controllerUrl('127.0.0.1:9097')).toBe('http://127.0.0.1:9097');
    expect(controllerUrl(' 127.0.0.1:9097/ ')).toBe('http://127.0.0.1:9097');
    expect(controllerUrl(':9090')).toBe('http://127.0.0.1:9090');
    expect(controllerUrl('0.0.0.0:9090')).toBe('http://127.0.0.1:9090');
    expect(controllerUrl('http://127.0.0.1:9097')).toBe('http://127.0.0.1:9097');
    expect(controllerUrl('https://clash.lan:9443')).toBe('https://clash.lan:9443');
    expect(controllerUrl('')).toBe('');
  });
});
