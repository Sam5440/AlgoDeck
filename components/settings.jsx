'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { startNavProgress } from '@/components/NavigationProgress';

import {
  DEFAULT_AI_ASSIGN,
  DEFAULT_AI_PROVIDERS,
  normalizeAssign,
  normalizeProviders,
  providerReady,
} from '@/lib/ai-providers';
import {
  DEFAULT_THEME_CANDIDATES,
  DEFAULT_THEME_ID,
  findTheme,
  loadCustomThemes,
  mappedIdeTheme,
  nextCandidateTheme,
  normalizeThemeCandidates,
} from '@/lib/themes';
import { CONTEST_TYPES } from '@/lib/contest-type';
import { DEFAULT_HOME_LAYOUT } from '@/lib/home-presets.mjs';
import { DEFAULT_HOME_WEATHER, normalizeCfHandle, normalizeHomeWeather } from '@/lib/home-config.mjs';
import { DEFAULT_WIDGETS, normalizeHomeConfig } from '@/lib/home-grid.mjs';
import { DEFAULT_ZH_STYLE, normalizeTranslationStyle } from '@/lib/translation-style.mjs';
import { DEFAULT_ORIGIN_EMBED, normalizeOriginEmbed } from '@/lib/origin-bridge.mjs';
import { DEFAULT_UI_LAYOUT, normalizeUiLayout } from '@/lib/studio-layout.mjs';
import {
  DEFAULT_FESTIVAL_EFFECTS,
  DEFAULT_FESTIVAL_THEME,
  normalizeFestivalEffects,
  normalizeFestivalTheme,
} from '@/lib/festival-theme.mjs';
import {
  buildCustomFontsCss,
  DEFAULT_CUSTOM_FONTS,
  normalizeCustomFonts,
} from '@/lib/custom-fonts.mjs';
import { getUploadedFontFile } from '@/lib/custom-fonts-store';

// IDE 主题联动写入：动态 import 编译器偏好纯模块（浏览器端写入 localStorage，
// 并通知已打开的 CompilerDock 刷新）。binding = 'auto' 时随网页主题切换联动。
function syncIdeTheme(editorTheme) {
  let cancelled = false;
  import('@/lib/compiler/cp-settings').then(({ loadCpSettings, saveCpSettings }) => {
    if (cancelled || loadCpSettings().editorTheme === editorTheme) return;
    saveCpSettings({ editorTheme });
    window.dispatchEvent(new Event('ysc-cp-settings-changed'));
  }).catch(() => {});
  return () => { cancelled = true; };
}

/* ---------------- constants ---------------- */

export const CHANNELS = [
  { id: 'deepl', label: 'DeepL' },
  { id: 'youdao', label: '有道' },
  { id: 'caiyun', label: '彩云' },
  { id: 'iflyrec', label: '讯飞' },
  { id: 'ai', label: 'AI (CI翻译)' },
  { id: 'ai_custom', label: 'AI (用户自定义翻译)' },
];

// CI 管线在仓库里存档的渠道（'ai' 由 CI AI 翻译写入）
export const ARCHIVED_CHANNELS = ['deepl', 'youdao', 'caiyun', 'iflyrec'];

// 对照模式按此链逐段取首个有译文的渠道；AI (CI翻译) 默认居首
export const DEFAULT_PRIORITY = ['ai', 'deepl', 'caiyun', 'iflyrec', 'youdao'];

export const channelLabel = (id) => CHANNELS.find((c) => c.id === id)?.label || id;

export const DEFAULT_HOME_TYPES = CONTEST_TYPES.map((t) => t.id);

// 比赛日历默认勾选的站点：牛客、洛谷、AtCoder、Codeforces
export const DEFAULT_CALENDAR_SITES = ['ac.nowcoder.com', 'luogu.com.cn', 'atcoder.jp', 'codeforces.com'];

export const DEFAULT_CHAT = {
  // 默认对话来源：'deepseek' = DeepSeek 网页版（经扩展代理，无需 API Key）；'inline' = 站内 AI（自己的服务商）
  source: 'deepseek',
  // DeepSeek 网页模型：deepseek-chat / deepseek-reasoner / deepseek-search / deepseek-reasoner-search
  deepseekModel: 'deepseek-chat',
  includeStatement: true,
  includeCode: true,
  floatingButton: true,
  // AI 对话窗口默认与页面同级（不抢占上层、不挡窗口外操作）；开启后浮于页面浮层之上
  floatOnTop: false,
  includeSamples: true,
  includeRunErrors: true,
  // 默认对话模式（'chat' 普通问答 | 'agent' 可调用浏览器沙盒运行验证）；会话内可随时切换
  mode: 'chat',
};

