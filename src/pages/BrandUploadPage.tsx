import React, { useRef, useState } from 'react';
import {
  FileJson,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { parseUploadedFile } from '../engine/fileImportParser';
import { useWorkspace } from '../store/WorkspaceContext';
import { formatTimeShort } from '../components/ui/Badges';
import type { WorkbenchPageId } from '../types/domain';
import { resolveAssetUrl } from '../utils/assetUrl';

interface BrandUploadPageProps {
  onNavigate: (page: WorkbenchPageId) => void;
}

export const BrandUploadPage: React.FC<BrandUploadPageProps> = ({ onNavigate }) => {
  const { state, updateBrand, applyFileImport, loadDemoData, showToast } = useWorkspace();
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const generalInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const heroInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList | null, intent: 'auto' | 'logo' | 'hero' = 'auto') => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    for (const file of Array.from(files)) {
      try {
        const result = await parseUploadedFile(file, intent);
        applyFileImport(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '文件解析失败，请检查文件格式';
        setUploadError(`${file.name}：${msg}`);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Demo Loader Bar */}
      <section className="flex flex-col justify-between gap-4 rounded-lg border border-[#C9DBD3] bg-[#F3F7F5] p-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-sm font-semibold text-[#16382E]">快速载入模拟品牌或上传自有资料</h2>
          <p className="mt-1 text-xs text-[#3F534A]">
            可一键载入「山雾茶研（Mistleaf Tea Studio）」全套演示资料，也可拖入本地 Logo 图片、JSON/CSV 商品清单或 TXT 品牌文案文档。
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={loadDemoData}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#16382E] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            载入「山雾茶研」模拟资料
          </button>
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="rounded-md border border-[#C9DBD3] bg-white px-3.5 py-2 text-xs font-medium text-[#16382E] transition-colors hover:bg-[#E9F1ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
          >
            前往核对商品资料
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: File Dropzone & Uploaded Asset List */}
        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-lg border border-[#E3E6E3] bg-white p-5">
            <h3 className="text-sm font-semibold text-[#141916]">上传本地品牌与商品文件</h3>
            <p className="mt-1 text-xs text-[#535E58]">
              支持 `.json`、`.csv`、`.txt`、`.png`、`.jpg`、`.svg`，文件仅在浏览器本地解析，不上传至外部服务器。
            </p>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void handleFiles(e.dataTransfer.files, 'auto');
              }}
              className={`mt-4 flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-8 text-center transition-colors ${
                dragActive
                  ? 'border-[#16382E] bg-[#F3F7F5]'
                  : 'border-[#CBD2CE] bg-[#FAFBF9]'
              }`}
            >
              <Upload className="h-6 w-6 text-[#16382E]" aria-hidden="true" />
              <p className="mt-2.5 text-xs font-medium text-[#141916]">
                将文件拖放至此区域，或点击下方按钮选取
              </p>
              <p className="mt-1 text-[11px] text-[#535E58]">
                CSV 支持表头：name, price, stock, sugar, ingredients, copy
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => generalInputRef.current?.click()}
                  className="rounded-md bg-[#16382E] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                >
                  选择资料文件
                </button>
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="rounded-md border border-[#E3E6E3] bg-white px-3 py-1.5 text-xs font-medium text-[#3F4943] transition-colors hover:bg-[#F3F5F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                >
                  替换 Logo
                </button>
                <button
                  type="button"
                  onClick={() => heroInputRef.current?.click()}
                  className="rounded-md border border-[#E3E6E3] bg-white px-3 py-1.5 text-xs font-medium text-[#3F4943] transition-colors hover:bg-[#F3F5F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                >
                  替换首页主图
                </button>
              </div>
              <input
                ref={generalInputRef}
                type="file"
                multiple
                accept=".json,.csv,.txt,.png,.jpg,.jpeg,.webp,.svg"
                aria-label="选择品牌或商品资料文件"
                className="sr-only"
                onChange={(e) => {
                  void handleFiles(e.target.files, 'auto');
                  e.target.value = '';
                }}
              />
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                aria-label="上传品牌 Logo 图片"
                className="sr-only"
                onChange={(e) => {
                  void handleFiles(e.target.files, 'logo');
                  e.target.value = '';
                }}
              />
              <input
                ref={heroInputRef}
                type="file"
                accept="image/*"
                aria-label="上传品牌首页主视觉图片"
                className="sr-only"
                onChange={(e) => {
                  void handleFiles(e.target.files, 'hero');
                  e.target.value = '';
                }}
              />
            </div>

            {uploadError ? (
              <p role="alert" className="mt-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                {uploadError}
              </p>
            ) : null}
          </section>

          <section className="rounded-lg border border-[#E3E6E3] bg-white">
            <div className="flex items-center justify-between border-b border-[#E3E6E3] px-4 py-3">
              <h3 className="text-sm font-semibold text-[#141916]">
                本地素材清单（{state.uploadedAssets.length}）
              </h3>
              <span className="font-mono text-[11px] text-[#7C8781]">/assets/mistleaf/</span>
            </div>
            <ul className="divide-y divide-[#E3E6E3]">
              {state.uploadedAssets.map((asset) => (
                <li key={asset.id} className="flex items-start gap-3 px-4 py-3">
                  {asset.previewUrl ? (
                    <img
                      src={resolveAssetUrl(asset.previewUrl)}
                      alt={asset.name}
                      width={40}
                      height={40}
                      className="h-10 w-10 shrink-0 rounded-md border border-[#E3E6E3] object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#E3E6E3] bg-[#F7F8F7] text-[#535E58]">
                      {asset.kind === 'catalog_json' ? (
                        <FileJson className="h-4 w-4" aria-hidden="true" />
                      ) : asset.kind === 'catalog_csv' ? (
                        <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                      ) : asset.kind === 'copy_doc' ? (
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-[#141916]">
                        {asset.name}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[#7C8781] tabular-nums">
                        {Math.max(1, Math.round(asset.sizeBytes / 1024))} KB
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#535E58]">{asset.summary}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-[#7C8781]">
                      {formatTimeShort(asset.uploadedAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Right: Structured Brand Profile Form */}
        <section className="rounded-lg border border-[#E3E6E3] bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#E3E6E3] pb-3.5">
            <div>
              <h3 className="text-sm font-semibold text-[#141916]">品牌基础档案</h3>
              <p className="mt-0.5 text-xs text-[#535E58]">
                此处修改将实时同步至文化转译工作台与双语顾客店铺
              </p>
            </div>
            <span className="rounded bg-[#F3F5F3] px-2 py-0.5 text-[11px] text-[#535E58]">
              实时自动保存
            </span>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="brand-name-cn" className="block text-xs font-medium text-[#141916]">
                品牌中文名称（内地原名）
              </label>
              <input
                id="brand-name-cn"
                name="nameCn"
                type="text"
                autoComplete="off"
                value={state.brand.nameCn}
                onChange={(e) => updateBrand({ nameCn: e.target.value })}
                className="mt-1.5 w-full rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-sm text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              />
            </div>

            <div>
              <label htmlFor="brand-name-tc" className="block text-xs font-medium text-[#141916]">
                品牌繁体名称（香港店铺展示）
              </label>
              <input
                id="brand-name-tc"
                name="nameTc"
                type="text"
                autoComplete="off"
                value={state.brand.nameTc}
                onChange={(e) => updateBrand({ nameTc: e.target.value })}
                className="mt-1.5 w-full rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-sm text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              />
            </div>

            <div>
              <label htmlFor="brand-name-en" className="block text-xs font-medium text-[#141916]">
                品牌英文名称
              </label>
              <input
                id="brand-name-en"
                name="nameEn"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={state.brand.nameEn}
                onChange={(e) => updateBrand({ nameEn: e.target.value })}
                className="mt-1.5 w-full rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-sm text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              />
            </div>

            <div>
              <label htmlFor="brand-positioning" className="block text-xs font-medium text-[#141916]">
                品牌定位
              </label>
              <input
                id="brand-positioning"
                name="positioning"
                type="text"
                autoComplete="off"
                value={state.brand.positioning}
                onChange={(e) => updateBrand({ positioning: e.target.value })}
                className="mt-1.5 w-full rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-sm text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="brand-tagline-cn" className="block text-xs font-medium text-[#141916]">
                品牌主标语（内地原版）
              </label>
              <input
                id="brand-tagline-cn"
                name="taglineCn"
                type="text"
                autoComplete="off"
                value={state.brand.taglineCn}
                onChange={(e) => updateBrand({ taglineCn: e.target.value })}
                className="mt-1.5 w-full rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-sm text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="brand-story-cn" className="block text-xs font-medium text-[#141916]">
                品牌简介（简体原文）
              </label>
              <textarea
                id="brand-story-cn"
                name="storyCn"
                rows={3}
                value={state.brand.storyCn}
                onChange={(e) => updateBrand({ storyCn: e.target.value })}
                className="mt-1.5 w-full rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-sm leading-relaxed text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              />
            </div>

            <div>
              <label htmlFor="brand-shipping" className="block text-xs font-medium text-[#141916]">
                香港免运费门槛（HKD）
              </label>
              <input
                id="brand-shipping"
                name="freeShippingThresholdHkd"
                type="number"
                min={0}
                value={state.brand.freeShippingThresholdHkd}
                onChange={(e) =>
                  updateBrand({ freeShippingThresholdHkd: Math.max(0, Number(e.target.value) || 0) })
                }
                className="mt-1.5 w-full rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-sm tabular-nums text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              />
            </div>

            <div>
              <label htmlFor="brand-ig" className="block text-xs font-medium text-[#141916]">
                Instagram 账号（用于推广文案）
              </label>
              <input
                id="brand-ig"
                name="instagramHandle"
                type="text"
                spellCheck={false}
                autoComplete="off"
                value={state.brand.instagramHandle}
                onChange={(e) => updateBrand({ instagramHandle: e.target.value })}
                className="mt-1.5 w-full rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-sm text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              />
            </div>
          </div>

          {/* Visual Asset Preview */}
          <div className="mt-6 border-t border-[#E3E6E3] pt-5">
            <h4 className="text-xs font-semibold text-[#141916]">当前品牌视觉预览</h4>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-3">
                <div className="text-[11px] text-[#535E58]">品牌 Logo</div>
                <div className="mt-2 flex items-center gap-3">
                  <img
                    src={resolveAssetUrl(state.brand.logoUrl, '/assets/mistleaf/logo.svg')}
                    alt="当前品牌 Logo"
                    width={52}
                    height={52}
                    className="h-13 w-13 rounded-lg border border-[#E3E6E3] object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="text-xs font-medium text-[#16382E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                  >
                    更换 Logo
                  </button>
                </div>
              </div>
              <div className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-3 sm:col-span-2">
                <div className="flex items-center justify-between text-[11px] text-[#535E58]">
                  <span>店铺主视觉大图（Hero Banner）</span>
                  <button
                    type="button"
                    onClick={() => heroInputRef.current?.click()}
                    className="font-medium text-[#16382E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                  >
                    更换主图
                  </button>
                </div>
                <img
                  src={resolveAssetUrl(state.brand.heroImageUrl, '/assets/mistleaf/hero-banner.jpg')}
                  alt="山雾茶研首页主视觉"
                  width={480}
                  height={160}
                  className="mt-2 h-24 w-full rounded-md border border-[#E3E6E3] object-cover"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => showToast('品牌档案已同步保存至本地工作区')}
                className="rounded-md bg-[#16382E] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              >
                保存品牌档案
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
