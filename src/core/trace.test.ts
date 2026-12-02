import { describe, expect, it } from 'vitest';
import { parseTrace } from './trace';

describe('parseTrace', () => {
  it('解析标准 trace 输出', () => {
    const text = 'fl=123f45\nh=chatgpt.com\nip=203.0.113.7\nts=1733100000.1\nvisit_scheme=https\nuag=Mozilla\ncolo=NRT\nloc=jp\ntls=TLSv1.3\n';
    expect(parseTrace(text)).toEqual({ ip: '203.0.113.7', loc: 'JP', colo: 'NRT' });
  });

  it('支持 IPv6', () => {
    expect(parseTrace('ip=2001:db8::1\nloc=US')).toEqual({ ip: '2001:db8::1', loc: 'US' });
  });

  it('loc=XX 视为未知', () => {
    expect(parseTrace('ip=1.2.3.4\nloc=XX')).toEqual({ ip: '1.2.3.4' });
  });

  it('不是 trace 的内容返回 null', () => {
    expect(parseTrace('<html><body>Access denied</body></html>')).toBeNull();
    expect(parseTrace('ip=not-an-ip')).toBeNull();
    expect(parseTrace('')).toBeNull();
  });
});
