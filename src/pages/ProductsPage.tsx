import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Edit3,
  Plus,
  Search,
  ShieldAlert,
  Star,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  ComplianceStatusBadge,
  ListingStatusBadge,
  formatHkd,
} from '../components/ui/Badges';
import { NUTRITION_FIELD_LABELS } from '../engine/complianceEngine';
import { useWorkspace } from '../store/WorkspaceContext';
import type {
  EvidenceSourceType,
  NutritionFieldKey,
  Product,
  ProductCategory,
  ProductListingStatus,
  WorkbenchPageId,
} from '../types/domain';
import { resolveAssetUrl } from '../utils/assetUrl';

interface ProductsPageProps {
  onNavigate: (page: WorkbenchPageId) => void;
}

const ALLERGEN_OPTIONS = [
  '奶类及乳制品',
  '含麸质谷类',
  '大豆及大豆制品',
  '木本坚果',
  '花生',
  '蛋类及蛋制品',
];

const NUTRITION_ORDER: NutritionFieldKey[] = [
  'energyKj',
  'protein',
  'totalFat',
  'saturatedFat',
  'transFat',
  'carbohydrates',
  'sugar',
  'sodium',
];

function createBlankProduct(): Product {
  const suffix = Date.now().toString().slice(-3);
  return {
    id: `ML-NEW-${suffix}`,
    sku: `ML-NEW-${suffix}`,
    name: '',
    nameTc: '',
    nameEn: '',
    category: 'cold_tea',
    subtitleCn: '',
    descriptionCn: '',
    descriptionTc: '',
    descriptionEn: '',
    priceHkd: 42,
    discountPercent: 0,
    stock: 50,
    unitVolume: '350ml',
    isLiquid: true,
    isFeaturedPinned: false,
    image: '/assets/mistleaf/cold-brew-oolong.jpg',
    status: 'draft',
    nutrition: {
      servingUnit: '100ml',
      energyKj: null,
      protein: null,
      totalFat: null,
      saturatedFat: null,
      transFat: null,
      carbohydrates: null,
      sugar: null,
      sodium: null,
    },
    ingredients: ['纯净水'],
    declaredAllergens: [],
    allergenReviewed: false,
    marketingCopyCn: '',
    marketingCopyTc: '',
    marketingCopyEn: '',
  };
}

