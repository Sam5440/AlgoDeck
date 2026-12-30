export default function manifest() {
  return {
    name: 'AlgoDeck —— 算法竞赛多平台工作台',
    short_name: 'AlgoDeck',
    description:
      'AtCoder / Codeforces / CF Gyms / 牛客 / 洛谷算法竞赛工作台：完整题面、样例、AI 中文翻译、浏览器内编译器与模拟赛，支持离线浏览。',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    lang: 'zh-CN',
    dir: 'ltr',
    background_color: '#f0f2f5',
    theme_color: '#f0f2f5',
    categories: ['education', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: '题库', url: '/problems', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: '比赛', url: '/contests', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
