/**
 * 开发用的 chrome.* 模拟层。
 * 只在 dev.html 里引入，不会打进扩展产物。
 * 目的：在没有扩展环境时也能看到真实界面、跑通检测流程。
 */

interface MockNode {
  id: string;
  parentId?: string;
  index?: number;
  title: string;
  url?: string;
  children?: MockNode[];
}

const FOLDERS: { path: string[]; items: [string, string][] }[] = [
  {
    path: ['书签栏', '技术', '前端'],
    items: [
      ['React 官方文档', 'https://react.dev/learn'],
      ['Vite 中文文档', 'https://cn.vite.dev/guide/'],
      ['TypeScript 手册', 'https://www.typescriptlang.org/docs/handbook/intro.html'],
      ['MDN CSS 参考', 'https://developer.mozilla.org/zh-CN/docs/Web/CSS'],
      ['Can I use', 'https://caniuse.com/'],
      ['某个已经下线的组件库', 'https://ui.example-legacy.dev/components'],
    ],
  },
  {
    path: ['书签栏', '技术', '后端'],
    items: [
      ['Node.js API', 'https://nodejs.org/api/'],
      ['PostgreSQL 文档', 'https://www.postgresql.org/docs/current/'],
      ['Redis 命令参考', 'https://redis.io/docs/latest/commands/'],
      ['旧版 API 网关文档', 'https://gateway.internal-docs.example.com/v1'],
      ['Nginx 配置手册', 'https://nginx.org/en/docs/'],
    ],
  },
  {
    path: ['书签栏', '技术', '工具'],
    items: [
      ['GitHub', 'https://github.com/'],
      ['正则表达式测试', 'https://regex101.com/'],
      ['JSON 格式化', 'https://jsonformatter.org/'],
      ['Crontab 生成器', 'https://crontab.guru/'],
      ['在线图片压缩', 'https://squoosh.app/'],
      ['已停止维护的工具', 'https://toolbox.old-project.io/'],
      ['Docker Hub', 'https://hub.docker.com/'],
    ],
  },
  {
    path: ['书签栏', '设计'],
    items: [
      ['Figma', 'https://www.figma.com/files'],
      ['Dribbble', 'https://dribbble.com/'],
      ['Coolors 配色', 'https://coolors.co/'],
      ['字体预览', 'https://fonts.google.com/'],
      ['图标库 Lucide', 'https://lucide.dev/icons/'],
    ],
  },
  {
    path: ['书签栏', '阅读'],
    items: [
      ['Hacker News', 'https://news.ycombinator.com/'],
      ['阮一峰的网络日志', 'https://www.ruanyifeng.com/blog/'],
      ['少数派', 'https://sspai.com/'],
      ['某篇收藏了很久的文章', 'https://blog.example-author.com/2021/03/hello-world'],
      ['掘金', 'https://juejin.cn/'],
      ['V2EX', 'https://www.v2ex.com/'],
    ],
  },
  {
    path: ['其他书签', '工作'],
    items: [
      ['内部 Wiki', 'https://wiki.example-corp.com/'],
      ['需求文档（已归档）', 'https://docs.example-corp.com/archive/2023'],
      ['Jenkins', 'https://ci.example-corp.com/'],
      ['监控面板', 'https://grafana.example-corp.com/d/overview'],
      ['旧版后台', 'https://admin.example-corp.com/login'],
    ],
  },
  {
    path: ['其他书签', '购物与生活'],
    items: [
      ['京东', 'https://www.jd.com/'],
      ['淘宝', 'https://www.taobao.com/'],
      ['豆瓣电影', 'https://movie.douban.com/'],
      ['12306', 'https://www.12306.cn/index/'],
      ['一家关掉的网店', 'https://shop.closed-store.example.com/'],
      ['天气预报', 'https://weather.com.cn/'],
    ],
  },
  {
    path: ['其他书签', '杂项'],
    items: [
      ['书签脚本示例', 'javascript:alert(document.title)'],
      ['本机调试页面', 'http://localhost:3000/'],
      ['路由器管理', 'http://192.168.1.1/'],
      ['一个失效的短链', 'https://t.cn/Rx8k2m'],
      ['PDF 阅读器', 'https://mozilla.github.io/pdf.js/web/viewer.html'],
    ],
  },
];