export const ProductsPage: React.FC<ProductsPageProps> = ({ onNavigate }) => {
  const { state, compliance, updateProduct, addProduct, showToast } = useWorkspace();
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductListingStatus>('all');
  const [editingDraft, setEditingDraft] = useState<Product | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [ingredientsText, setIngredientsText] = useState('');

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return state.products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [state.products, searchTerm, categoryFilter, statusFilter]);

  const openEditor = (product: Product, creating = false) => {
    setIsCreatingNew(creating);
    setEditingDraft(JSON.parse(JSON.stringify(product)) as Product);
    setIngredientsText(product.ingredients.join('、'));
  };

  const closeEditor = () => {
    setEditingDraft(null);
    setIsCreatingNew(false);
  };

  const handleSaveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDraft) return;
    if (!editingDraft.name.trim()) {
      showToast('请填写商品中文名称后再保存');
      return;
    }

    const parsedIngredients = ingredientsText
      .split(/[、,，;；\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const finalized: Product = {
      ...editingDraft,
      nameTc: editingDraft.nameTc.trim() || editingDraft.name.trim(),
      nameEn: editingDraft.nameEn.trim() || editingDraft.name.trim(),
      ingredients: parsedIngredients,
    };

    if (isCreatingNew) {
      addProduct(finalized);
    } else {
      updateProduct(finalized.id, finalized);
      showToast(`已更新商品「${finalized.name}」并同步重新核验合规状态`);
    }
    closeEditor();
  };

  const updateDraftNutrition = (
    key: NutritionFieldKey | 'dietaryFiber' | 'cholesterolMg',
    rawVal: string,
  ) => {
    if (!editingDraft) return;
    const trimmed = rawVal.trim();
    const numeric = trimmed === '' ? null : Number(trimmed);
    setEditingDraft({
      ...editingDraft,
      nutrition: {
        ...editingDraft.nutrition,
        [key]: numeric !== null && Number.isFinite(numeric) && numeric >= 0 ? numeric : null,
      },
    });
  };

  const patchDraftEvidenceMeta = (
    patch: Partial<NonNullable<Product['evidenceMeta']>>,
  ) => {
    if (!editingDraft) return;
    const current = editingDraft.evidenceMeta ?? {
      sourceType: editingDraft.demoOnly !== false ? 'DEMO' : 'MERCHANT',
      verified: true,
      demoOnly: editingDraft.demoOnly !== false,
      packagingType: 'prepackaged',
      hasCompleteBackLabel: false,
      hasCompleteCompoundIngredients: true,
    };
    setEditingDraft({
      ...editingDraft,
      evidenceMeta: { ...current, ...patch },
    });
  };

  const toggleDraftAllergen = (label: string) => {
    if (!editingDraft) return;
    const exists = editingDraft.declaredAllergens.includes(label);
    const next = exists
      ? editingDraft.declaredAllergens.filter((item) => item !== label)
      : [...editingDraft.declaredAllergens, label];
    setEditingDraft({ ...editingDraft, declaredAllergens: next });
  };

  return (
    <div className="space-y-5">
      {/* Filter & Toolbar */}
      <section className="flex flex-col justify-between gap-3 rounded-lg border border-[#E3E6E3] bg-white p-4 md:flex-row md:items-center">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[210px] flex-1 max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7C8781]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="搜索商品名称或 SKU…"
              aria-label="搜索商品名称或 SKU"
              className="w-full rounded-md border border-[#D4DAD6] bg-white py-1.5 pl-8 pr-3 text-xs text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            />
          </div>

          <select
            aria-label="按分类筛选"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ProductCategory)}
            className="rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
          >
            <option value="all">全部分类</option>
            {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat].cn}
              </option>
            ))}
          </select>

          <select
            aria-label="按上架状态筛选"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ProductListingStatus)}
            className="rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
          >
            <option value="all">全部上架状态</option>
            <option value="active">上架中</option>
            <option value="off_shelf">已下架</option>
            <option value="draft">草稿</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => openEditor(createBlankProduct(), true)}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#16382E] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          新增商品
        </button>
      </section>

      {/* Narrow-Screen / Mobile Stacked Card View (< lg: zero horizontal overflow, actions always visible) */}
      <section aria-label="商品列表（移动端卡片视图）" className="space-y-3 lg:hidden">
        {filteredProducts.map((product) => {
          const complianceStatus = compliance.productStatusMap[product.id] ?? 'compliant';
          const filledNutritionCount = NUTRITION_ORDER.filter(
            (k) => product.nutrition[k] !== null,
          ).length;
          const finalPrice =
            product.discountPercent > 0
              ? Math.round(product.priceHkd * (1 - product.discountPercent / 100))
              : product.priceHkd;

          return (
            <article
              key={product.id}
              className="rounded-lg border border-[#E3E6E3] bg-white p-4"
            >
              <div className="flex items-start gap-3">
                <img
                  src={resolveAssetUrl(product.image, '/assets/mistleaf/cold-brew-oolong.jpg')}
                  alt={product.name}
                  width={52}
                  height={52}
                  className="h-13 w-13 shrink-0 rounded-md border border-[#E3E6E3] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-[#141916]">{product.name}</h3>
                        {product.isFeaturedPinned ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#E9F1ED] px-1.5 py-0.5 text-[10px] font-medium text-[#16382E]">
                            <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                            首页置顶
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[#535E58]" translate="no">
                        {product.sku} · {CATEGORY_LABELS[product.category].cn} · {product.unitVolume}
                      </p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <div className="text-sm font-semibold text-[#141916]">
                        {formatHkd(finalPrice)}
                      </div>
                      {product.discountPercent > 0 ? (
                        <div className="text-[11px] text-[#991B1B] line-through">
                          {formatHkd(product.priceHkd)}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>

              {/* Status & Metrics Row */}
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#F0F2F0] pt-3">
                <ComplianceStatusBadge status={complianceStatus} />
                <button
                  type="button"
                  onClick={() => {
                    const nextStatus: ProductListingStatus =
                      product.status === 'active' ? 'off_shelf' : 'active';
                    updateProduct(product.id, { status: nextStatus });
                    showToast(
                      `已将「${product.name}」设为${nextStatus === 'active' ? '上架中' : '已下架'}`,
                    );
                  }}
                  title="点击切换上架/下架状态"
                  className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                >
                  <ListingStatusBadge status={product.status} />
                </button>
                <span
                  className={`inline-flex items-center whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                    filledNutritionCount === 8
                      ? 'bg-[#ECFDF3] text-[#14532D]'
                      : 'bg-[#EFF6FF] text-[#1E40AF]'
                  }`}
                >
                  1+7 营养 {filledNutritionCount}/8
                </span>
                <span className="whitespace-nowrap text-[11px] tabular-nums text-[#535E58]">
                  库存 {product.stock} 件
                </span>
              </div>

              {/* Direct Touch-Friendly Action Row */}
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditor(product, false)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F3F5F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  编辑资料
                </button>
                {complianceStatus !== 'compliant' ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('compliance')}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B] transition-colors hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#991B1B]"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    查看合规问题
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}

        {filteredProducts.length === 0 ? (
          <div className="rounded-lg border border-[#E3E6E3] bg-white px-4 py-10 text-center text-xs text-[#535E58]">
            当前筛选条件下暂无匹配商品，可清除筛选条件或点击「新增商品」。
          </div>
        ) : null}
      </section>

      {/* Desktop Data Table (>= lg) */}
      <section className="hidden overflow-hidden rounded-lg border border-[#E3E6E3] bg-white lg:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3E6E3] bg-[#F7F8F7] text-[#535E58]">
                <th className="whitespace-nowrap px-4 py-3 font-medium">商品与 SKU</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">分类 / 规格</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">售价 (HKD)</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">库存</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">1+7 营养完整度</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">上架状态</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">实时合规状态</th>
                <th className="whitespace-nowrap px-4 py-3 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E6E3]">
              {filteredProducts.map((product) => {
                const complianceStatus = compliance.productStatusMap[product.id] ?? 'compliant';
                const filledNutritionCount = NUTRITION_ORDER.filter(
                  (k) => product.nutrition[k] !== null,
                ).length;
                const finalPrice =
                  product.discountPercent > 0
                    ? Math.round(product.priceHkd * (1 - product.discountPercent / 100))
                    : product.priceHkd;

                return (
                  <tr key={product.id} className="transition-colors hover:bg-[#FAFBF9]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={resolveAssetUrl(product.image, '/assets/mistleaf/cold-brew-oolong.jpg')}
                          alt={product.name}
                          width={44}
                          height={44}
                          className="h-11 w-11 shrink-0 rounded-md border border-[#E3E6E3] object-cover"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-medium text-[#141916]">
                            <span className="truncate">{product.name}</span>
                            {product.isFeaturedPinned ? (
                              <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-[#E9F1ED] px-1.5 py-0.5 text-[10px] text-[#16382E]">
                                <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                首页置顶
                              </span>
                            ) : null}
                          </div>
                          <div className="truncate text-[11px] text-[#535E58]" translate="no">
                            {product.nameEn}
                          </div>
                          <div className="font-mono text-[10px] text-[#7C8781]" translate="no">
                            {product.sku}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[#3F4943]">
                      <div>{CATEGORY_LABELS[product.category].cn}</div>
                      <div className="text-[11px] text-[#7C8781]">{product.unitVolume}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      <div className="font-medium text-[#141916]">{formatHkd(finalPrice)}</div>
                      {product.discountPercent > 0 ? (
                        <div className="text-[11px] text-[#991B1B]">
                          原价 {formatHkd(product.priceHkd)}（-{product.discountPercent}%）
                        </div>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[#3F4943]">{product.stock} 件</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                          filledNutritionCount === 8
                            ? 'bg-[#ECFDF3] text-[#14532D]'
                            : 'bg-[#EFF6FF] text-[#1E40AF]'
                        }`}
                      >
                        {filledNutritionCount} / 8 项
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <button
                        type="button"
                        onClick={() => {
                          const nextStatus: ProductListingStatus =
                            product.status === 'active' ? 'off_shelf' : 'active';
                          updateProduct(product.id, { status: nextStatus });
                          showToast(
                            `已将「${product.name}」设为${nextStatus === 'active' ? '上架中' : '已下架'}`,
                          );
                        }}
                        title="点击切换上架/下架状态"
                        className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      >
                        <ListingStatusBadge status={product.status} />
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <ComplianceStatusBadge status={complianceStatus} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditor(product, false)}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#E3E6E3] bg-white px-2.5 py-1 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F3F5F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                          编辑资料
                        </button>
                        {complianceStatus !== 'compliant' ? (
                          <button
                            type="button"
                            onClick={() => onNavigate('compliance')}
                            aria-label={`查看 ${product.name} 合规问题`}
                            className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-1 text-[#991B1B] transition-colors hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#991B1B]"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-xs text-[#535E58]">
                    当前筛选条件下暂无匹配商品，可清除筛选条件或点击「新增商品」。
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Slide-over Detail Editor Drawer */}
      {editingDraft ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-drawer-title"
          className="fixed inset-0 z-50 flex justify-end bg-black/35 overscroll-contain"
        >
          <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E3E6E3] px-5 py-4">
              <div>
                <h2 id="product-drawer-title" className="text-sm font-semibold text-[#141916]">
                  {isCreatingNew ? '新增商品档案' : `编辑商品：${editingDraft.name}`}
                </h2>
                <p className="text-xs text-[#535E58]">
                  修改营养数据、配料表或营销文案后，合规引擎将实时重新计算结果
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                aria-label="关闭商品编辑抽屉"
                className="rounded-md p-1.5 text-[#535E58] transition-colors hover:bg-[#F3F5F3] hover:text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveDraft} className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
                {/* Basic Fields */}
                <fieldset className="space-y-3">
                  <legend className="text-xs font-semibold text-[#141916]">基础与价格资料</legend>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="prod-name-cn" className="block text-xs text-[#535E58]">
                        商品名称（简体）
                      </label>
                      <input
                        id="prod-name-cn"
                        type="text"
                        required
                        value={editingDraft.name}
                        onChange={(e) => setEditingDraft({ ...editingDraft, name: e.target.value })}
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-name-tc" className="block text-xs text-[#535E58]">
                        商品名称（繁中）
                      </label>
                      <input
                        id="prod-name-tc"
                        type="text"
                        value={editingDraft.nameTc}
                        onChange={(e) => setEditingDraft({ ...editingDraft, nameTc: e.target.value })}
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-name-en" className="block text-xs text-[#535E58]">
                        商品名称（英文）
                      </label>
                      <input
                        id="prod-name-en"
                        type="text"
                        value={editingDraft.nameEn}
                        onChange={(e) => setEditingDraft({ ...editingDraft, nameEn: e.target.value })}
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-category" className="block text-xs text-[#535E58]">
                        商品分类
                      </label>
                      <select
                        id="prod-category"
                        value={editingDraft.category}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            category: e.target.value as ProductCategory,
                          })
                        }
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      >
                        {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
                          <option key={cat} value={cat}>
                            {CATEGORY_LABELS[cat].cn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="prod-price" className="block text-xs text-[#535E58]">
                        原价（HKD）
                      </label>
                      <input
                        id="prod-price"
                        type="number"
                        min={1}
                        value={editingDraft.priceHkd}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            priceHkd: Math.max(1, Number(e.target.value) || 0),
                          })
                        }
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-discount" className="block text-xs text-[#535E58]">
                        立减折扣比例（%，15 代表 85 折）
                      </label>
                      <input
                        id="prod-discount"
                        type="number"
                        min={0}
                        max={90}
                        value={editingDraft.discountPercent}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            discountPercent: Math.min(90, Math.max(0, Number(e.target.value) || 0)),
                          })
                        }
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-stock" className="block text-xs text-[#535E58]">
                        库存数量
                      </label>
                      <input
                        id="prod-stock"
                        type="number"
                        min={0}
                        value={editingDraft.stock}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            stock: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-status" className="block text-xs text-[#535E58]">
                        上架状态
                      </label>
                      <select
                        id="prod-status"
                        value={editingDraft.status}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            status: e.target.value as ProductListingStatus,
                          })
                        }
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      >
                        <option value="active">上架中</option>
                        <option value="off_shelf">已下架</option>
                        <option value="draft">草稿</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="prod-physical-form" className="block text-xs text-[#535E58]">
                        物理形态（决定固/液阈值基准）
                      </label>
                      <select
                        id="prod-physical-form"
                        value={editingDraft.isLiquid ? 'liquid' : 'solid'}
                        onChange={(e) => {
                          const isLiquid = e.target.value === 'liquid';
                          setEditingDraft({
                            ...editingDraft,
                            isLiquid,
                            nutrition: {
                              ...editingDraft.nutrition,
                              servingUnit: isLiquid ? '100ml' : '100g',
                            },
                          });
                        }}
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      >
                        <option value="liquid">液体饮品（每 100mL 基准）</option>
                        <option value="solid">固体食品（每 100g 基准）</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="prod-energy-unit" className="block text-xs text-[#535E58]">
                        能量原始标示单位（R13 原单位核验）
                      </label>
                      <select
                        id="prod-energy-unit"
                        value={editingDraft.nutrition.energyUnit ?? 'kJ'}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            nutrition: {
                              ...editingDraft.nutrition,
                              energyUnit: e.target.value as 'kJ' | 'kcal',
                            },
                          })
                        }
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      >
                        <option value="kJ">千焦 (kJ)</option>
                        <option value="kcal">千卡 (kcal)</option>
                      </select>
                    </div>
                  </div>
                </fieldset>

                {/* HK 1+7 Nutrition Facts Editor */}
                <fieldset className="rounded-lg border border-[#E3E6E3] bg-[#FAFBF9] p-4">
                  <legend className="px-1 text-xs font-semibold text-[#141916]">
                    香港 1+7 营养成分表（每 {editingDraft.nutrition.servingUnit}）
                  </legend>
                  <p className="mb-3 flex items-start gap-1.5 text-[11px] text-[#535E58]">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E40AF]" aria-hidden="true" />
                    留空项严格保存为 null（绝不当作 0）并保持「待补证 PENDING_EVIDENCE」；禁止按「总脂肪×8%」等比例推算饱和脂肪定案。
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {NUTRITION_ORDER.map((fieldKey) => {
                      const meta = NUTRITION_FIELD_LABELS[fieldKey];
                      const val = editingDraft.nutrition[fieldKey];
                      const isMissing = val === null;
                      return (
                        <div key={fieldKey}>
                          <label
                            htmlFor={`nutr-${fieldKey}`}
                            className="flex items-center justify-between text-[11px] font-medium text-[#141916]"
                          >
                            <span>
                              {meta.cn} ({fieldKey === 'energyKj' ? (editingDraft.nutrition.energyUnit ?? 'kJ') : meta.unit})
                            </span>
                            {isMissing ? (
                              <span className="text-[10px] text-[#1E40AF]">待补充</span>
                            ) : null}
                          </label>
                          <input
                            id={`nutr-${fieldKey}`}
                            type="number"
                            step="0.01"
                            min={0}
                            placeholder="待补充…"
                            value={val === null ? '' : String(val)}
                            onChange={(e) => updateDraftNutrition(fieldKey, e.target.value)}
                            className={`mt-1 w-full rounded-md border px-2 py-1.5 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                              isMissing
                                ? 'border-[#93C5FD] bg-[#EFF6FF]/60 placeholder:text-[#3B82F6]'
                                : 'border-[#D4DAD6] bg-white'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>

                  {/* Phase 1.5 Extended Nutrients (R04/R05/R14 Cholesterol + R15 Dietary Fibre + R07 Sulphites) */}
                  <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#E3E6E3] pt-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor="nutr-fibre" className="block text-[11px] font-medium text-[#141916]">
                        膳食纤维 (g) · R15 分级
                      </label>
                      <input
                        id="nutr-fibre"
                        type="number"
                        step="0.01"
                        min={0}
                        placeholder="选填 / 涉及纤维声称必填…"
                        value={
                          editingDraft.nutrition.dietaryFiber === null ||
                          editingDraft.nutrition.dietaryFiber === undefined
                            ? ''
                            : String(editingDraft.nutrition.dietaryFiber)
                        }
                        onChange={(e) => updateDraftNutrition('dietaryFiber', e.target.value)}
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2 py-1.5 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="nutr-chol" className="block text-[11px] font-medium text-[#141916]">
                        胆固醇 (mg) · 脂肪声称连带
                      </label>
                      <input
                        id="nutr-chol"
                        type="number"
                        step="0.1"
                        min={0}
                        placeholder="涉及0脂/低脂/0反式必填…"
                        value={
                          editingDraft.nutrition.cholesterolMg === null ||
                          editingDraft.nutrition.cholesterolMg === undefined
                            ? ''
                            : String(editingDraft.nutrition.cholesterolMg)
                        }
                        onChange={(e) => updateDraftNutrition('cholesterolMg', e.target.value)}
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2 py-1.5 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="nutr-sulphite" className="block text-[11px] font-medium text-[#141916]">
                        亚硫酸盐 (ppm) · R07 门槛
                      </label>
                      <input
                        id="nutr-sulphite"
                        type="number"
                        step="0.01"
                        min={0}
                        placeholder="≥10ppm 触发致敏标示…"
                        value={
                          editingDraft.sulphitePpm === null || editingDraft.sulphitePpm === undefined
                            ? ''
                            : String(editingDraft.sulphitePpm)
                        }
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const num = raw === '' ? null : Number(raw);
                          setEditingDraft({
                            ...editingDraft,
                            sulphitePpm: num !== null && Number.isFinite(num) && num >= 0 ? num : null,
                          });
                        }}
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2 py-1.5 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                  </div>
                </fieldset>

                {/* Phase 1.5 Evidence & Provenance Controls */}
                <fieldset className="space-y-3 rounded-lg border border-[#E3E6E3] bg-[#FAFBF9] p-4">
                  <legend className="px-1 text-xs font-semibold text-[#141916]">
                    Phase 1.5 商品证据链与核实状态（驱动四状态判定）
                  </legend>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="ev-source-type" className="block text-[11px] font-medium text-[#535E58]">
                        数据来源类型（区分实物标签、人工核实、第三方与推算值）
                      </label>
                      <select
                        id="ev-source-type"
                        value={editingDraft.evidenceMeta?.sourceType ?? 'DEMO'}
                        onChange={(e) => {
                          const sourceType = e.target.value as EvidenceSourceType;
                          patchDraftEvidenceMeta({
                            sourceType,
                            verified:
                              sourceType !== 'THIRD_PARTY' &&
                              sourceType !== 'ESTIMATED' &&
                              sourceType !== 'UNKNOWN',
                            demoOnly: sourceType === 'DEMO',
                          });
                        }}
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      >
                        <option value="DEMO">模拟演示资料 (DEMO)</option>
                        <option value="LABEL">实物包装标签值 (LABEL)</option>
                        <option value="MANUAL_VERIFIED">人工核实值 (MANUAL_VERIFIED)</option>
                        <option value="LAB_REPORT">实验室检测报告 (LAB_REPORT)</option>
                        <option value="MERCHANT">商户/官方页面录入值 (MERCHANT)</option>
                        <option value="THIRD_PARTY">第三方数据库数据 (THIRD_PARTY · 待补证)</option>
                        <option value="ESTIMATED">比例/配料推算值 (ESTIMATED · 禁止定案，判待补证)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ev-superlative-note" className="block text-[11px] font-medium text-[#535E58]">
                        统计/排名/认证凭证编号（供 R09 核查）
                      </label>
                      <input
                        id="ev-superlative-note"
                        type="text"
                        placeholder="无第三方凭证请留空…"
                        value={editingDraft.superlativeEvidenceNote ?? ''}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            superlativeEvidenceNote: e.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 pt-1 text-xs sm:grid-cols-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[#141916]">
                      <input
                        type="checkbox"
                        checked={editingDraft.evidenceMeta?.hasCompleteBackLabel ?? false}
                        onChange={(e) =>
                          patchDraftEvidenceMeta({ hasCompleteBackLabel: e.target.checked })
                        }
                        className="accent-[#16382E]"
                      />
                      已取得完整包装背面标签照片
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[#141916]">
                      <input
                        type="checkbox"
                        checked={editingDraft.evidenceMeta?.hasCompleteCompoundIngredients ?? true}
                        onChange={(e) =>
                          patchDraftEvidenceMeta({
                            hasCompleteCompoundIngredients: e.target.checked,
                          })
                        }
                        className="accent-[#16382E]"
                      />
                      已取得完整复合配料明细（R07 两阶段演示）
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[#141916]">
                      <input
                        type="checkbox"
                        checked={editingDraft.evidenceMeta?.hasRecipeProof ?? false}
                        onChange={(e) =>
                          patchDraftEvidenceMeta({ hasRecipeProof: e.target.checked })
                        }
                        className="accent-[#16382E]"
                      />
                      具备「无添加糖/不添加盐」配方凭证
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[#141916]">
                      <input
                        type="checkbox"
                        checked={editingDraft.evidenceMeta?.hasOriginProof ?? false}
                        onChange={(e) =>
                          patchDraftEvidenceMeta({ hasOriginProof: e.target.checked })
                        }
                        className="accent-[#16382E]"
                      />
                      具备产地/原料比例凭证（如宇治抹茶）
                    </label>
                  </div>
                </fieldset>

                {/* Ingredients & Allergens */}
                <fieldset className="space-y-3">
                  <legend className="text-xs font-semibold text-[#141916]">配料表与致敏物披露</legend>
                  <div>
                    <label htmlFor="prod-ingredients" className="block text-xs text-[#535E58]">
                      配料表（使用顿号或逗号分隔）
                    </label>
                    <textarea
                      id="prod-ingredients"
                      rows={2}
                      value={ingredientsText}
                      onChange={(e) => setIngredientsText(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                    />
                  </div>
                  <div>
                    <div className="text-xs text-[#535E58]">已声明致敏物类别</div>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {ALLERGEN_OPTIONS.map((label) => {
                        const checked = editingDraft.declaredAllergens.includes(label);
                        return (
                          <label
                            key={label}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
                              checked
                                ? 'border-[#16382E] bg-[#E9F1ED] text-[#16382E]'
                                : 'border-[#D4DAD6] bg-white text-[#3F4943]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDraftAllergen(label)}
                              className="accent-[#16382E]"
                            />
                            {label}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#141916]">
                    <input
                      type="checkbox"
                      checked={editingDraft.allergenReviewed}
                      onChange={(e) =>
                        setEditingDraft({ ...editingDraft, allergenReviewed: e.target.checked })
                      }
                      className="accent-[#16382E]"
                    />
                    已按实物配料表完成致敏物人工复核
                  </label>
                </fieldset>

                {/* Marketing Copy */}
                <fieldset className="space-y-3">
                  <legend className="text-xs font-semibold text-[#141916]">营销文案与介绍</legend>
                  <div>
                    <label htmlFor="prod-copy-cn" className="block text-xs text-[#535E58]">
                      内地原始营销文案（参与合规规则扫描）
                    </label>
                    <textarea
                      id="prod-copy-cn"
                      rows={2}
                      value={editingDraft.marketingCopyCn}
                      onChange={(e) =>
                        setEditingDraft({ ...editingDraft, marketingCopyCn: e.target.value })
                      }
                      className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="prod-copy-tc" className="block text-xs text-[#535E58]">
                        香港繁体卖点文案
                      </label>
                      <textarea
                        id="prod-copy-tc"
                        rows={2}
                        value={editingDraft.marketingCopyTc}
                        onChange={(e) =>
                          setEditingDraft({ ...editingDraft, marketingCopyTc: e.target.value })
                        }
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-copy-en" className="block text-xs text-[#535E58]">
                        英文卖点文案
                      </label>
                      <textarea
                        id="prod-copy-en"
                        rows={2}
                        value={editingDraft.marketingCopyEn}
                        onChange={(e) =>
                          setEditingDraft({ ...editingDraft, marketingCopyEn: e.target.value })
                        }
                        className="mt-1 w-full rounded-md border border-[#D4DAD6] px-2.5 py-1.5 text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      />
                    </div>
                  </div>
                </fieldset>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#E3E6E3] bg-[#FAFBF9] px-5 py-3.5">
                <button
                  type="button"
                  onClick={closeEditor}
                  className="rounded-md border border-[#D4DAD6] bg-white px-3.5 py-2 text-xs font-medium text-[#3F4943] transition-colors hover:bg-[#F3F5F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#16382E] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                >
                  保存商品资料
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
};