export const DEFAULT_SETTINGS = {
  defaultChannel: 'deepl', // 旧字段：仅作向后兼容，新代码用 defaultZhChannel
  // 首次访问（无本机选择记录）时的题面语言模式：对照（原文 + 优先级链译文）
  defaultLangMode: 'both',
  // 每次重新打开网页时把题面语言/翻译渠道重置为下面的默认值（默认开启）
  resetLangOnLoad: true,
  // 默认翻译渠道：AI (CI翻译)。mode 为 zh 时直接使用；also 应用到对照模式的侧栏选择
  defaultZhChannel: 'ai',
  sidebarChannels: ['deepl', 'youdao', 'caiyun', 'iflyrec', 'ai', 'ai_custom'],
  zhPriority: DEFAULT_PRIORITY,
  zhStyle: DEFAULT_ZH_STYLE,
  // 旧版字段（v1.4 及以前的翻译 AI 表单、对话独立配置）已于 v1.5 抛弃，
  // 不再保留默认值；loadSettings 合并时直接丢弃存量，全局 AI 服务商是
  // 唯一的接口配置入口（设置 →「AI 服务商」）。
  // 全局 AI 服务商：接口地址/Key 只在这里配置，功能模块（翻译 / AI 对话 /
  // AI 代码补全）只能挑选服务商并覆盖模型。
  aiProviders: DEFAULT_AI_PROVIDERS,
  aiAssign: DEFAULT_AI_ASSIGN,
  // 题目页切换条（比赛含 ≥2 题时显示）：题目卡上方横向题目条 / 视口左侧中部悬浮题号竖条（正文全区预留空间）
  topSwitcher: true,
  letterRail: true,
  // 首页「最新比赛」展示的比赛类型（CONTEST_TYPES 子集）
  homeContestTypes: DEFAULT_HOME_TYPES,
  // 自定义首页 HTML、CF 用户与天气组件默认参数
  homeLayout: DEFAULT_HOME_LAYOUT,
  homeLayoutMode: 'visual',
  homeWidgets: DEFAULT_WIDGETS,
  homeCfHandle: '',
  homeWeather: DEFAULT_HOME_WEATHER,
  // 界面外观：默认亮色 Studio Nova；也可切内置 dark/light/eink 或其他模板/自定义主题 id（lib/themes.js）
  theme: DEFAULT_THEME_ID,
  // 顶栏右上角快速切换候选列表：默认含 Studio Nova 亮色、暗色与墨水屏
  themeCandidates: DEFAULT_THEME_CANDIDATES,
  // 节日动效主题叠加：'newyear'（默认，2027 元旦风格 + 灯笼/鞭炮/礼花）| 'off'（关闭）
  festivalTheme: DEFAULT_FESTIVAL_THEME,
  // 元旦动效层次：'full'（含轻柔礼花与金箔）| 'subtle'（仅灯笼、鞭炮与元旦配色风格）
  festivalEffects: DEFAULT_FESTIVAL_EFFECTS,
  // 站点前端布局模式：'studio'（LeetCode 风格可拖拽多面板工作台，默认）| 'classic'（经典单栏 + 右侧滑出 IDE）
  uiLayout: DEFAULT_UI_LAYOUT,
  // IDE（Monaco）编辑器主题与网页外观的绑定：'auto' = 跟随网页主题映射，
  // 'manual' = 在编译器设置 / /ide 编辑器设置中自选，切换网页主题不再联动
  ideThemeBinding: 'auto',
  // 全局自定义 CSS：叠加在当前主题之上（所有页面生效）
  customCss: '',
  // 自定义字体库与分模块字体分配（上传字体二进制存 IndexedDB，元数据与 URL 存此处）
  customFonts: DEFAULT_CUSTOM_FONTS,
  // AI 对话（题目页悬浮窗）
  chat: DEFAULT_CHAT,
  // PWA 离线题库：后台自动保存最近 N 场比赛的全部题目页（OfflineCacheSection 可调）
  offlineLimit: 100,
  // 牛客题目默认开启翻译：开 = 跟随上方「默认题面语言」；关 = 打开牛客题目时
  // 默认只显示原文（牛客绝大多数为官方中文题面），可用左下角「译」浮标临时切换
  nowcoderTranslate: true,
  // 比赛日历：显示「今天前 N 天 ~ 后 M 天」的比赛；站点筛选（Clist resource 域名）
  calendarDaysBefore: 3,
  calendarDaysAfter: 15,
  calendarSites: DEFAULT_CALENDAR_SITES,
  // 题目页原站内嵌与扩展一键提交
  originEmbed: DEFAULT_ORIGIN_EMBED,
};

