import { describe, expect, it } from 'vitest';
import { isCloudflare, normalizeHeaders, parseCdnEdge } from './cdn';

const h = (o: Record<string, string>) => normalizeHeaders(Object.entries(o).map(([name, value]) => ({ name, value })));

describe('isCloudflare', () => {
  it('cf-ray 或 server: cloudflare 都算', () => {
    expect(isCloudflare(h({ 'CF-RAY': '8d2f-NRT' }))).toBe(true);
    expect(isCloudflare(h({ Server: 'cloudflare' }))).toBe(true);
    expect(isCloudflare(h({ Server: 'nginx' }))).toBe(false);
  });
});

describe('parseCdnEdge', () => {
  it('Cloudflare', () => {
    expect(parseCdnEdge(h({ 'cf-ray': '8d2f6a1b9c3e4f5a-NRT' }))).toEqual({
      provider: 'Cloudflare', code: 'NRT', city: '东京', countryCode: 'JP',
    });
  });

  it('CloudFront', () => {
    expect(parseCdnEdge(h({ 'x-amz-cf-pop': 'HKG62-C1' }))).toMatchObject({ provider: 'CloudFront', code: 'HKG', countryCode: 'HK' });
  });

  it('Fastly 取最后一个（离用户最近的）缓存节点', () => {
    expect(parseCdnEdge(h({ 'x-served-by': 'cache-iad-kiad7000025-IAD, cache-nrt-rjtf7700042-NRT' }))).toMatchObject({
      provider: 'Fastly', code: 'NRT',
    });
  });

  it('Vercel', () => {
    expect(parseCdnEdge(h({ 'x-vercel-id': 'hnd1::iad1::abcde-1733100000-1' }))).toMatchObject({ provider: 'Vercel', code: 'HND' });
  });

  it('未知机场代码只保留代码', () => {
    expect(parseCdnEdge(h({ 'cf-ray': 'abc-ZZZ' }))).toEqual({ provider: 'Cloudflare', code: 'ZZZ' });
  });

  it('认不出 CDN 返回 null', () => {
    expect(parseCdnEdge(h({ server: 'nginx' }))).toBeNull();
  });
});
