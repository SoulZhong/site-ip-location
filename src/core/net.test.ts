import { describe, expect, it } from 'vitest';
import { flagEmoji, ipVersion, isLocalHost, isWebUrl } from './net';

describe('isLocalHost', () => {
  it.each(['localhost', 'app.localhost', 'nas.local', 'router.lan', 'nas', '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.1.1', '100.64.0.1', '[::1]', 'fe80::1', 'fd12:3456::1'])(
    '%s 是本地主机', (host) => expect(isLocalHost(host)).toBe(true),
  );
  it.each(['chatgpt.com', '8.8.8.8', '172.32.0.1', '2001:4860::8888'])(
    '%s 不是本地主机', (host) => expect(isLocalHost(host)).toBe(false),
  );
});

describe('misc', () => {
  it('isWebUrl', () => {
    expect(isWebUrl('https://a.com/')).toBe(true);
    expect(isWebUrl('chrome://extensions')).toBe(false);
    expect(isWebUrl('file:///tmp/a.html')).toBe(false);
  });
  it('ipVersion', () => {
    expect(ipVersion('1.2.3.4')).toBe(4);
    expect(ipVersion('2001:db8::1')).toBe(6);
  });
  it('flagEmoji', () => {
    expect(flagEmoji('us')).toBe('🇺🇸');
    expect(flagEmoji(undefined)).toBe('🌐');
  });
});

describe('countryFromName', () => {
  it('读出节点名中的国旗', async () => {
    const { countryFromName } = await import('./net');
    expect(countryFromName('🇯🇵 东京 01')).toBe('JP');
    expect(countryFromName('香港 IPLC 🇭🇰')).toBe('HK');
    expect(countryFromName('US-01')).toBeUndefined();
  });
});

describe('extractIp', () => {
  it('从各种回显格式中取出 IP', async () => {
    const { extractIp } = await import('./net');
    expect(extractIp('223.70.160.239\n')).toBe('223.70.160.239');
    expect(extractIp('当前 IP：223.70.160.239  来自于：中国 北京')).toBe('223.70.160.239');
    expect(extractIp('{"ret":"ok","data":{"ip":"1.2.3.4","location":["中国"]}}')).toBe('1.2.3.4');
    expect(extractIp('Current IP Address: 8.8.8.8')).toBe('8.8.8.8');
    expect(extractIp('2001:db8::1')).toBe('2001:db8::1');
    expect(extractIp('version 1.2.3.400')).toBeUndefined();
    expect(extractIp('<html>403</html>')).toBeUndefined();
  });
});