function buildTree(): MockNode[] {
  let counter = 0;
  const nextId = () => {
    counter += 1;
    return `mock-${counter}`;
  };

  const roots: MockNode[] = [
    { id: '1', parentId: '0', index: 0, title: '书签栏', children: [] },
    { id: '2', parentId: '0', index: 1, title: '其他书签', children: [] },
  ];
  const byPath = new Map<string, MockNode>();
  byPath.set('书签栏', roots[0]);
  byPath.set('其他书签', roots[1]);

  for (const group of FOLDERS) {
    const [rootName, ...rest] = group.path;
    const root = rootName === '书签栏' ? roots[0] : roots[1];
    let parent = root;
    const walked: string[] = [rootName];

    for (const name of rest) {
      walked.push(name);
      const key = walked.join('/');
      let node = byPath.get(key);
      if (!node) {
        node = {
          id: nextId(),
          parentId: parent.id,
          index: (parent.children ?? []).length,
          title: name,
          children: [],
        };
        parent.children = parent.children ?? [];
        parent.children.push(node);
        byPath.set(key, node);
      }
      parent = node;
    }

    for (const [title, url] of group.items) {
      parent.children = parent.children ?? [];
      parent.children.push({
        id: nextId(),
        parentId: parent.id,
        index: parent.children.length,
        title,
        url,
      });
    }
  }

  return [{ id: '0', title: '', children: roots }];
}

const TREE_KEY = 'bmk-mock:bookmarks';

/** 把树存进 localStorage，这样刷新页面能复现真实的重载行为 */
function persistTree(): void {
  localStorage.setItem(TREE_KEY, JSON.stringify(tree));
}

function loadTree(): MockNode[] {
  const raw = localStorage.getItem(TREE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as MockNode[];
    } catch (err) {
      console.warn('mock 书签树解析失败，重新生成', err);
    }
  }
  const fresh = buildTree();
  localStorage.setItem(TREE_KEY, JSON.stringify(fresh));
  return fresh;
}

const tree = loadTree();
const index = new Map<string, MockNode>();
const walk = (node: MockNode) => {
  index.set(node.id, node);
  for (const child of node.children ?? []) walk(child);
};
for (const node of tree) walk(node);

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return Math.abs(value);
}

/** 按 URL 稳定地决定这条会返回什么，让截图里各类状态都有 */
function scenarioFor(url: string): { status?: number; kind?: 'ok' | 'network' | 'timeout' } {
  const bucket = hash(url) % 100;
  if (bucket < 58) return { kind: 'ok', status: 200 };
  if (bucket < 76) return { status: 404 };
  if (bucket < 84) return { status: 403 };
  if (bucket < 90) return { status: 500 };
  if (bucket < 95) return { kind: 'timeout' };
  return { kind: 'network' };
}

async function mockFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input);
  const signal = init?.signal ?? undefined;
  const scenario = scenarioFor(url);
  const delay = 40 + (hash(url) % 260);

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, delay);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    });
  });

  if (scenario.kind === 'network') {
    throw new TypeError('Failed to fetch');
  }
  if (scenario.kind === 'timeout') {
    await new Promise((_, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
    return new Response(null, { status: 200 });
  }
  return new Response(null, { status: scenario.status ?? 200 });
}

const STORAGE_PREFIX = 'bmk-mock:store:';

function readStore(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const fullKey = localStorage.key(i);
    if (!fullKey?.startsWith(STORAGE_PREFIX)) continue;
    const raw = localStorage.getItem(fullKey);
    try {
      out[fullKey.slice(STORAGE_PREFIX.length)] = raw === null ? undefined : JSON.parse(raw);
    } catch (err) {
      console.warn('mock 存储解析失败', fullKey, err);
    }
  }
  return out;
}