const LANG_KEY = 'stmt-lang-v2';
const SETTINGS_KEY = 'stmt-settings-v1';

const LANG_CHANNELS = ['deepl', 'youdao', 'caiyun', 'iflyrec', 'ai', 'ai_custom'];

// 语言记录迁移版本：v1.1 时代 'ai' 指用户自定义翻译，v1.1.1 起 id 改为 ai_custom。
// 旧实现永久重映射 channel==='ai' → 'ai_custom'，导致「AI (CI翻译)」的选择每次
// 刷新都被改写为自定义翻译（渠道选择 bug 的根因）。现在只对无迁移标记的
// v1.1 存量执行一次，之后一律原样信任：'ai' = CI 翻译。
const LANG_MIGRATION = 2;

function migrateLangRecord(v) {
  if (v.channel === 'ai') v.channel = 'ai_custom';
  return { ...v, m: LANG_MIGRATION };
}

function loadLang(defaultChannel, defaultMode = 'both') {
  try {
    const raw = window.localStorage.getItem(LANG_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (v && ['en', 'zh', 'both'].includes(v.mode) && typeof v.channel === 'string') {
        if (v.m !== LANG_MIGRATION) {
          // 一次性迁移并写回标记；此后记录被原样信任
          const migrated = migrateLangRecord(v);
          try {
            window.localStorage.setItem(LANG_KEY, JSON.stringify(migrated));
          } catch {}
          return migrated;
        }
        return v;
      }
    }
    const legacy = window.localStorage.getItem('stmt-lang');
    if (legacy === 'zh') return { mode: 'zh', channel: defaultChannel };
    if (legacy === 'both') return { mode: 'both', channel: defaultChannel };
  } catch {}
  return { mode: defaultMode, channel: defaultChannel };
}

