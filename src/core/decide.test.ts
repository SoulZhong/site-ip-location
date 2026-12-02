import { describe, expect, it } from 'vitest';
import {
  NODE_IP_TTL_MS, TRACE_TTL_MS, badgeFor, computeDivergence, decide, nodeBookGet, nodeBookLearn, traceCacheValid,
} from './decide';
import type { Route } from './types';

const r = (name: string): Route => ({ name, chain: ['Proxy', name] });

describe('decide', () => {
  it('有 trace 时为已确认，优先于一切', () => {
    expect(decide({ trace: { ip: '1.1.1.1' }, primaryRoute: r('US'), nodeIp: '2.2.2.2', echo: { ip: '3.3.3.3' } }))
      .toEqual({ confidence: 'confirmed', source: 'trace', ip: '1.1.1.1' });
  });

  it('查询服务与主域名同线路时为高可信', () => {
    expect(decide({ primaryRoute: r('US'), echo: { ip: '3.3.3.3', route: r('US') }, nodeIp: '2.2.2.2' }))
      .toEqual({ confidence: 'high', source: 'echo-same-route', ip: '3.3.3.3' });
  });

  it('线路不同但有线路-IP 记录时为高可信', () => {
    expect(decide({ primaryRoute: r('US'), echo: { ip: '3.3.3.3', route: r('JP') }, nodeIp: '2.2.2.2' }))
      .toEqual({ confidence: 'high', source: 'node-book', ip: '2.2.2.2' });
  });

  it('只知道线路时为推测，且不拿通用出口 IP 冒充', () => {
    expect(decide({ primaryRoute: r('US'), echo: { ip: '3.3.3.3', route: r('JP') } }))
      .toEqual({ confidence: 'speculative', source: 'route-only' });
  });

  it('不知道线路时退回通用出口 IP，未确认', () => {
    expect(decide({ echo: { ip: '3.3.3.3' } })).toEqual({ confidence: 'unconfirmed', source: 'echo', ip: '3.3.3.3' });
  });

  it('只有 CDN 机房时为推测', () => {
    expect(decide({ edge: { provider: 'Cloudflare', code: 'NRT' } })).toEqual({ confidence: 'speculative', source: 'cdn-edge' });
  });

  it('什么都没有', () => {
    expect(decide({})).toEqual({ confidence: 'unconfirmed', source: 'none' });
  });
});

describe('线路-IP 记录', () => {
  it('30 分钟后过期，学习时清理过期条目', () => {
    let book = nodeBookLearn({}, 'US', '1.1.1.1', 0);
    expect(nodeBookGet(book, 'US', NODE_IP_TTL_MS - 1)).toBe('1.1.1.1');
    expect(nodeBookGet(book, 'US', NODE_IP_TTL_MS)).toBeUndefined();
    book = nodeBookLearn(book, 'JP', '2.2.2.2', NODE_IP_TTL_MS);
    expect(Object.keys(book)).toEqual(['JP']);
  });
});

describe('traceCacheValid', () => {
  const entry = { result: { ip: '1.1.1.1' }, at: 0, routeName: 'US' };
  it('5 分钟内且线路未变时有效', () => {
    expect(traceCacheValid(entry, 'US', TRACE_TTL_MS - 1)).toBe(true);
    expect(traceCacheValid(entry, undefined, 1)).toBe(true);
  });
  it('过期或线路变化即作废', () => {
    expect(traceCacheValid(entry, 'US', TRACE_TTL_MS)).toBe(false);
    expect(traceCacheValid(entry, 'JP', 1)).toBe(false);
    expect(traceCacheValid(undefined, 'US', 1)).toBe(false);
  });
  it('原来不知道线路、现在知道了，不算变化', () => {
    expect(traceCacheValid({ ...entry, routeName: undefined }, 'JP', 1)).toBe(true);
  });
});

describe('computeDivergence', () => {
  const routes: Record<string, Route> = {
    'chatgpt.com': r('US'),
    'api.openai.com': r('US'),
    'cdn.oaistatic.com': { name: 'DIRECT', chain: ['DIRECT'] },
    'datadog.com': { name: 'DIRECT', chain: ['DIRECT'] },
    'x.com': r('JP'),
  };
  const hosts = ['chatgpt.com', 'api.openai.com', 'cdn.oaistatic.com', 'datadog.com', 'x.com', 'nolog.com', 'x.com'];

  it('按线路分组，同线路与未知分开', () => {
    const d = computeDivergence('chatgpt.com', r('US'), hosts, (h) => routes[h]);
    expect(d.hasDivergence).toBe(true);
    expect(d.groups.map((g) => [g.route.name, g.hosts])).toEqual([
      ['DIRECT', ['cdn.oaistatic.com', 'datadog.com']],
      ['JP', ['x.com']],
    ]);
    expect(d.sameRoute).toEqual(['api.openai.com']);
    expect(d.unknown).toEqual(['nolog.com']);
  });

  it('主域名线路未知时列出全部分组，但不判定为分歧', () => {
    const d = computeDivergence('chatgpt.com', undefined, hosts, (h) => routes[h]);
    expect(d.hasDivergence).toBe(false);
    expect(d.groups.map((g) => g.route.name)).toEqual(['DIRECT', 'JP', 'US']);
  });

  it('全部同线路时没有分歧', () => {
    const d = computeDivergence('chatgpt.com', r('US'), ['api.openai.com'], (h) => routes[h]);
    expect(d.hasDivergence).toBe(false);
    expect(d.groups).toEqual([]);
  });
});

describe('badgeFor', () => {
  it('国家代码 + 分歧标记 + 可信度颜色', () => {
    expect(badgeFor('us', 'confirmed', true)).toEqual({ text: 'US!', color: '#16a34a' });
    expect(badgeFor(undefined, 'speculative', false)).toEqual({ text: '?', color: '#ca8a04' });
  });
});