function storageArea() {
  return {
    get: async (keys?: string | string[] | Record<string, unknown> | null) => {
      const store = readStore();
      if (keys === undefined || keys === null) return store;
      const list =
        typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const out: Record<string, unknown> = {};
      for (const key of list) {
        if (key in store) out[key] = store[key];
        else if (!Array.isArray(keys) && typeof keys === 'object' && keys !== null) {
          out[key] = (keys as Record<string, unknown>)[key];
        }
      }
      return out;
    },
    set: async (items: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(items)) {
        localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
      }
    },
    remove: async (key: string) => {
      localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
    },
    clear: async () => {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const fullKey = localStorage.key(i);
        if (fullKey?.startsWith(STORAGE_PREFIX)) keys.push(fullKey);
      }
      for (const key of keys) localStorage.removeItem(key);
    },
  };
}

function installMock(): void {
  const listeners: unknown[] = [];

  const bookmarks = {
    getTree: async () => tree,
    get: async (id: string) => {
      const node = index.get(id);
      if (!node) throw new Error(`Can't find bookmark for id.`);
      return [node];
    },
    getChildren: async (id: string) => index.get(id)?.children ?? [],
    create: async (details: { parentId?: string; title?: string; url?: string }) => {
      const parentId = details.parentId ?? '2';
      const parent = index.get(parentId);
      if (!parent) throw new Error('no parent');
      const node: MockNode = {
        id: `mock-${Math.random().toString(16).slice(2)}`,
        parentId,
        index: (parent.children ?? []).length,
        title: details.title ?? '',
        url: details.url,
        children: details.url ? undefined : [],
      };
      parent.children = parent.children ?? [];
      parent.children.push(node);
      index.set(node.id, node);
      persistTree();
      return node;
    },
    move: async (id: string, details: { parentId?: string; index?: number }) => {
      const node = index.get(id);
      if (!node) throw new Error('missing node');
      const oldParent = node.parentId ? index.get(node.parentId) : undefined;
      if (oldParent?.children) {
        oldParent.children = oldParent.children.filter((child) => child.id !== id);
      }
      const nextParent = details.parentId ? index.get(details.parentId) : undefined;
      if (nextParent) {
        nextParent.children = nextParent.children ?? [];
        nextParent.children.splice(details.index ?? nextParent.children.length, 0, node);
        node.parentId = nextParent.id;
      }
      persistTree();
      return node;
    },
    remove: async (id: string) => {
      const node = index.get(id);
      if (!node) throw new Error('missing node');
      const parent = node.parentId ? index.get(node.parentId) : undefined;
      if (parent?.children) parent.children = parent.children.filter((child) => child.id !== id);
      index.delete(id);
      persistTree();
    },
    onCreated: { addListener: (fn: unknown) => listeners.push(fn) },
    onRemoved: { addListener: (fn: unknown) => listeners.push(fn) },
  };

  const fake = {
    bookmarks,
    storage: {
      local: storageArea(),
      session: storageArea(),
      onChanged: { addListener: () => undefined },
    },
    action: { onClicked: { addListener: () => undefined }, setTitle: async () => undefined },
    tabs: { create: async () => undefined },
    runtime: {
      // 开发环境没有 chrome-extension:// 的本地图标缓存，借用第三方图标服务代替
      getURL: (file: string) => {
        if (file.startsWith('/_favicon/')) {
          const query = file.split('?')[1] ?? '';
          const pageUrl = new URLSearchParams(query).get('pageUrl') ?? '';
          try {
            return `https://icons.duckduckgo.com/ip3/${new URL(pageUrl).hostname}.ico`;
          } catch {
            return '';
          }
        }
        return file;
      },
      id: 'mock-extension',
      onInstalled: { addListener: () => undefined },
    },
  };

  (globalThis as unknown as { chrome: unknown }).chrome = fake;
  (globalThis as unknown as { fetch: typeof fetch }).fetch = mockFetch as typeof fetch;
}

installMock();