function loadSettings() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      const { ai: _legacyAi, ...rest } = v;
      const chat = { ...DEFAULT_CHAT };
      for (const key of Object.keys(DEFAULT_CHAT)) {
        if (typeof DEFAULT_CHAT[key] === 'boolean' && typeof v.chat?.[key] === 'boolean') {
          chat[key] = v.chat[key];
        }
      }
      if (v.chat?.mode === 'agent') chat.mode = 'agent';
      if (v.chat?.source === 'inline' || v.chat?.source === 'deepseek') chat.source = v.chat.source;
      if (['deepseek-chat', 'deepseek-reasoner', 'deepseek-search', 'deepseek-reasoner-search'].includes(v.chat?.deepseekModel)) {
        chat.deepseekModel = v.chat.deepseekModel;
      }
      const merged = {
        ...DEFAULT_SETTINGS,
        ...rest,
        chat,
        zhStyle: normalizeTranslationStyle(v.zhStyle),
        homeContestTypes: Array.isArray(v.homeContestTypes) ? v.homeContestTypes : DEFAULT_HOME_TYPES,
        ...normalizeHomeConfig(v),
        homeCfHandle: normalizeCfHandle(v.homeCfHandle),
        homeWeather: normalizeHomeWeather(v.homeWeather),
        calendarSites: Array.isArray(v.calendarSites) ? v.calendarSites : DEFAULT_CALENDAR_SITES,
        themeCandidates: normalizeThemeCandidates(v.themeCandidates),
        festivalTheme: normalizeFestivalTheme(v.festivalTheme),
        festivalEffects: normalizeFestivalEffects(v.festivalEffects),
        uiLayout: normalizeUiLayout(v.uiLayout),
        originEmbed: normalizeOriginEmbed(v.originEmbed),
        customFonts: normalizeCustomFonts(v.customFonts),
      };
      const saved = (Array.isArray(merged.zhPriority) ? merged.zhPriority : []).filter(
        (id) => ARCHIVED_CHANNELS.includes(id) || id === 'ai',
      );
      merged.zhPriority = saved.includes('ai')
        ? [...saved, ...ARCHIVED_CHANNELS.filter((id) => !saved.includes(id))]
        : ['ai', ...saved, ...ARCHIVED_CHANNELS.filter((id) => !saved.includes(id))];
      merged.sidebarChannels = [
        ...new Set([...(Array.isArray(merged.sidebarChannels) ? merged.sidebarChannels : []), 'ai', 'ai_custom']),
      ];
      // 旧「默认翻译渠道」字段迁移：v1.3 及以前从未提供过 defaultChannel 的设置
      // 入口，存量值全是当年硬编码默认值 'deepl'，并非用户选择——不可继承
      // （否则老用户默认渠道会落到 DeepL 而不是 CI 翻译）。一律重置为 CI 翻译。
      delete merged.defaultChannel;
      if (!merged.defaultZhChannel || !LANG_CHANNELS.includes(merged.defaultZhChannel)) {
        merged.defaultZhChannel = 'ai';
      }
      // 旧版「比赛题目页视图 = 整页阅读」偏好迁移：此前选整页的用户默认关闭两类切换条
      if (v.topSwitcher === undefined) merged.topSwitcher = v.contestView !== 'full';
      if (v.letterRail === undefined) merged.letterRail = v.contestView !== 'full';
      // 全局 AI 服务商结构归一（脏数据容错）
      merged.aiProviders = normalizeProviders(merged.aiProviders);
      merged.aiAssign = {
        ...DEFAULT_AI_ASSIGN,
        ...(v.aiAssign || {}),
        translation: normalizeAssign(v.aiAssign?.translation),
        chat: normalizeAssign(v.aiAssign?.chat),
        completion: normalizeAssign(v.aiAssign?.completion),
      };
      return merged;
    }
  } catch {}
  return DEFAULT_SETTINGS;
}

/** 注入/移除一个受控 <style> 节点（主题 CSS / 全局自定义 CSS 共用）。 */
function ensureStyleEl(id, css) {
  let el = document.getElementById(id);
  if (!css) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('style');
    el.id = id;
    const userStyle = id === 'ac-theme-css' ? document.getElementById('ac-user-css') : null;
    document.head.insertBefore(el, userStyle);
  }
  if (el.textContent !== css) el.textContent = css;
}

/* ---------------- context ---------------- */

const SettingsContext = createContext(null);

export function useSettings() {
  return useContext(SettingsContext);
}

