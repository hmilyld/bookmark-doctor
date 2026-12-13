import { describe, expect, it } from 'vitest';
import { classify, PRESET_RULES } from './classify';
import { isCheckable, isPrivateHost, isSameSite } from './urls';

describe('classify', () => {
  it('404 在标准口径下是失效', () => {
    expect(classify({ status: 404 }, PRESET_RULES.standard).verdict).toBe('dead');
  });

  it('403 在标准口径下是可疑，宽松下是失效', () => {
    expect(classify({ status: 403 }, PRESET_RULES.standard).verdict).toBe('suspect');
    expect(classify({ status: 403 }, PRESET_RULES.loose).verdict).toBe('dead');
  });

  it('超时在严格口径下只是可疑', () => {
    expect(classify({ errorKind: 'timeout' }, PRESET_RULES.strict).verdict).toBe('suspect');
    expect(classify({ errorKind: 'timeout' }, PRESET_RULES.standard).verdict).toBe('dead');
  });

  it('200 但跳到别的站点算可疑', () => {
    expect(classify({ status: 200, crossHostRedirect: true }, PRESET_RULES.standard).verdict).toBe(
      'suspect',
    );
  });

  it('离线不参与判定', () => {
    expect(classify({ errorKind: 'offline' }, PRESET_RULES.loose).verdict).toBe('skipped');
  });

  it('5xx 在宽松口径下是失效', () => {
    expect(classify({ status: 503 }, PRESET_RULES.loose).verdict).toBe('dead');
  });

  it('429 在标准口径下是可疑', () => {
    expect(classify({ status: 429 }, PRESET_RULES.standard).verdict).toBe('suspect');
  });
});

describe('urls', () => {
  it('只检测 http 和 https', () => {
    expect(isCheckable('javascript:alert(1)')).toBe(false);
    expect(isCheckable('chrome://bookmarks')).toBe(false);
    expect(isCheckable('file:///C:/a.html')).toBe(false);
    expect(isCheckable('https://example.com')).toBe(true);
  });

  it('识别内网地址', () => {
    expect(isPrivateHost('localhost')).toBe(true);
    expect(isPrivateHost('127.0.0.1')).toBe(true);
    expect(isPrivateHost('192.168.1.10')).toBe(true);
    expect(isPrivateHost('172.20.0.3')).toBe(true);
    expect(isPrivateHost('nas')).toBe(true);
    expect(isPrivateHost('example.com')).toBe(false);
    expect(isPrivateHost('172.32.0.1')).toBe(false);
  });

  it('www 前缀不算跨站', () => {
    expect(isSameSite('https://www.example.com/a', 'https://example.com/b')).toBe(true);
    expect(isSameSite('https://a.com', 'https://b.com')).toBe(false);
  });
});
