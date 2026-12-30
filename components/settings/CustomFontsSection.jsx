'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Link2,
  LoaderCircle,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';

import { useSettings } from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  addCustomFont,
  ALLOWED_FONT_EXTENSIONS,
  FONT_MODULES,
  fontStackForEntry,
  formatFontFileSize,
  generateFontId,
  inferCssFamilyFromUrl,
  inferFontFormat,
  inferFontNameFromFile,
  inferUrlKind,
  isAllowedFontFileName,
  MAX_CUSTOM_FONTS,
  MAX_FONT_FILE_BYTES,
  normalizeCustomFonts,
  removeCustomFont,
  renameCustomFont,
  resetAllModuleFonts,
  resolveModuleFontStack,
  setModuleFont,
  validateFontUrl,
} from '@/lib/custom-fonts.mjs';
import {
  deleteUploadedFontFile,
  saveUploadedFontFile,
} from '@/lib/custom-fonts-store';
import { toast } from '@/lib/toast';
import { Group, inputCls, Pad, Row, SegButtons } from './controls';

const STATUS_META = {
  ready: {
    label: '已就绪',
    icon: CheckCircle2,
    cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  },
  loading: {
    label: '加载中',
    icon: LoaderCircle,
    cls: 'bg-muted text-muted-foreground',
  },
  missing: {
    label: '需重新上传',
    icon: AlertCircle,
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  error: {
    label: '加载异常',
    icon: AlertCircle,
    cls: 'bg-destructive/12 text-destructive',
  },
};

export default function CustomFontsSection() {
  const { settings, setSettings, customFontStatus = {}, refreshCustomFonts } = useSettings();
  const cfg = useMemo(() => normalizeCustomFonts(settings.customFonts), [settings.customFonts]);

  const [addMode, setAddMode] = useState('upload'); // 'upload' | 'url'
  const [uploadName, setUploadName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [urlInput, setUrlInput] = useState('');
  const [urlName, setUrlName] = useState('');
  const [urlKindChoice, setUrlKindChoice] = useState('auto'); // 'auto' | 'font' | 'css'
  const [cssFamilyInput, setCssFamilyInput] = useState('');
  const [formError, setFormError] = useState('');

  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [replacingId, setReplacingId] = useState(null);

  const fileInputRef = useRef(null);
  const replaceInputRef = useRef(null);

  const inferredKind = useMemo(() => inferUrlKind(urlInput), [urlInput]);
  const effectiveUrlKind = urlKindChoice === 'auto' ? inferredKind : urlKindChoice;
  const inferredFamily = useMemo(() => inferCssFamilyFromUrl(urlInput), [urlInput]);

  const moduleUsageCount = useMemo(() => {
    const counts = new Map();
    for (const mod of FONT_MODULES) {
      const fid = cfg.modules[mod.id];
      if (fid) counts.set(fid, (counts.get(fid) || 0) + 1);
    }
    return counts;
  }, [cfg.modules]);

  const assignedModuleCount = useMemo(
    () => FONT_MODULES.filter((m) => Boolean(cfg.modules[m.id])).length,
    [cfg.modules],
  );

  const updateFontsConfig = (updater) => {
    setSettings((prev) => {
      const current = normalizeCustomFonts(prev.customFonts);
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, customFonts: normalizeCustomFonts(next) };
    });
  };

  const handleUploadFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setFormError('');
    setUploading(true);
    try {
      let current = cfg;
      let addedCount = 0;
      const errors = [];

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        if (current.fonts.length >= MAX_CUSTOM_FONTS) {
          errors.push(`已达字体数量上限（${MAX_CUSTOM_FONTS} 个）`);
          break;
        }
        if (!isAllowedFontFileName(file.name)) {
          errors.push(`${file.name}：仅支持 ${ALLOWED_FONT_EXTENSIONS.join(' / ')} 格式`);
          continue;
        }
        if (file.size > MAX_FONT_FILE_BYTES) {
          errors.push(`${file.name}：文件超过 25 MB 上限`);
          continue;
        }
        const buffer = await file.arrayBuffer();
        const id = generateFontId();
        const displayName =
          files.length === 1 && uploadName.trim()
            ? uploadName.trim()
            : inferFontNameFromFile(file.name);
        const res = addCustomFont(current, {
          id,
          source: 'upload',
          name: displayName,
          fileName: file.name,
          fileSize: file.size,
          format: inferFontFormat(file.name),
          addedAt: Date.now(),
        });
        if (!res.ok) {
          errors.push(`${file.name}：${res.error}`);
          continue;
        }
        await saveUploadedFontFile(res.font.id, buffer, {
          fileName: file.name,
          mimeType: file.type || '',
          size: file.size,
        });
        current = res.config;
        addedCount += 1;
      }

      if (addedCount > 0) {
        updateFontsConfig(current);
        refreshCustomFonts?.();
        setUploadName('');
        toast.success(addedCount === 1 ? '已添加 1 个本地字体' : `已添加 ${addedCount} 个本地字体`);
      }
      if (errors.length) {
        setFormError(errors.join('；'));
      }
    } catch (error) {
      setFormError(error?.message || '上传字体失败，请重试');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleReplaceFile = async (file) => {
    if (!file || !replacingId) return;
    setFormError('');
    if (!isAllowedFontFileName(file.name)) {
      setFormError(`仅支持 ${ALLOWED_FONT_EXTENSIONS.join(' / ')} 格式`);
      setReplacingId(null);
      return;
    }
    if (file.size > MAX_FONT_FILE_BYTES) {
      setFormError('文件超过 25 MB 上限');
      setReplacingId(null);
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      await saveUploadedFontFile(replacingId, buffer, {
        fileName: file.name,
        mimeType: file.type || '',
        size: file.size,
      });
      updateFontsConfig((current) => ({
        ...current,
        fonts: current.fonts.map((f) =>
          f.id === replacingId
            ? {
                ...f,
                fileName: file.name,
                fileSize: file.size,
                format: inferFontFormat(file.name),
              }
            : f,
        ),
      }));
      refreshCustomFonts?.();
      toast.success('本地字体文件已更新');
    } catch (error) {
      setFormError(error?.message || '替换字体文件失败');
    } finally {
      setReplacingId(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleAddUrlFont = (event) => {
    event.preventDefault();
    setFormError('');
    const checked = validateFontUrl(urlInput);
    if (!checked.ok) {
      setFormError(checked.error);
      return;
    }
    const kind = effectiveUrlKind;
    const cssFamily = kind === 'css' ? (cssFamilyInput.trim() || inferredFamily || urlName.trim()) : '';
    if (kind === 'css' && !cssFamily) {
      setFormError('CSS 样式表字体请填写 CSS 字体族名（font-family）');
      return;
    }
    const displayName = urlName.trim() || cssFamily || inferredFamily || '网络字体';
    const res = addCustomFont(cfg, {
      id: generateFontId(),
      source: 'url',
      name: displayName,
      url: checked.url,
      urlKind: kind,
      cssFamily,
      format: kind === 'font' ? inferFontFormat(checked.url) : '',
      addedAt: Date.now(),
    });
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    updateFontsConfig(res.config);
    refreshCustomFonts?.();
    setUrlInput('');
    setUrlName('');
    setCssFamilyInput('');
    setUrlKindChoice('auto');
    toast.success(`已添加字体「${res.font.name}」`);
  };

  const handleDeleteFont = async (font) => {
    const usedBy = moduleUsageCount.get(font.id) || 0;
    const prompt = usedBy > 0
      ? `删除字体「${font.name}」？当前有 ${usedBy} 个模块正在使用它，删除后将恢复默认字体。`
      : `删除字体「${font.name}」？`;
    if (!window.confirm(prompt)) return;
    if (font.source === 'upload') {
      await deleteUploadedFontFile(font.id);
    }
    updateFontsConfig((current) => removeCustomFont(current, font.id));
    refreshCustomFonts?.();
    toast.info(`已删除字体「${font.name}」`);
  };

  const commitRename = (fontId) => {
    if (renameDraft.trim()) {
      updateFontsConfig((current) => renameCustomFont(current, fontId, renameDraft.trim()));
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  return (
    <Group
      title="自定义字体"
      desc="上传多个本地字体文件或添加自定义字体 URL，并为网站各个模块分别指定独立字体（LaTeX 数学公式始终保持原生公式字体）。"
    >
      {/* 1. 添加自定义字体 */}
      <Row
        stack
        label="添加字体"
        hint={`已添加 ${cfg.fonts.length} / ${MAX_CUSTOM_FONTS} 个字体。本地上传的字体文件保存在浏览器 IndexedDB；URL 字体会随设置导出与导入同步。`}
      >
        <div className="space-y-3" data-custom-fonts-section="true">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegButtons
              options={[
                { id: 'upload', label: '上传本地字体' },
                { id: 'url', label: '使用字体 URL' },
              ]}
              value={addMode}
              onChange={(mode) => {
                setAddMode(mode);
                setFormError('');
              }}
            />
          </div>

          {addMode === 'upload' ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={uploadName}
                  onChange={(e) => setUploadName(e.target.value.slice(0, 80))}
                  placeholder="可选：单文件上传时的字体显示名（留空自动取文件名）"
                  aria-label="本地字体显示名"
                  className="h-9 max-w-md flex-1 text-xs"
                />
              </div>

              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleUploadFiles(e.dataTransfer?.files);
                }}
                data-font-dropzone="true"
                className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[10px] border border-dashed px-4 py-5 text-center transition-colors ${
                  dragOver
                    ? 'border-primary bg-primary/8'
                    : 'border-border bg-muted/25 hover:border-primary/60 hover:bg-muted/45'
                }`}
              >
                {uploading ? (
                  <LoaderCircle className="text-primary size-5 animate-spin" />
                ) : (
                  <Upload className="text-muted-foreground size-5" />
                )}
                <div className="text-xs font-medium">
                  {uploading ? '正在保存并加载字体…' : '点击选择或拖拽字体文件到此处（支持一次多选）'}
                </div>
                <div className="text-muted-foreground text-[11px]">
                  支持 WOFF2 / WOFF / TTF / OTF，单个文件最大 25 MB
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".woff2,.woff,.ttf,.otf"
                multiple
                aria-label="上传自定义字体文件"
                className="hidden"
                onChange={(e) => handleUploadFiles(e.target.files)}
              />
            </div>
          ) : (
            <form onSubmit={handleAddUrlFont} className="space-y-3 rounded-[10px] border bg-muted/20 p-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="custom-font-url" className="text-xs font-medium">
                    字体 URL（字体文件直链或 Google Fonts / CSS 样式表）
                  </label>
                  <Input
                    id="custom-font-url"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      setFormError('');
                    }}
                    placeholder="https://cdn.example.com/JetBrainsMono.woff2 或 https://fonts.googleapis.com/css2?family=Noto+Serif+SC&display=swap"
                    className="h-9 font-mono text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="custom-font-name" className="text-xs font-medium">
                    字体显示名
                  </label>
                  <Input
                    id="custom-font-name"
                    value={urlName}
                    onChange={(e) => setUrlName(e.target.value.slice(0, 80))}
                    placeholder={inferredFamily || '例如：霞鹜文楷 / JetBrains Mono'}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <span className="block text-xs font-medium">链接类型</span>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <SegButtons
                      options={[
                        { id: 'auto', label: `自动（${inferredKind === 'css' ? 'CSS 样式表' : '字体直链'}）` },
                        { id: 'font', label: '字体直链' },
                        { id: 'css', label: 'CSS 样式表' },
                      ]}
                      value={urlKindChoice}
                      onChange={setUrlKindChoice}
                    />
                  </div>
                </div>

                {effectiveUrlKind === 'css' && (
                  <div className="space-y-1 sm:col-span-2">
                    <label htmlFor="custom-font-css-family" className="text-xs font-medium">
                      CSS 字体族名（font-family）
                    </label>
                    <Input
                      id="custom-font-css-family"
                      value={cssFamilyInput}
                      onChange={(e) => setCssFamilyInput(e.target.value.slice(0, 100))}
                      placeholder={inferredFamily || '样式表内声明的 font-family 名称，如 Noto Serif SC'}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground text-[11px]">
                  支持 https://、http:// 或站内 / 路径；跨域直链需目标服务器允许字体加载。
                </span>
                <Button type="submit" size="sm" data-add-url-font="true">
                  <Plus className="size-3.5" />
                  添加到字体库
                </Button>
              </div>
            </form>
          )}

          <input
            ref={replaceInputRef}
            type="file"
            accept=".woff2,.woff,.ttf,.otf"
            aria-label="替换本地字体文件"
            className="hidden"
            onChange={(e) => handleReplaceFile(e.target.files?.[0])}
          />

          {formError && (
            <p role="alert" className="text-destructive flex items-center gap-1.5 text-xs">
              <AlertCircle className="size-3.5 shrink-0" />
              <span>{formError}</span>
            </p>
          )}
        </div>
      </Row>

      {/* 2. 已添加字体库 */}
      <Pad>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Type className="text-muted-foreground size-4" />
              <h3 className="text-xs font-semibold">已添加字体库</h3>
              <Badge variant="secondary" className="h-4 rounded px-1.5 py-0 text-[10px] font-normal">
                {cfg.fonts.length}
              </Badge>
            </div>
          </div>

          {cfg.fonts.length === 0 ? (
            <div className="text-muted-foreground rounded-[10px] border border-dashed px-4 py-6 text-center text-xs">
              尚未添加自定义字体。请在上方上传本地字体文件或输入字体 URL，添加多个字体后即可在下方按模块单独分配。
            </div>
          ) : (
            <div className="space-y-2" data-custom-font-list="true">
              {cfg.fonts.map((font) => {
                const statusKey = customFontStatus[font.id] || 'loading';
                const status = STATUS_META[statusKey] || STATUS_META.loading;
                const StatusIcon = status.icon;
                const usedCount = moduleUsageCount.get(font.id) || 0;
                const previewFamily = fontStackForEntry(font, 'sans');
                const isRenaming = renamingId === font.id;

                return (
                  <div
                    key={font.id}
                    data-custom-font-item={font.id}
                    className="rounded-[10px] border bg-card/70 p-3 transition-colors"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {isRenaming ? (
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <Input
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value.slice(0, 80))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename(font.id);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            aria-label="重命名自定义字体"
                            className="h-7 max-w-xs text-xs"
                            autoFocus
                          />
                          <Button type="button" size="sm" variant="outline" className="h-7 px-2" onClick={() => commitRename(font.id)}>
                            <Check className="size-3.5" />
                          </Button>
                          <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => setRenamingId(null)}>
                            <X className="size-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold">{font.name}</span>
                          <Badge variant="outline" className="h-5 gap-1 rounded-[5px] px-1.5 text-[10px] font-normal">
                            {font.source === 'upload' ? (
                              <>
                                <Upload className="size-2.5" />
                                本地上传{font.fileSize ? ` · ${formatFontFileSize(font.fileSize)}` : ''}
                              </>
                            ) : (
                              <>
                                <Link2 className="size-2.5" />
                                {font.urlKind === 'css' ? 'CSS 样式表' : 'URL 直链'}
                              </>
                            )}
                          </Badge>
                          {font.format && (
                            <Badge variant="secondary" className="h-5 rounded-[5px] px-1.5 font-mono text-[10px] font-normal uppercase">
                              {font.format === 'truetype' ? 'ttf' : font.format === 'opentype' ? 'otf' : font.format}
                            </Badge>
                          )}
                          <span className={`inline-flex h-5 items-center gap-1 rounded-[5px] px-1.5 text-[10px] font-medium ${status.cls}`}>
                            <StatusIcon className={`size-2.5 ${statusKey === 'loading' ? 'animate-spin' : ''}`} />
                            {status.label}
                          </span>
                          {usedCount > 0 && (
                            <Badge variant="secondary" className="h-5 rounded-[5px] px-1.5 text-[10px] font-normal">
                              已用于 {usedCount} 个模块
                            </Badge>
                          )}
                        </div>
                      )}

                      {!isRenaming && (
                        <div className="flex shrink-0 items-center gap-1">
                          {font.source === 'upload' && (
                            <Button
                              type="button"
                              size="sm"
                              variant={statusKey === 'missing' ? 'default' : 'outline'}
                              className="h-7 px-2 text-[11px]"
                              onClick={() => {
                                setReplacingId(font.id);
                                replaceInputRef.current?.click();
                              }}
                            >
                              <Upload className="size-3" />
                              {statusKey === 'missing' ? '重新上传' : '替换文件'}
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            aria-label={`重命名 ${font.name}`}
                            title="重命名"
                            onClick={() => {
                              setRenamingId(font.id);
                              setRenameDraft(font.name);
                            }}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="text-muted-foreground hover:text-destructive h-7 w-7 p-0"
                            aria-label={`删除 ${font.name}`}
                            title="删除字体"
                            onClick={() => handleDeleteFont(font)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>

                    {font.source === 'url' && (
                      <div className="text-muted-foreground mt-1 truncate font-mono text-[10.5px]">
                        {font.url}
                        {font.urlKind === 'css' && font.cssFamily ? ` · family: ${font.cssFamily}` : ''}
                      </div>
                    )}

                    <div
                      className="bg-muted/40 mt-2 rounded-[6px] px-2.5 py-2 text-[13px] leading-relaxed break-words"
                      style={{ fontFamily: previewFamily }}
                    >
                      AlgoDeck · 算法竞赛双语阅读 The quick brown fox 0123456789 != =&gt; {'{}'}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Pad>

      {/* 3. 按模块单独配置字体 */}
      <Pad>
        <div className="space-y-3" data-font-module-assignments="true">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold">分模块字体配置</h3>
              <p className="text-muted-foreground mt-0.5 text-[11px]">
                可为每个模块单独指定不同字体；选择「默认」时恢复系统字体或继承全站默认字体。
              </p>
            </div>
            {assignedModuleCount > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => {
                  updateFontsConfig((current) => resetAllModuleFonts(current));
                  toast.info('已将全部模块字体恢复默认');
                }}
              >
                <RotateCcw className="size-3" />
                全部恢复默认
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {FONT_MODULES.map((mod) => {
              const selectedId = cfg.modules[mod.id] || '';
              const directStack = resolveModuleFontStack(cfg, mod.id);
              const inheritedStack =
                !directStack && mod.kind === 'sans' && mod.id !== 'global'
                  ? resolveModuleFontStack(cfg, 'global')
                  : '';
              const previewStack = directStack || inheritedStack || undefined;

              return (
                <div
                  key={mod.id}
                  data-font-module-row={mod.id}
                  className="flex flex-col justify-between gap-2 rounded-[10px] border bg-card/60 p-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor={`font-module-${mod.id}`} className="text-xs font-semibold">
                        {mod.label}
                      </label>
                      <Badge variant="secondary" className="h-4 rounded px-1.5 py-0 text-[10px] font-normal">
                        {mod.kind === 'mono' ? '等宽' : '常规'}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground text-[11px] leading-relaxed">{mod.desc}</p>
                  </div>

                  <div className="space-y-2">
                    <select
                      id={`font-module-${mod.id}`}
                      aria-label={`${mod.label}字体`}
                      value={selectedId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        updateFontsConfig((current) => setModuleFont(current, mod.id, nextId));
                      }}
                      className={`${inputCls} h-8 py-1 text-xs`}
                    >
                      <option value="">
                        {mod.id === 'global' || mod.kind === 'mono'
                          ? '默认（系统内置字体）'
                          : '默认（继承全站默认字体）'}
                      </option>
                      {cfg.fonts.map((font) => (
                        <option key={font.id} value={font.id}>
                          {font.name}（{font.source === 'upload' ? '本地上传' : font.urlKind === 'css' ? 'CSS URL' : 'URL 直链'}）
                        </option>
                      ))}
                    </select>

                    <div
                      className={`bg-muted/35 text-muted-foreground rounded-[6px] px-2.5 py-1.5 text-xs leading-relaxed ${
                        mod.kind === 'mono' ? 'font-mono' : ''
                      }`}
                      style={previewStack ? { fontFamily: previewStack } : undefined}
                    >
                      {mod.sample}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Pad>
    </Group>
  );
}