export function SettingsProvider({ children }) {
  const router = useRouter();
  const [settings, setSettingsState] = useState(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [lang, setLangState] = useState({ mode: 'both', channel: DEFAULT_SETTINGS.defaultZhChannel });
  const [customThemes, setCustomThemes] = useState([]);
  const [customFontStatus, setCustomFontStatus] = useState({});
  const [fontSyncNonce, setFontSyncNonce] = useState(0);
  const loadedFontFacesRef = useRef(new Map());
  // 用户在哪个页面上手动切换过题面语言（用于「牛客默认不翻译」的单页覆盖）
  const [pickedPath, setPickedPath] = useState(null);

  useEffect(() => {
    const s = loadSettings();
    setSettingsState(s);
    setCustomThemes(loadCustomThemes());
    setSettingsLoaded(true);
    // 每次打开网页重置为默认翻译（可关）：默认语言模式 + 默认翻译渠道（CI 翻译）
    if (s.resetLangOnLoad) {
      const ch = LANG_CHANNELS.includes(s.defaultZhChannel) ? s.defaultZhChannel : 'ai';
      setLangState({ mode: ['en', 'zh', 'both'].includes(s.defaultLangMode) ? s.defaultLangMode : 'both', channel: ch });
      try {
        window.localStorage.setItem(LANG_KEY, JSON.stringify({ mode: s.defaultLangMode || 'both', channel: ch }));
      } catch {}
    } else {
      setLangState(loadLang(LANG_CHANNELS.includes(s.defaultZhChannel) ? s.defaultZhChannel : 'ai', s.defaultLangMode));
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 界面外观 → <html>：内置主题走类名；模板/自定义主题走 data-theme 属性 +
  // 注入 <style id="ac-theme-css">。base 类始终保留（dark: 变体 / eink 特例）。
  // 绑定为 auto 时同步联动 IDE（Monaco）主题（含程序化换肤，如保存自定义主题即应用）。
  useEffect(() => {
    if (!settingsLoaded) return;
    const theme = findTheme(settings.theme, customThemes) || findTheme(DEFAULT_THEME_ID, customThemes);
    const root = document.documentElement;
    root.classList.toggle('dark', theme.base === 'dark');
    root.classList.toggle('eink', theme.base === 'eink');
    const css = theme.kind === 'builtin' ? '' : theme.css || '';
    if (!css) root.removeAttribute('data-theme');
    else if (root.dataset.theme !== theme.id) root.dataset.theme = theme.id;
    ensureStyleEl('ac-theme-css', css);
    if ((settings.ideThemeBinding || 'auto') === 'auto') return syncIdeTheme(mappedIdeTheme(theme.id, customThemes));
  }, [settingsLoaded, settings.theme, customThemes, settings.ideThemeBinding]);

  // 全局自定义 CSS → <style id="ac-user-css">，叠加在主题之上
  useEffect(() => {
    if (settingsLoaded) ensureStyleEl('ac-user-css', settings.customCss || '');
  }, [settingsLoaded, settings.customCss]);

  // 布局模式 → <html data-ui-layout="studio|classic">
  useEffect(() => {
    if (!settingsLoaded) return;
    document.documentElement.dataset.uiLayout = normalizeUiLayout(settings.uiLayout);
  }, [settingsLoaded, settings.uiLayout]);

  // 节日动效主题 → <html data-festival="newyear">（关闭时移除属性，叠加在任意当前主题之上）
  useEffect(() => {
    if (!settingsLoaded) return;
    const mode = normalizeFestivalTheme(settings.festivalTheme);
    if (mode === 'off') document.documentElement.removeAttribute('data-festival');
    else if (document.documentElement.dataset.festival !== mode) document.documentElement.dataset.festival = mode;
  }, [settingsLoaded, settings.festivalTheme]);

  // 自定义字体引擎：注入 @font-face / 分模块 CSS 变量 / 外链样式表，并从 IndexedDB 加载本地上传字体
  useEffect(() => {
    if (!settingsLoaded || typeof document === 'undefined') return undefined;
    let cancelled = false;
    const cfg = normalizeCustomFonts(settings.customFonts);
    const { css, stylesheetUrls } = buildCustomFontsCss(cfg);
    ensureStyleEl('ac-custom-fonts-css', css);

    // 同步外链 CSS 样式表（如 Google Fonts）
    const wantedSheets = new Set(stylesheetUrls);
    const existingLinks = Array.from(document.head.querySelectorAll('link[data-ac-custom-font-link="true"]'));
    const existingMap = new Map();
    for (const link of existingLinks) {
      const href = link.getAttribute('data-ac-custom-font-href') || '';
      if (!wantedSheets.has(href)) {
        link.remove();
      } else {
        existingMap.set(href, link);
      }
    }

    const notifyFontsReady = () => {
      if (cancelled || typeof window === 'undefined') return;
      window.dispatchEvent(new Event('ac-custom-fonts-updated'));
    };

    const nextStatus = {};
    for (const font of cfg.fonts) {
      if (font.source === 'url' && font.urlKind === 'css') {
        nextStatus[font.id] = existingMap.has(font.url) ? 'ready' : 'loading';
      } else {
        nextStatus[font.id] = 'loading';
      }
    }
    setCustomFontStatus(nextStatus);

    for (const url of stylesheetUrls) {
      if (existingMap.has(url)) continue;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = url;
      link.setAttribute('data-ac-custom-font-link', 'true');
      link.setAttribute('data-ac-custom-font-href', url);
      link.onload = () => {
        if (cancelled) return;
        setCustomFontStatus((prev) => {
          const patch = { ...prev };
          for (const f of cfg.fonts) {
            if (f.source === 'url' && f.urlKind === 'css' && f.url === url) patch[f.id] = 'ready';
          }
          return patch;
        });
        notifyFontsReady();
      };
      link.onerror = () => {
        if (cancelled) return;
        setCustomFontStatus((prev) => {
          const patch = { ...prev };
          for (const f of cfg.fonts) {
            if (f.source === 'url' && f.urlKind === 'css' && f.url === url) patch[f.id] = 'error';
          }
          return patch;
        });
      };
      document.head.appendChild(link);
    }

    // 清理已删除上传字体的 FontFace
    const loadedMap = loadedFontFacesRef.current;
    const uploadIds = new Set(cfg.fonts.filter((f) => f.source === 'upload').map((f) => f.id));
    for (const [id, entry] of Array.from(loadedMap.entries())) {
      if (!uploadIds.has(id)) {
        try { document.fonts?.delete?.(entry.face); } catch {}
        loadedMap.delete(id);
      }
    }

    // 异步加载上传字体与直链字体
    (async () => {
      for (const font of cfg.fonts) {
        if (cancelled) return;
        if (font.source === 'upload') {
          const prevLoaded = loadedMap.get(font.id);
          if (prevLoaded && prevLoaded.nonce === fontSyncNonce && prevLoaded.family === font.family) {
            setCustomFontStatus((prev) => ({ ...prev, [font.id]: 'ready' }));
            continue;
          }
          try {
            const record = await getUploadedFontFile(font.id);
            if (cancelled) return;
            if (!record?.buffer) {
              if (prevLoaded) {
                try { document.fonts?.delete?.(prevLoaded.face); } catch {}
                loadedMap.delete(font.id);
              }
              setCustomFontStatus((prev) => ({ ...prev, [font.id]: 'missing' }));
              continue;
            }
            if (typeof FontFace !== 'undefined' && document.fonts) {
              if (prevLoaded) {
                try { document.fonts.delete(prevLoaded.face); } catch {}
                loadedMap.delete(font.id);
              }
              const face = new FontFace(font.family, record.buffer);
              await face.load();
              if (cancelled) return;
              document.fonts.add(face);
              loadedMap.set(font.id, { face, family: font.family, nonce: fontSyncNonce });
            }
            setCustomFontStatus((prev) => ({ ...prev, [font.id]: 'ready' }));
          } catch {
            if (!cancelled) setCustomFontStatus((prev) => ({ ...prev, [font.id]: 'error' }));
          }
        } else if (font.source === 'url' && font.urlKind === 'font') {
          try {
            if (document.fonts?.load) {
              await document.fonts.load(`16px "${font.family}"`);
            }
            if (!cancelled) setCustomFontStatus((prev) => ({ ...prev, [font.id]: 'ready' }));
          } catch {
            if (!cancelled) setCustomFontStatus((prev) => ({ ...prev, [font.id]: 'error' }));
          }
        }
      }
      notifyFontsReady();
    })();

    return () => {
      cancelled = true;
    };
  }, [settingsLoaded, settings.customFonts, fontSyncNonce]);

  const setSettings = (next) => {
    setSettingsState((prev) => {
      const merged = typeof next === 'function' ? next(prev) : { ...prev, ...next };
      try {
        window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
      } catch {}
      return merged;
    });
  };

  const setLang = (next) => {
    if (typeof window !== 'undefined') setPickedPath(window.location.pathname);
    setLangState((prev) => {
      const v = typeof next === 'function' ? next(prev) : next;
      try {
        window.localStorage.setItem(LANG_KEY, JSON.stringify(v));
      } catch {}
      return v;
    });
  };

  const reloadCustomThemes = useCallback(() => setCustomThemes(loadCustomThemes()), []);
  const refreshCustomFonts = useCallback(() => setFontSyncNonce((n) => n + 1), []);
  const value = {
    lang,
    setLang,
    settings,
    setSettings,
    pickedPath,
    customThemes,
    reloadCustomThemes,
    customFontStatus,
    refreshCustomFonts,
    openSettings: (hash) => (location.pathname !== '/settings' && startNavProgress(), router.push(hash ? `/settings#${hash}` : '/settings')),
    // 翻译模块接口是否就绪（全局服务商已配置 baseUrl + Key 或本机免 Key 服务）
    aiReady: !!(
      settings.aiProviders &&
      settings.aiProviders.list.some((p) => providerReady(p))
    ),
  };

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

/**
 * 题面实际使用的语言：牛客题目且关闭了「牛客默认翻译」时，默认显示原文；
 * 用户在当前页面通过「译」浮标手动切换过则以其选择为准。
 * @param {string} [platform] 题目平台
 */
export function useProblemLang(platform) {
  const { lang, settings, pickedPath } = useContext(SettingsContext);
  const pathname = usePathname();
  if (platform === 'nowcoder' && settings.nowcoderTranslate === false && pickedPath !== pathname) {
    return { ...lang, mode: 'en' };
  }
  return lang;
}

/* ---------------- gear button (top-right, in SiteHeader) ---------------- */

function GearIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

export function LayoutToggleGroup({ compact = false }) {
  const { settings, setSettings } = useSettings();
  const mode = normalizeUiLayout(settings.uiLayout);
  const pick = (next) => {
    if (next === mode) return;
    setSettings({ uiLayout: next });
  };
  return (
    <div
      role="group"
      aria-label="布局模式切换"
      className="bg-muted/80 border-border inline-flex shrink-0 items-center gap-0.5 rounded-[8px] border p-[2px]"
    >
      <button
        type="button"
        data-layout-switch="studio"
        aria-pressed={mode === 'studio'}
        onClick={() => pick('studio')}
        title="工作台布局（LeetCode 风格可拖拽多面板，支持全屏与恢复）"
        className={`inline-flex h-[26px] items-center gap-1 rounded-[6px] px-2 text-xs font-medium transition-colors ${
          mode === 'studio'
            ? 'bg-card dark:bg-accent text-foreground shadow-xs'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        <svg className="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="9" y1="3" x2="9" y2="21" />
          <line x1="16" y1="3" x2="16" y2="21" />
          <line x1="9" y1="13" x2="16" y2="13" />
        </svg>
        {!compact && <span>工作台</span>}
      </button>
      <button
        type="button"
        data-layout-switch="classic"
        aria-pressed={mode === 'classic'}
        onClick={() => pick('classic')}
        title="经典布局（居中阅读 + 右侧滑出 IDE）"
        className={`inline-flex h-[26px] items-center gap-1 rounded-[6px] px-2 text-xs font-medium transition-colors ${
          mode === 'classic'
            ? 'bg-card dark:bg-accent text-foreground shadow-xs'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        <svg className="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="12" y1="3" x2="12" y2="21" />
        </svg>
        {!compact && <span>经典</span>}
      </button>
    </div>
  );
}

export function SettingsGearButton() {
  return (
    <Link
      href="/settings"
      prefetch={false}
      title="设置"
      aria-label="设置"
      className="text-muted-foreground hover:text-foreground inline-flex size-8 items-center justify-center rounded-md border bg-card transition-colors"
    >
      <GearIcon className="size-4" />
    </Link>
  );
}

/* ---------------- theme quick toggle (top-right, in SiteHeader) ---------------- */

const THEME_ICONS = {
  'studio-light': SunIcon,
  'studio-dark': MoonIcon,
  'onedark-dark': MoonIcon,
  'onedark-light': SunIcon,
  dark: MoonIcon,
  light: SunIcon,
  eink: EinkIcon,
};

function PaletteIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
      <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
      <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
      <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
    </svg>
  );
}

export function ThemeToggleButton() {
  const { settings, setSettings, customThemes } = useSettings();
  const candidates = normalizeThemeCandidates(settings.themeCandidates, customThemes);
  const cur = findTheme(settings.theme, customThemes) || findTheme(DEFAULT_THEME_ID, customThemes);
  const Icon = THEME_ICONS[cur.id] || PaletteIcon;
  return (
    <button
      type="button"
      onClick={() => {
        const next = nextCandidateTheme(settings.theme, candidates, customThemes);
        if (!next) return;
        setSettings({ theme: next.id });
      }}
      title={`外观：${cur.label}（点击在 ${candidates.length} 个候选主题间切换，管理候选列表见设置）`}
      aria-label={`界面外观：${cur.label}，点击切换`}
      className="text-muted-foreground hover:text-foreground inline-flex size-8 items-center justify-center rounded-md border bg-card transition-colors"
    >
      <Icon className="size-4" />
    </button>
  );
}

function MoonIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function SunIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function EinkIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="2.5" width="14" height="19" rx="2" />
      <path d="M9 7h6M9 11h6M9 15h4" />
    </svg>
  );
}
