import { describe, expect, it } from 'vitest';
import {
  NODE_IP_TTL_MS, TRACE_TTL_MS, badgeFor, computeDivergence, decide, nodeBookLearn, nodeBookLookup, traceCacheValid,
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
    let book = nodeBookLearn({}, 'US', 'INTL', '1.1.1.1', 0);
    expect(nodeBookLookup(book, 'US', 'INTL', NODE_IP_TTL_MS - 1).ip).toBe('1.1.1.1');
    expect(nodeBookLookup(book, 'US', 'INTL', NODE_IP_TTL_MS).ip).toBeUndefined();
    book = nodeBookLearn(book, 'JP', 'INTL', '2.2.2.2', NODE_IP_TTL_MS);
    expect(Object.keys(book)).toEqual(['JP']);
  });

  it('按目标地区区分：直连去国内和去海外的出口可以不同', () => {
    let book = nodeBookLearn({}, 'DIRECT', 'CN', '223.70.160.239', 0);
    book = nodeBookLearn(book, 'DIRECT', 'INTL', '138.75.41.69', 0);
    expect(nodeBookLookup(book, 'DIRECT', 'CN', 1).ip).toBe('223.70.160.239');
    expect(nodeBookLookup(book, 'DIRECT', 'INTL', 1).ip).toBe('138.75.41.69');
  });

  it('不知道目标地区且各地区 IP 不同时，不猜，只给候选', () => {
    let book = nodeBookLearn({}, 'DIRECT', 'CN', '223.70.160.239', 0);
    book = nodeBookLearn(book, 'DIRECT', 'INTL', '138.75.41.69', 0);
    expect(nodeBookLookup(book, 'DIRECT', undefined, 1)).toEqual({
      candidates: [{ region: 'CN', ip: '223.70.160.239' }, { region: 'INTL', ip: '138.75.41.69' }],
    });
  });

  it('只记录过一个地区，或各地区 IP 相同时，视为这条线路只有一个出口', () => {
    const one = nodeBookLearn({}, 'US', 'INTL', '1.1.1.1', 0);
    expect(nodeBookLookup(one, 'US', 'CN', 1).ip).toBe('1.1.1.1');
    expect(nodeBookLookup(one, 'US', undefined, 1).ip).toBe('1.1.1.1');
    const same = nodeBookLearn(one, 'US', 'CN', '1.1.1.1', 0);
    expect(nodeBookLookup(same, 'US', undefined, 1).ip).toBe('1.1.1.1');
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
