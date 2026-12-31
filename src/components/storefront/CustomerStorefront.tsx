import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Globe,
  Info,
  Lock,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS, formatHkd } from '../ui/Badges';
import { NUTRITION_FIELD_LABELS, inspectProductAllergens } from '../../engine/complianceEngine';
import { buildAssetFallbackChain, resolveAssetUrl } from '../../utils/assetUrl';
import type {
  AllergenInspectionBreakdown,
  BrandProfile,
  CartItem,
  ComplianceIssue,
  ComputedComplianceStatus,
  NutritionFieldKey,
  Product,
  ProductCategory,
  StorefrontConfig,
} from '../../types/domain';

interface CustomerStorefrontProps {
  brand: BrandProfile;
  products: Product[];
  config: StorefrontConfig;
  complianceStatusMap: Record<string, ComputedComplianceStatus>;
  productIssuesMap?: Record<string, ComplianceIssue[]>;
  allergenInspectionMap?: Record<string, AllergenInspectionBreakdown>;
  localeOverride?: 'tc' | 'en';
  onLocaleChange?: (locale: 'tc' | 'en') => void;
  compactMobilePreview?: boolean;
  standaloneMode?: boolean;
  onBackToWorkbench?: () => void;
}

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

const ALLERGEN_TRANSLATIONS: Record<string, { tc: string; en: string }> = {
  '奶类及乳制品': { tc: '奶類及乳製品', en: 'Milk & Dairy' },
  '含麸质谷类': { tc: '含麩質穀類', en: 'Cereals Containing Gluten' },
  '花生、大豆及制品': { tc: '花生、大豆及製品', en: 'Peanuts & Soybeans' },
  '大豆及大豆制品': { tc: '大豆及大豆製品', en: 'Soybeans' },
  '木本坚果及制品': { tc: '木本堅果及製品', en: 'Tree Nuts' },
  '木本坚果': { tc: '木本堅果', en: 'Tree Nuts' },
  '花生': { tc: '花生', en: 'Peanuts' },
  '蛋类及蛋制品': { tc: '蛋類及蛋製品', en: 'Eggs' },
  '甲壳类动物及制品': { tc: '甲殼類動物及製品', en: 'Crustacea' },
  '鱼类及鱼类制品': { tc: '魚類及魚類製品', en: 'Fish' },
  '亚硫酸盐（≥10ppm）': { tc: '亞硫酸鹽（≥10ppm）', en: 'Sulphites (≥10ppm)' },
};

const DEFAULT_HERO_ASSET = '/assets/mistleaf/hero-banner.jpg';

function getEffectivePrice(product: Product): number {
  if (product.discountPercent > 0) {
    return Math.round(product.priceHkd * (1 - product.discountPercent / 100));
  }
  return product.priceHkd;
}

/**
 * Checks whether a product's marketing copy contradicts its measured nutrition facts
 * or has an open unconfirmed claim/advertising compliance issue.
 * Prevents showing contradictory "0糖0卡" copy alongside "糖 1.8g/100ml" on the storefront.
 */
function hasCopyContradiction(
  product: Product,
  issues: ComplianceIssue[] | undefined,
): boolean {
  const openClaimIssue = (issues ?? []).some(
    (i) =>
      !i.manualConfirmation &&
      (i.ruleCategory === 'nutrition_claim' || i.ruleCategory === 'advertising_claim'),
  );
  if (openClaimIssue) return true;

  const combinedCopy = `${product.marketingCopyCn} ${product.marketingCopyTc} ${product.marketingCopyEn}`.toLowerCase();
  if (
    product.nutrition.sugar !== null &&
    product.nutrition.sugar > 0.5 &&
    /(0糖|零糖|无糖|無糖|0\s*sugar|sugar[\s-]*free)/i.test(combinedCopy)
  ) {
    return true;
  }
  const fatLimit = product.isLiquid ? 1.5 : 3.0;
  if (
    product.nutrition.totalFat !== null &&
    product.nutrition.totalFat > fatLimit &&
    /(低脂|轻脂|輕脂|low[\s-]*fat)/i.test(combinedCopy)
  ) {
    return true;
  }
  return false;
}

function getSafeCustomerCopy(
  product: Product,
  locale: 'tc' | 'en',
  issues: ComplianceIssue[] | undefined,
): { text: string; suppressedContradiction: boolean } {
  const contradicted = hasCopyContradiction(product, issues);
  if (contradicted) {
    return {
      text: locale === 'tc' ? product.descriptionTc : product.descriptionEn,
      suppressedContradiction: true,
    };
  }
  return {
    text: locale === 'tc' ? product.marketingCopyTc : product.marketingCopyEn,
    suppressedContradiction: false,
  };
}

function translateAllergenList(labels: string[], locale: 'tc' | 'en'): string {
  return labels
    .map((label) =>
      locale === 'tc'
        ? (ALLERGEN_TRANSLATIONS[label]?.tc ?? label)
        : (ALLERGEN_TRANSLATIONS[label]?.en ?? label),
    )
    .join(locale === 'tc' ? '、' : ', ');
}

export const CustomerStorefront: React.FC<CustomerStorefrontProps> = ({
  brand,
  products,
  config,
  complianceStatusMap,
  productIssuesMap,
  allergenInspectionMap,
  localeOverride,
  onLocaleChange,
  compactMobilePreview = false,
  standaloneMode = false,
  onBackToWorkbench,
}) => {
  const [internalLocale, setInternalLocale] = useState<'tc' | 'en'>(config.defaultLocale);
  const locale = localeOverride ?? internalLocale;

  const setLocale = (next: 'tc' | 'en') => {
    setInternalLocale(next);
    onLocaleChange?.(next);
  };

  const [selectedCategory, setSelectedCategory] = useState<'all' | ProductCategory>('all');
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [detailQty, setDetailQty] = useState(1);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [gateNotice, setGateNotice] = useState<string | null>(null);
  const [orderReceipt, setOrderReceipt] = useState<{
    orderNo: string;
    totalHkd: number;
    district: string;
    paymentMethod: string;
    itemCount: number;
  } | null>(null);

  // Resilient Hero Image fallback chain (prevents broken image icons in embedded preview & store)
  const heroCandidates = useMemo(
    () => buildAssetFallbackChain(config.hero.imageUrl, brand.heroImageUrl, DEFAULT_HERO_ASSET),
    [config.hero.imageUrl, brand.heroImageUrl],
  );
  const [heroCandidateIdx, setHeroCandidateIdx] = useState(0);
  const [heroAllFailed, setHeroAllFailed] = useState(false);

  useEffect(() => {
    setHeroCandidateIdx(0);
    setHeroAllFailed(false);
  }, [heroCandidates]);

  const currentHeroSrc = heroCandidates[heroCandidateIdx] ?? resolveAssetUrl(DEFAULT_HERO_ASSET, DEFAULT_HERO_ASSET);

  // Sandbox checkout form fields
  const [recipientName, setRecipientName] = useState('陳嘉欣 / Janice Chan');
  const [district, setDistrict] = useState('香港島 · 中西區');
  const [address, setAddress] = useState('上環皇后大道中 288 號（沙盒模擬地址）');
  const [paymentMethod, setPaymentMethod] = useState<'fps' | 'payme' | 'card'>('fps');
  // R12-C Product Policy: Direct marketing consent checkbox MUST default to unchecked (false)
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  const palette = config.paletteOverride;
  const isSerif = config.themeId === 'eastern_tea';
  const cardRadiusClass =
    config.themeId === 'modern_minimal'
      ? 'rounded-sm'
      : config.themeId === 'botanical_fresh'
        ? 'rounded-2xl'
        : 'rounded-lg';

  const getAllergenBreakdown = (product: Product): AllergenInspectionBreakdown => {
    return allergenInspectionMap?.[product.id] ?? inspectProductAllergens(product);
  };

  const isAllergenBlocked = (bd: AllergenInspectionBreakdown): boolean =>
    bd.disclosureStatus === 'BLOCK_UNDECLARED' ||
    bd.disclosureStatus === 'BLOCK_NUT_NAMING' ||
    bd.disclosureStatus === 'BLOCK_PRECAUTIONARY_MISUSE';

  const isProductPurchaseBlocked = (product: Product): boolean => {
    const status = complianceStatusMap[product.id];
    const allergenBd = getAllergenBreakdown(product);
    return status === 'blocked' || isAllergenBlocked(allergenBd);
  };

  // In standalone customer storefront, ALWAYS hide high-risk blocked items;
  // in studio preview, obey config.hideComplianceBlockedProducts (default true) while still blocking purchase.
  const shouldHideBlocked = standaloneMode ? true : config.hideComplianceBlockedProducts;

  const hiddenBlockedProducts = useMemo(
    () =>
      products.filter(
        (p) => p.status === 'active' && isProductPurchaseBlocked(p),
      ),
    [products, complianceStatusMap, allergenInspectionMap],
  );

  const visibleProducts = useMemo(() => {
    const activeOnly = products.filter((p) => {
      if (p.status !== 'active') return false;
      if (shouldHideBlocked && isProductPurchaseBlocked(p)) {
        return false;
      }
      return true;
    });

    return [...activeOnly].sort((a, b) => {
      const aBlocked = isProductPurchaseBlocked(a) ? 1 : 0;
      const bBlocked = isProductPurchaseBlocked(b) ? 1 : 0;
      if (aBlocked !== bBlocked) return aBlocked - bBlocked;
      const aPinned = a.isFeaturedPinned || a.id === config.featuredProductId ? 1 : 0;
      const bPinned = b.isFeaturedPinned || b.id === config.featuredProductId ? 1 : 0;
      return bPinned - aPinned;
    });
  }, [products, shouldHideBlocked, config.featuredProductId, complianceStatusMap, allergenInspectionMap]);

  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'all') return visibleProducts;
    return visibleProducts.filter((p) => p.category === selectedCategory);
  }, [visibleProducts, selectedCategory]);

  const featuredProduct = useMemo(() => {
    const eligible = visibleProducts.filter((p) => !isProductPurchaseBlocked(p));
    const pool = eligible.length > 0 ? eligible : visibleProducts;
    return (
      pool.find((p) => p.isFeaturedPinned) ??
      pool.find((p) => p.id === config.featuredProductId) ??
      pool[0]
    );
  }, [visibleProducts, config.featuredProductId]);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const cartLines = useMemo(() => {
    return cart
      .map((item) => {
        const product = productById.get(item.productId);
        if (!product) return null;
        const unitPrice = getEffectivePrice(product);
        const blocked = isProductPurchaseBlocked(product);
        return {
          product,
          quantity: item.quantity,
          unitPrice,
          lineTotal: unitPrice * item.quantity,
          blocked,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [cart, productById, complianceStatusMap, allergenInspectionMap]);

  const hasBlockedInCart = cartLines.some((l) => l.blocked);
  const cartItemCount = cartLines.reduce((acc, l) => acc + l.quantity, 0);
  const cartSubtotal = cartLines.reduce((acc, l) => acc + l.lineTotal, 0);
  const freeShippingReached = cartSubtotal >= brand.freeShippingThresholdHkd || cartSubtotal === 0;
  const shippingFee = freeShippingReached ? 0 : 28;
  const orderTotal = cartSubtotal + shippingFee;

  const addToCart = (productId: string, qty = 1) => {
    const target = productById.get(productId);
    if (!target) return;
    if (isProductPurchaseBlocked(target)) {
      setGateNotice(
        locale === 'tc'
          ? `「${target.nameTc}」正處於高風險合規攔截狀態，已禁止加入購物袋及結帳；請先於合規審查中心完成修訂與覆核。`
          : `"${target.nameEn}" is currently under a high-risk compliance hold and cannot be added to bag or purchased.`,
      );
      return;
    }
    setGateNotice(null);
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === productId);
      if (existing) {
        return prev.map((i) =>
          i.productId === productId ? { ...i, quantity: i.quantity + qty } : i,
        );
      }
      return [...prev, { productId, quantity: qty }];
    });
    setCartOpen(true);
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const handlePlaceSandboxOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasBlockedInCart || cartLines.length === 0) return;
    const orderNo = `BB-HK-${new Date().getFullYear()}${String(Date.now()).slice(-5)}`;
    const payLabels = {
      fps: locale === 'tc' ? '轉數快 FPS（模擬）' : 'FPS Faster Payment (Simulated)',
      payme: locale === 'tc' ? 'PayMe（模擬）' : 'PayMe (Simulated)',
      card: locale === 'tc' ? '信用卡（模擬）' : 'Credit Card (Simulated)',
    };
    setOrderReceipt({
      orderNo,
      totalHkd: orderTotal,
      district,
      paymentMethod: payLabels[paymentMethod],
      itemCount: cartItemCount,
    });
    setCart([]);
  };

  const gridColsClass = compactMobilePreview
    ? 'grid-cols-1'
    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  const renderAllergenDetailBox = (product: Product) => {
    const bd = getAllergenBreakdown(product);

    if (isAllergenBlocked(bd)) {
      const detectedText = translateAllergenList(
        bd.detected.map((d) => d.labelCn),
        locale,
      );
      return (
        <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
          <div className="flex items-center gap-1.5 font-semibold">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {locale === 'tc'
                ? '致敏物未聲明（高風險合規攔截）'
                : 'Undeclared Allergen (Compliance Hold)'}
            </span>
          </div>
          <p className="mt-1 leading-relaxed">
            {locale === 'tc'
              ? `系統從配料表檢出疑似含「${detectedText}」，惟商戶尚未完成法定致敏物聲明與覆核（此為「未聲明」，絕非「不含致敏物」）。為保障食品安全，本商品暫停開放下單。`
              : `Ingredients indicate ${detectedText}, which has not yet been declared or verified by the merchant (undeclared does NOT mean allergen-free). Ordering is disabled until resolved.`}
          </p>
        </div>
      );
    }

    if (
      bd.disclosureStatus === 'NEEDS_INFO_SOURCE' ||
      bd.disclosureStatus === 'NEEDS_INFO_BACK_LABEL'
    ) {
      const terms = bd.sourceVerificationNeeded.map((s) => s.term).join('、');
      return (
        <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#78350F]">
          <div className="font-semibold">
            {locale === 'tc'
              ? '致敏物來源待核實（非確認不含）'
              : 'Allergen Source Verification Pending'}
          </div>
          <p className="mt-1 leading-relaxed">
            {locale === 'tc'
              ? `配料含「${terms}」，商戶正核實原料具體來源以確定是否屬香港 8 類法定致敏物，敏感人士購買前請先留意實物包裝。`
              : `Ingredients contain "${terms}" whose allergen source is currently being verified with the supplier.`}
          </p>
        </div>
      );
    }

    if (bd.disclosureStatus === 'NEEDS_INFO_REVIEW') {
      const declaredText = translateAllergenList(bd.declaredNormalized, locale);
      return (
        <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#78350F]">
          <div className="font-semibold">
            {locale === 'tc'
              ? '致敏物提示（商戶覆核中）'
              : 'Allergen Notice (Verification Pending)'}
          </div>
          <p className="mt-1 leading-relaxed">
            {locale === 'tc'
              ? `本產品已初步標示含有：${declaredText}。商戶正完成實物標籤終核，對上述成分敏感人士請注意。`
              : `Preliminarily declared to contain: ${declaredText}. Final physical label verification is pending.`}
          </p>
        </div>
      );
    }

    if (bd.disclosureStatus === 'PASS_DISCLOSED') {
      const declaredText = translateAllergenList(bd.declaredNormalized, locale);
      return (
        <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#78350F]">
          <div className="font-semibold">
            {locale === 'tc' ? '致敏物提示 Allergen Notice' : 'Allergen Notice'}
          </div>
          <p className="mt-1 leading-relaxed">
            {locale === 'tc'
              ? `本產品含有：${declaredText}。對上述成分敏感人士請注意。`
              : `Contains: ${declaredText}. Please check carefully if you have food allergies.`}
          </p>
        </div>
      );
    }

    // not_applicable: distinguish merchant-reviewed clean vs unreviewed!
    if (product.allergenReviewed) {
      return (
        <div className="rounded-md border border-[#BBF7D0] bg-[#ECFDF3] p-3 text-xs text-[#14532D]">
          <div className="font-semibold">
            {locale === 'tc' ? '致敏物核查狀態' : 'Allergen Verification Status'}
          </div>
          <p className="mt-1 leading-relaxed">
            {locale === 'tc'
              ? '經商戶核對配料表，目前未檢出香港 8 類法定致敏物（仍請以實物包裝及生產線交叉接觸標示為準）。'
              : 'Merchant-reviewed ingredients show none of Hong Kong’s 8 statutory allergens (always verify physical packaging for cross-contact notices).'}
          </p>
        </div>
      );
    }

    return (
      <div className="rounded-md border border-[#E3E6E3] bg-[#F7F8F7] p-3 text-xs text-[#3F4943]">
        <div className="font-semibold">
          {locale === 'tc' ? '致敏物核查待確認（未聲明）' : 'Allergen Check Unconfirmed'}
        </div>
        <p className="mt-1 leading-relaxed">
          {locale === 'tc'
            ? '商戶尚未完成配料致敏物核對確認；未聲明不代表確認不含法定致敏物。'
            : 'Merchant has not yet signed off allergen verification; undeclared does not guarantee allergen-free.'}
        </p>
      </div>
    );
  };

  return (
    <div
      className="relative min-h-full w-full transition-colors duration-200"
      style={{
        backgroundColor: palette.pageBg,
        color: palette.textPrimary,
      }}
    >
      {/* Announcement Bar */}
      {config.announcementBar.enabled ? (
        <div
          className="px-4 py-2 text-center text-[11px] font-medium text-white"
          style={{ backgroundColor: palette.primary }}
        >
          {locale === 'tc' ? config.announcementBar.textTc : config.announcementBar.textEn}
        </div>
      ) : null}

      {/* Compliance Gate Alert Banner */}
      {gateNotice ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{gateNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setGateNotice(null)}
            aria-label="關閉攔截提示"
            className="rounded p-1 hover:bg-[#FEE2E2]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Storefront Sticky Navbar */}
      <header
        className="sticky top-0 z-20 border-b backdrop-blur-md"
        style={{
          backgroundColor: `${palette.surfaceBg}EB`,
          borderColor: palette.border,
        }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {standaloneMode && onBackToWorkbench ? (
              <button
                type="button"
                onClick={onBackToWorkbench}
                className="mr-1 inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors hover:opacity-80 focus-visible:outline-none focus-visible:ring-2"
                style={{ borderColor: palette.border, color: palette.textPrimary }}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{locale === 'tc' ? '返回工作台' : 'Workbench'}</span>
              </button>
            ) : null}
            <img
              src={resolveAssetUrl(brand.logoUrl, '/assets/mistleaf/logo.svg')}
              alt={brand.nameTc}
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-md object-cover"
            />
            <div className="min-w-0">
              <div
                className={`truncate text-sm font-semibold tracking-tight ${isSerif ? 'font-serif text-base' : ''}`}
              >
                {locale === 'tc' ? brand.nameTc : brand.nameEn}
              </div>
              <div className="truncate text-[10px]" style={{ color: palette.textMuted }} translate="no">
                {locale === 'tc' ? brand.nameEn : brand.nameTc}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setLocale(locale === 'tc' ? 'en' : 'tc')}
              aria-label="切換繁體中文或英文"
              className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors hover:opacity-80 focus-visible:outline-none focus-visible:ring-2"
              style={{
                borderColor: palette.border,
                backgroundColor: palette.surfaceBg,
                color: palette.textPrimary,
              }}
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{locale === 'tc' ? 'EN' : '繁中'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={locale === 'tc' ? '打開購物袋' : 'Open Shopping Bag'}
              className="relative inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2"
              style={{ backgroundColor: palette.primary }}
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{locale === 'tc' ? '購物袋' : 'Bag'}</span>
              <span className="tabular-nums rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]">
                {cartItemCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Brand Hero */}
      <section className="relative overflow-hidden border-b" style={{ borderColor: palette.border }}>
        <div
          className={`relative mx-auto max-w-6xl ${compactMobilePreview ? 'px-4 py-6' : 'px-4 py-8 sm:px-6 sm:py-12'}`}
        >
          <div
            className={`relative overflow-hidden border ${cardRadiusClass} ${compactMobilePreview ? 'h-64' : 'h-72 sm:h-[420px]'}`}
            style={{ borderColor: palette.border, backgroundColor: palette.primary }}
          >
            {!heroAllFailed ? (
              <img
                key={currentHeroSrc}
                src={currentHeroSrc}
                alt={locale === 'tc' ? config.hero.titleTc : config.hero.titleEn}
                width={1200}
                height={620}
                fetchPriority="high"
                onError={() => {
                  if (heroCandidateIdx + 1 < heroCandidates.length) {
                    setHeroCandidateIdx((i) => i + 1);
                  } else {
                    setHeroAllFailed(true);
                  }
                }}
                className="block h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full items-start justify-end p-4"
                style={{
                  background: `linear-gradient(135deg, ${palette.primary} 0%, ${palette.accent} 100%)`,
                }}
              >
                <span className="rounded bg-black/40 px-2.5 py-1 text-[11px] text-white/90">
                  {locale === 'tc'
                    ? '主視覺圖片暫未就緒，已啟用品牌色背景回退'
                    : 'Hero image unavailable — using brand backdrop fallback'}
                </span>
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/15" />

            <div className="absolute inset-0 flex flex-col justify-end p-5 text-white sm:p-10">
              <div className="max-w-xl space-y-2.5">
                <span
                  className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium text-white/95 backdrop-blur-xs"
                  style={{ backgroundColor: `${palette.primary}CC` }}
                >
                  {locale === 'tc' ? config.hero.badgeTc : config.hero.badgeEn}
                </span>
                <h1
                  className={`font-semibold leading-tight tracking-tight text-white ${
                    isSerif
                      ? compactMobilePreview
                        ? 'font-serif text-2xl'
                        : 'font-serif text-3xl sm:text-5xl'
                      : compactMobilePreview
                        ? 'text-xl'
                        : 'text-2xl sm:text-4xl'
                  }`}
                >
                  {locale === 'tc' ? config.hero.titleTc : config.hero.titleEn}
                </h1>
                <p className="max-w-lg text-xs leading-relaxed text-white/90 sm:text-sm">
                  {locale === 'tc' ? config.hero.subtitleTc : config.hero.subtitleEn}
                </p>
                <div className="pt-2">
                  <a
                    href="#store-catalog"
                    className="inline-flex items-center gap-1.5 rounded-md bg-white px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    style={{ color: palette.primary }}
                  >
                    {locale === 'tc' ? config.hero.ctaTc : config.hero.ctaEn}
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Featured Spotlight Banner */}
          {config.sections.showFeaturedSpotlight && featuredProduct ? (() => {
            const spotlightBlocked = isProductPurchaseBlocked(featuredProduct);
            const safeCopy = getSafeCustomerCopy(
              featuredProduct,
              locale,
              productIssuesMap?.[featuredProduct.id],
            );
            return (
              <div
                className={`mt-5 flex flex-col justify-between gap-4 border p-4 sm:flex-row sm:items-center ${cardRadiusClass}`}
                style={{
                  backgroundColor: palette.surfaceBg,
                  borderColor: spotlightBlocked ? '#FECACA' : palette.border,
                }}
              >
                <div className="flex items-center gap-3.5">
                  <img
                    src={resolveAssetUrl(featuredProduct.image, '/assets/mistleaf/cold-brew-oolong.jpg')}
                    alt={locale === 'tc' ? featuredProduct.nameTc : featuredProduct.nameEn}
                    width={68}
                    height={68}
                    className={`h-16 w-16 shrink-0 border object-cover ${cardRadiusClass}`}
                    style={{ borderColor: palette.border }}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-medium text-white"
                        style={{ backgroundColor: palette.accent }}
                      >
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        {locale === 'tc' ? '主推置頂' : 'Featured Pick'}
                      </span>
                      {featuredProduct.discountPercent > 0 ? (
                        <span className="shrink-0 whitespace-nowrap rounded bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-semibold text-[#991B1B]">
                          {locale === 'tc'
                            ? `限時 ${100 - featuredProduct.discountPercent} 折`
                            : `${featuredProduct.discountPercent}% OFF`}
                        </span>
                      ) : null}
                      {spotlightBlocked ? (
                        <span className="shrink-0 whitespace-nowrap rounded bg-[#991B1B] px-2 py-0.5 text-[10px] font-semibold text-white">
                          {locale === 'tc' ? '合規攔截中' : 'Compliance Hold'}
                        </span>
                      ) : null}
                    </div>
                    <div className={`mt-1 text-sm font-semibold ${isSerif ? 'font-serif text-base' : ''}`}>
                      {locale === 'tc' ? featuredProduct.nameTc : featuredProduct.nameEn}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-xs" style={{ color: palette.textMuted }}>
                      {safeCopy.text}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                  <div className="text-right tabular-nums">
                    <div className="text-base font-semibold" style={{ color: palette.primary }}>
                      {formatHkd(getEffectivePrice(featuredProduct))}
                    </div>
                    {featuredProduct.discountPercent > 0 ? (
                      <div className="text-xs line-through" style={{ color: palette.textMuted }}>
                        {formatHkd(featuredProduct.priceHkd)}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={spotlightBlocked}
                    onClick={() => addToCart(featuredProduct.id, 1)}
                    className="rounded-md px-3.5 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2"
                    style={{ backgroundColor: spotlightBlocked ? '#991B1B' : palette.primary }}
                  >
                    {spotlightBlocked
                      ? locale === 'tc'
                        ? '暫禁下單'
                        : 'Unavailable'
                      : locale === 'tc'
                        ? '立即選購'
                        : 'Add Now'}
                  </button>
                </div>
              </div>
            );
          })() : null}
        </div>
      </section>

      {/* Compliance Trust Bar */}
      {config.sections.showComplianceTrustBar ? (
        <section className="border-b" style={{ borderColor: palette.border, backgroundColor: palette.surfaceBg }}>
          <div
            className={`mx-auto grid max-w-6xl gap-3 px-4 py-3.5 text-xs sm:px-6 ${
              compactMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'
            }`}
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: palette.primary }} aria-hidden="true" />
              <span>
                {locale === 'tc'
                  ? '附香港參考 1+7 營養標示與配料表'
                  : 'Transparent HK 1+7 Nutrition & Ingredients'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: palette.accent }} aria-hidden="true" />
              <span>
                {locale === 'tc'
                  ? '高風險合規商品自動攔截，不可下單'
                  : 'High-risk items auto-gated from checkout'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: palette.primary }} aria-hidden="true" />
              <span>
                {locale === 'tc'
                  ? `香港本地滿 HK$${brand.freeShippingThresholdHkd} 免運費`
                  : `Free HK Delivery over HK$${brand.freeShippingThresholdHkd}`}
              </span>
            </div>
          </div>
        </section>
      ) : null}

      {/* Product Catalog Section */}
      <section id="store-catalog" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-8 sm:px-6">
        {shouldHideBlocked && hiddenBlockedProducts.length > 0 ? (
          <div className="mb-5 flex items-start gap-2.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#78350F]">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309]" aria-hidden="true" />
            <p className="leading-relaxed">
              {locale === 'tc'
                ? `合規門禁已生效：${hiddenBlockedProducts.length} 款高風險攔截商品（${hiddenBlockedProducts.map((p) => p.nameTc).join('、')}）已自動隱藏並禁止交易，待商戶於工作台完成修訂覆核後才會上架。`
                : `Compliance gate active: ${hiddenBlockedProducts.length} high-risk blocked item(s) (${hiddenBlockedProducts.map((p) => p.nameEn).join(', ')}) are hidden and blocked from purchase until resolved in the workbench.`}
            </p>
          </div>
        ) : null}

        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2
              className={`font-semibold tracking-tight ${
                isSerif ? 'font-serif text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
              }`}
            >
              {locale === 'tc' ? '茶飲與精品咖啡系列' : 'Tea & Specialty Coffee Collection'}
            </h2>
            <p className="mt-1 text-xs" style={{ color: palette.textMuted }}>
              {locale === 'tc'
                ? `共 ${filteredProducts.length} 款目前展示商品，點擊商品卡片可查閱完整營養資料及致敏物狀態`
                : `${filteredProducts.length} displayed items — select any product for full nutrition & allergen details`}
            </p>
          </div>

          {/* Category Filter Pills */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {(
              [
                ['all', locale === 'tc' ? '全部' : 'All'],
                ['cold_tea', locale === 'tc' ? CATEGORY_LABELS.cold_tea.tc : CATEGORY_LABELS.cold_tea.en],
                ['craft_latte', locale === 'tc' ? CATEGORY_LABELS.craft_latte.tc : CATEGORY_LABELS.craft_latte.en],
                ['fruit_tea', locale === 'tc' ? CATEGORY_LABELS.fruit_tea.tc : CATEGORY_LABELS.fruit_tea.en],
                ['coffee_beans', locale === 'tc' ? CATEGORY_LABELS.coffee_beans.tc : CATEGORY_LABELS.coffee_beans.en],
              ] as const
            ).map(([catId, label]) => {
              const active = selectedCategory === catId;
              return (
                <button
                  key={catId}
                  type="button"
                  onClick={() => setSelectedCategory(catId)}
                  className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2"
                  style={
                    active
                      ? {
                          backgroundColor: palette.primary,
                          borderColor: palette.primary,
                          color: '#FFFFFF',
                        }
                      : {
                          backgroundColor: palette.surfaceBg,
                          borderColor: palette.border,
                          color: palette.textPrimary,
                        }
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Product Cards Grid */}
        <div className={`mt-6 grid gap-5 ${gridColsClass}`}>
          {filteredProducts.map((product) => {
            const finalPrice = getEffectivePrice(product);
            const hasMissingNutrition = NUTRITION_ORDER.some((k) => product.nutrition[k] === null);
            const isPinned = product.isFeaturedPinned || product.id === config.featuredProductId;
            const purchaseBlocked = isProductPurchaseBlocked(product);
            const allergenBd = getAllergenBreakdown(product);
            const safeCopy = getSafeCustomerCopy(product, locale, productIssuesMap?.[product.id]);

            return (
              <article
                key={product.id}
                className={`flex flex-col overflow-hidden border transition-colors ${cardRadiusClass}`}
                style={{
                  backgroundColor: palette.surfaceBg,
                  borderColor: purchaseBlocked ? '#FECACA' : palette.border,
                }}
              >
                <div className="relative aspect-square overflow-hidden bg-black/5">
                  <img
                    src={resolveAssetUrl(product.image, '/assets/mistleaf/cold-brew-oolong.jpg')}
                    alt={locale === 'tc' ? product.nameTc : product.nameEn}
                    width={480}
                    height={480}
                    loading="lazy"
                    className={`h-full w-full object-cover ${purchaseBlocked ? 'opacity-80' : ''}`}
                  />
                  <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                    {purchaseBlocked ? (
                      <span className="inline-flex items-center gap-1 rounded bg-[#991B1B] px-2 py-0.5 text-[10px] font-medium text-white">
                        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                        {locale === 'tc' ? '高風險攔截 · 暫禁下單' : 'Compliance Hold'}
                      </span>
                    ) : null}
                    {isPinned ? (
                      <span
                        className="rounded px-2 py-0.5 text-[10px] font-medium text-white"
                        style={{ backgroundColor: palette.primary }}
                      >
                        {locale === 'tc' ? '置頂推薦' : 'Featured'}
                      </span>
                    ) : null}
                    {product.discountPercent > 0 ? (
                      <span className="rounded bg-[#991B1B] px-2 py-0.5 text-[10px] font-medium text-white">
                        {locale === 'tc'
                          ? `${100 - product.discountPercent} 折`
                          : `-${product.discountPercent}%`}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px]" style={{ color: palette.textMuted }}>
                        {locale === 'tc'
                          ? CATEGORY_LABELS[product.category].tc
                          : CATEGORY_LABELS[product.category].en}{' '}
                        · {product.unitVolume}
                      </div>
                      <h3 className={`mt-0.5 text-base font-semibold ${isSerif ? 'font-serif text-lg' : ''}`}>
                        {locale === 'tc' ? product.nameTc : product.nameEn}
                      </h3>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <div className="text-sm font-semibold" style={{ color: palette.primary }}>
                        {formatHkd(finalPrice)}
                      </div>
                      {product.discountPercent > 0 ? (
                        <div className="text-[11px] line-through" style={{ color: palette.textMuted }}>
                          {formatHkd(product.priceHkd)}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <p className="mt-2 line-clamp-2 flex-1 text-xs leading-relaxed" style={{ color: palette.textMuted }}>
                    {safeCopy.text}
                  </p>

                  {safeCopy.suppressedContradiction ? (
                    <div className="mt-2 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[10px] text-[#991B1B]">
                      {locale === 'tc'
                        ? '原促銷宣稱與營養數據或法規衝突，已自動屏蔽並回退客觀描述'
                        : 'Conflicting promo copy automatically suppressed pending compliance revision'}
                    </div>
                  ) : null}

                  {/* Nutrition & Allergen Quick Pills */}
                  {config.sections.showNutritionAndAllergenBadges ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {product.nutrition.sugar !== null ? (
                        <span
                          className="rounded border px-2 py-0.5 text-[10px] tabular-nums"
                          style={{ borderColor: palette.border, color: palette.textMuted }}
                        >
                          {locale === 'tc'
                            ? `糖 ${product.nutrition.sugar}g / ${product.nutrition.servingUnit}`
                            : `Sugar ${product.nutrition.sugar}g / ${product.nutrition.servingUnit}`}
                        </span>
                      ) : null}
                      {hasMissingNutrition ? (
                        <span className="rounded border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[10px] text-[#1E40AF]">
                          {locale === 'tc' ? '部分營養數值待補錄' : 'Partial nutrition pending'}
                        </span>
                      ) : null}
                      {isAllergenBlocked(allergenBd) ? (
                        <span className="rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-medium text-[#991B1B]">
                          {locale === 'tc'
                            ? `致敏物未聲明：疑似含${translateAllergenList(allergenBd.undeclaredGroups, 'tc')}`
                            : `Undeclared allergen: ${translateAllergenList(allergenBd.undeclaredGroups, 'en')}`}
                        </span>
                      ) : allergenBd.declaredNormalized.length > 0 ? (
                        <span className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[10px] text-[#92400E]">
                          {locale === 'tc'
                            ? `含：${translateAllergenList(allergenBd.declaredNormalized, 'tc')}`
                            : `Contains: ${translateAllergenList(allergenBd.declaredNormalized, 'en')}`}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="mt-4 flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDetailProduct(product);
                        setDetailQty(1);
                      }}
                      className="flex-1 rounded-md border px-3 py-2 text-xs font-medium transition-colors hover:opacity-80 focus-visible:outline-none focus-visible:ring-2"
                      style={{
                        borderColor: palette.border,
                        color: palette.textPrimary,
                      }}
                    >
                      {locale === 'tc' ? '營養與詳情' : 'Details'}
                    </button>
                    <button
                      type="button"
                      disabled={purchaseBlocked}
                      onClick={() => addToCart(product.id, 1)}
                      className="flex-1 rounded-md px-3 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2"
                      style={{ backgroundColor: purchaseBlocked ? '#991B1B' : palette.primary }}
                    >
                      {purchaseBlocked
                        ? locale === 'tc'
                          ? '合規攔截禁購'
                          : 'Hold · Blocked'
                        : locale === 'tc'
                          ? '加入購物袋'
                          : 'Add to Bag'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {filteredProducts.length === 0 ? (
          <div
            className={`mt-6 border px-6 py-12 text-center text-xs ${cardRadiusClass}`}
            style={{ backgroundColor: palette.surfaceBg, borderColor: palette.border, color: palette.textMuted }}
          >
            {locale === 'tc'
              ? '此分類目前暫無已通過合規門禁的在售商品。'
              : 'No compliance-cleared items are currently active in this category.'}
          </div>
        ) : null}
      </section>

      {/* Bilingual PDPO & Returns Footer */}
      {config.sections.showPdpoFooter ? (
        <footer
          className="mt-8 border-t"
          style={{
            backgroundColor: palette.surfaceBg,
            borderColor: palette.border,
          }}
        >
          <div
            className={`mx-auto grid max-w-6xl gap-6 px-4 py-8 text-xs sm:px-6 ${
              compactMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'
            }`}
          >
            <div>
              <div className={`text-sm font-semibold ${isSerif ? 'font-serif text-base' : ''}`}>
                {locale === 'tc' ? brand.nameTc : brand.nameEn}
              </div>
              <p className="mt-2 leading-relaxed" style={{ color: palette.textMuted }}>
                {locale === 'tc' ? brand.storyTc : brand.storyEn}
              </p>
              <p className="mt-2 text-[11px]" style={{ color: palette.textMuted }} translate="no">
                {brand.contactEmail} · {brand.instagramHandle}
              </p>
            </div>

            <div>
              <div className="font-semibold">
                {locale === 'tc' ? config.footer.privacyTitleTc : config.footer.privacyTitleEn}
              </div>
              <p className="mt-2 leading-relaxed" style={{ color: palette.textMuted }}>
                {locale === 'tc' ? config.footer.privacyBodyTc : config.footer.privacyBodyEn}
              </p>
            </div>

            <div>
              <div className="font-semibold">
                {locale === 'tc' ? '冷鏈配送與退換條款（演示）' : 'Chilled Delivery & Returns (Demo)'}
              </div>
              <p className="mt-2 leading-relaxed" style={{ color: palette.textMuted }}>
                {locale === 'tc' ? config.footer.returnPolicyTc : config.footer.returnPolicyEn}
              </p>
            </div>
          </div>
        </footer>
      ) : null}

      {/* Product Detail Modal */}
      {detailProduct ? (() => {
        const detailBlocked = isProductPurchaseBlocked(detailProduct);
        const detailSafeCopy = getSafeCustomerCopy(
          detailProduct,
          locale,
          productIssuesMap?.[detailProduct.id],
        );

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={locale === 'tc' ? detailProduct.nameTc : detailProduct.nameEn}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-6 overscroll-contain"
          >
            <div
              className={`flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden border bg-white text-[#141916] shadow-2xl ${cardRadiusClass}`}
              style={{ borderColor: palette.border }}
            >
              <div className="flex items-center justify-between border-b border-[#E3E6E3] px-5 py-3.5">
                <div className="min-w-0">
                  <h3 className={`truncate text-base font-semibold ${isSerif ? 'font-serif text-lg' : ''}`}>
                    {locale === 'tc' ? detailProduct.nameTc : detailProduct.nameEn}
                  </h3>
                  <p className="text-xs text-[#535E58]" translate="no">
                    {detailProduct.sku} · {detailProduct.unitVolume}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailProduct(null)}
                  aria-label="關閉商品詳情"
                  className="rounded-md p-1.5 text-[#535E58] hover:bg-[#F3F5F3]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-12">
                <div className="space-y-3 md:col-span-5">
                  <img
                    src={resolveAssetUrl(detailProduct.image, '/assets/mistleaf/cold-brew-oolong.jpg')}
                    alt={locale === 'tc' ? detailProduct.nameTc : detailProduct.nameEn}
                    width={420}
                    height={420}
                    className="aspect-square w-full rounded-md border border-[#E3E6E3] object-cover"
                  />
                  <div className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-3 text-xs">
                    <div className="font-semibold text-[#141916]">
                      {locale === 'tc' ? '配料表 Ingredients' : 'Ingredients'}
                    </div>
                    <p className="mt-1 leading-relaxed text-[#535E58]">
                      {detailProduct.ingredients.join('、')}
                    </p>
                  </div>

                  {/* Accurate Allergen Box (strictly separates undeclared vs verified allergen-free!) */}
                  {renderAllergenDetailBox(detailProduct)}
                </div>

                <div className="space-y-4 md:col-span-7">
                  <div>
                    <div className="flex items-baseline gap-2.5 tabular-nums">
                      <span className="text-2xl font-semibold" style={{ color: palette.primary }}>
                        {formatHkd(getEffectivePrice(detailProduct))}
                      </span>
                      {detailProduct.discountPercent > 0 ? (
                        <span className="text-sm text-[#7C8781] line-through">
                          {formatHkd(detailProduct.priceHkd)}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#3F4943]">
                      {locale === 'tc' ? detailProduct.descriptionTc : detailProduct.descriptionEn}
                    </p>
                    {detailSafeCopy.suppressedContradiction ? (
                      <div className="mt-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                        {locale === 'tc'
                          ? '已屏蔽原衝突宣稱文案：商品實測營養數據與原宣傳語不符，須於合規中心修訂後方可恢復顯示。'
                          : 'Conflicting marketing copy suppressed because it contradicts measured nutrition facts or HK claim rules.'}
                      </div>
                    ) : (
                      <p className="mt-2 rounded-md bg-[#F7F8F7] px-3 py-2 text-xs text-[#141916]">
                        {detailSafeCopy.text}
                      </p>
                    )}
                  </div>

                  {/* HK 1+7 Nutrition Table */}
                  <div className="overflow-hidden rounded-md border border-[#E3E6E3]">
                    <div className="flex items-center justify-between border-b border-[#E3E6E3] bg-[#F7F8F7] px-3.5 py-2 text-xs font-semibold">
                      <span>
                        {locale === 'tc'
                          ? '營養資料 Nutrition Information（香港 1+7 格式）'
                          : 'Nutrition Information (HK 1+7 Format)'}
                      </span>
                      <span className="font-mono text-[11px] text-[#535E58]">
                        每 {detailProduct.nutrition.servingUnit}
                      </span>
                    </div>
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-[#E3E6E3]">
                        {NUTRITION_ORDER.map((field) => {
                          const meta = NUTRITION_FIELD_LABELS[field];
                          const val = detailProduct.nutrition[field];
                          return (
                            <tr key={field}>
                              <td className="px-3.5 py-2 text-[#3F4943]">
                                {locale === 'tc' ? `${meta.tc} ${meta.en}` : meta.en}
                              </td>
                              <td className="px-3.5 py-2 text-right font-medium tabular-nums">
                                {val === null ? (
                                  <span className="rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[11px] text-[#1E40AF]">
                                    {locale === 'tc' ? '待補充檢測值' : 'Pending Lab Data'}
                                  </span>
                                ) : (
                                  `${val} ${meta.unit}`
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Add to Bag Controls (Gated for Blocked Products!) */}
                  {detailBlocked ? (
                    <div className="flex items-center gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
                      <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {locale === 'tc'
                          ? '此商品處於高風險合規攔截狀態，暫停開放加入購物袋與下單。'
                          : 'This item is under a compliance hold and cannot be purchased.'}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 pt-1">
                      <div className="inline-flex items-center rounded-md border border-[#D4DAD6]">
                        <button
                          type="button"
                          aria-label="減少數量"
                          onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                          className="px-2.5 py-2 text-[#3F4943] hover:bg-[#F3F5F3]"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-9 text-center text-xs font-medium tabular-nums">
                          {detailQty}
                        </span>
                        <button
                          type="button"
                          aria-label="增加數量"
                          onClick={() => setDetailQty((q) => q + 1)}
                          className="px-2.5 py-2 text-[#3F4943] hover:bg-[#F3F5F3]"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          addToCart(detailProduct.id, detailQty);
                          setDetailProduct(null);
                        }}
                        className="flex-1 rounded-md px-4 py-2.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
                        style={{ backgroundColor: palette.primary }}
                      >
                        {locale === 'tc'
                          ? `加入購物袋 · ${formatHkd(getEffectivePrice(detailProduct) * detailQty)}`
                          : `Add to Bag · ${formatHkd(getEffectivePrice(detailProduct) * detailQty)}`}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })() : null}

      {/* Shopping Cart Slide-over Drawer */}
      {cartOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={locale === 'tc' ? '購物袋' : 'Shopping Bag'}
          className="fixed inset-0 z-50 flex justify-end bg-black/40 overscroll-contain"
        >
          <div className="flex h-full w-full max-w-md flex-col bg-white text-[#141916] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E3E6E3] px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4" style={{ color: palette.primary }} aria-hidden="true" />
                <h3 className="text-sm font-semibold">
                  {locale === 'tc' ? `購物袋（${cartItemCount}）` : `Shopping Bag (${cartItemCount})`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="關閉購物袋"
                className="rounded-md p-1.5 text-[#535E58] hover:bg-[#F3F5F3]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Free Delivery Progress */}
            <div className="border-b border-[#E3E6E3] bg-[#FAFBF9] px-5 py-3 text-xs">
              {cartSubtotal === 0 ? (
                <span className="text-[#535E58]">
                  {locale === 'tc'
                    ? `買滿 HK$${brand.freeShippingThresholdHkd} 即享香港本地冷鏈免運費`
                    : `Free local HK delivery on orders over HK$${brand.freeShippingThresholdHkd}`}
                </span>
              ) : freeShippingReached ? (
                <span className="font-medium text-[#14532D]">
                  {locale === 'tc'
                    ? '已達標！本單享有香港本地免費冷鏈配送'
                    : 'Unlocked! Free local Hong Kong chilled delivery'}
                </span>
              ) : (
                <span className="text-[#3F4943]">
                  {locale === 'tc'
                    ? `再添購 ${formatHkd(brand.freeShippingThresholdHkd - cartSubtotal)} 即享免運費`
                    : `Add ${formatHkd(brand.freeShippingThresholdHkd - cartSubtotal)} more for free HK delivery`}
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {cartLines.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[#535E58]">
                  <ShoppingBag className="h-8 w-8 text-[#CBD2CE]" aria-hidden="true" />
                  <p className="mt-2.5">
                    {locale === 'tc' ? '購物袋目前是空的，歡迎挑選心儀茶飲。' : 'Your bag is currently empty.'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#E3E6E3]">
                  {cartLines.map(({ product, quantity, unitPrice, lineTotal, blocked }) => (
                    <li key={product.id} className="flex gap-3 py-3.5">
                      <img
                        src={resolveAssetUrl(product.image, '/assets/mistleaf/cold-brew-oolong.jpg')}
                        alt={locale === 'tc' ? product.nameTc : product.nameEn}
                        width={56}
                        height={56}
                        className="h-14 w-14 shrink-0 rounded-md border border-[#E3E6E3] object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-[#141916]">
                            {locale === 'tc' ? product.nameTc : product.nameEn}
                          </span>
                          <button
                            type="button"
                            aria-label="移除商品"
                            onClick={() => updateCartQty(product.id, -quantity)}
                            className="text-[#7C8781] hover:text-[#991B1B]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        {blocked ? (
                          <div className="mt-1 rounded bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-medium text-[#991B1B]">
                            {locale === 'tc'
                              ? '高風險合規攔截中（請先移除方可結帳）'
                              : 'Compliance hold — remove before checkout'}
                          </div>
                        ) : null}
                        <div className="mt-0.5 text-[11px] tabular-nums text-[#535E58]">
                          {formatHkd(unitPrice)} × {quantity} = {formatHkd(lineTotal)}
                        </div>
                        <div className="mt-2 inline-flex items-center rounded border border-[#D4DAD6]">
                          <button
                            type="button"
                            aria-label="減少一件"
                            onClick={() => updateCartQty(product.id, -1)}
                            className="px-2 py-1 text-[#3F4943] hover:bg-[#F3F5F3]"
                          >
                            <Minus className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <span className="w-7 text-center text-xs tabular-nums">{quantity}</span>
                          <button
                            type="button"
                            aria-label="增加一件"
                            disabled={blocked}
                            onClick={() => updateCartQty(product.id, 1)}
                            className="px-2 py-1 text-[#3F4943] hover:bg-[#F3F5F3] disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {cartLines.length > 0 ? (
              <div className="space-y-3 border-t border-[#E3E6E3] bg-[#FAFBF9] p-5 text-xs">
                <div className="flex justify-between text-[#535E58]">
                  <span>{locale === 'tc' ? '商品小計' : 'Subtotal'}</span>
                  <span className="tabular-nums">{formatHkd(cartSubtotal)}</span>
                </div>
                <div className="flex justify-between text-[#535E58]">
                  <span>{locale === 'tc' ? '本地冷鏈運費' : 'Local Delivery'}</span>
                  <span className="tabular-nums">
                    {shippingFee === 0 ? (locale === 'tc' ? '免費' : 'Free') : formatHkd(shippingFee)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#E3E6E3] pt-2.5 text-sm font-semibold text-[#141916]">
                  <span>{locale === 'tc' ? '預計總額' : 'Total'}</span>
                  <span className="tabular-nums">{formatHkd(orderTotal)}</span>
                </div>
                <button
                  type="button"
                  disabled={hasBlockedInCart}
                  onClick={() => {
                    setCartOpen(false);
                    setOrderReceipt(null);
                    setCheckoutOpen(true);
                  }}
                  className="w-full rounded-md py-2.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  style={{ backgroundColor: hasBlockedInCart ? '#991B1B' : palette.primary }}
                >
                  {hasBlockedInCart
                    ? locale === 'tc'
                      ? '含合規攔截商品，請先移除'
                      : 'Remove Blocked Items to Checkout'
                    : locale === 'tc'
                      ? '前往模擬結帳（沙盒）'
                      : 'Proceed to Sandbox Checkout'}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Simulated Sandbox Checkout Modal */}
      {checkoutOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="沙盒模擬結帳"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 overscroll-contain"
        >
          <div className="w-full max-w-lg rounded-lg border border-[#E3E6E3] bg-white text-[#141916] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E3E6E3] px-5 py-4">
              <h3 className="text-sm font-semibold">
                {orderReceipt
                  ? locale === 'tc'
                    ? '模擬訂單已成立'
                    : 'Sandbox Order Confirmed'
                  : locale === 'tc'
                    ? '模擬結帳（香港本地配送沙盒）'
                    : 'Simulated Checkout (HK Sandbox)'}
              </h3>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                aria-label="關閉結帳視窗"
                className="rounded-md p-1.5 text-[#535E58] hover:bg-[#F3F5F3]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {orderReceipt ? (
              <div className="space-y-4 p-6 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-[#15803D]" aria-hidden="true" />
                <div>
                  <div className="text-base font-semibold text-[#141916]">
                    {locale === 'tc' ? '感謝體驗！沙盒訂單已生成' : 'Sandbox Order Created'}
                  </div>
                  <p className="mt-1 font-mono text-xs text-[#535E58]">{orderReceipt.orderNo}</p>
                </div>
                <div className="space-y-1.5 rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-4 text-left text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#535E58]">{locale === 'tc' ? '商品數量' : 'Items'}</span>
                    <span className="tabular-nums font-medium">{orderReceipt.itemCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#535E58]">{locale === 'tc' ? '配送地區' : 'District'}</span>
                    <span className="font-medium">{orderReceipt.district}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#535E58]">{locale === 'tc' ? '模擬付款方式' : 'Payment'}</span>
                    <span className="font-medium">{orderReceipt.paymentMethod}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#E3E6E3] pt-2 font-semibold">
                    <span>{locale === 'tc' ? '模擬總金額' : 'Simulated Total'}</span>
                    <span className="tabular-nums">{formatHkd(orderReceipt.totalHkd)}</span>
                  </div>
                </div>
                <p className="text-[11px] text-[#535E58]">
                  {locale === 'tc'
                    ? '提示：此為本地沙盒演示，未產生真實扣款及外部數據傳輸。'
                    : 'Note: Local sandbox only — no real payment or external transfer occurred.'}
                </p>
                <button
                  type="button"
                  onClick={() => setCheckoutOpen(false)}
                  className="w-full rounded-md py-2 text-xs font-medium text-white"
                  style={{ backgroundColor: palette.primary }}
                >
                  {locale === 'tc' ? '返回商店繼續瀏覽' : 'Continue Browsing'}
                </button>
              </div>
            ) : (
              <form onSubmit={handlePlaceSandboxOrder} className="space-y-4 p-5 text-xs">
                <div className="flex items-start gap-2 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[#1E40AF]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {locale === 'tc'
                      ? '本頁面為本地模擬結帳演示，不接入真實支付通道，請勿填寫真實銀行卡資料。'
                      : 'Local sandbox checkout simulation only — no live payment gateway connected.'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="chk-name" className="block font-medium text-[#141916]">
                      {locale === 'tc' ? '收件人姓名' : 'Recipient Name'}
                    </label>
                    <input
                      id="chk-name"
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#D4DAD6] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="chk-district" className="block font-medium text-[#141916]">
                      {locale === 'tc' ? '香港配送區域' : 'Hong Kong District'}
                    </label>
                    <select
                      id="chk-district"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-xs"
                    >
                      <option value="香港島 · 中西區">香港島 · 中西區</option>
                      <option value="九龍 · 油尖旺區">九龍 · 油尖旺區</option>
                      <option value="新界 · 沙田區">新界 · 沙田區</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="chk-addr" className="block font-medium text-[#141916]">
                    {locale === 'tc' ? '模擬送貨地址' : 'Simulated Delivery Address'}
                  </label>
                  <input
                    id="chk-addr"
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D4DAD6] px-3 py-2 text-xs"
                  />
                </div>

                <fieldset>
                  <legend className="font-medium text-[#141916]">
                    {locale === 'tc' ? '選擇模擬付款方式' : 'Simulated Payment Option'}
                  </legend>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {(
                      [
                        ['fps', '轉數快 FPS'],
                        ['payme', 'PayMe'],
                        ['card', '信用卡'],
                      ] as const
                    ).map(([val, label]) => (
                      <label
                        key={val}
                        className={`flex cursor-pointer items-center justify-center rounded-md border py-2 font-medium transition-colors ${
                          paymentMethod === val
                            ? 'border-[#16382E] bg-[#F3F7F5] text-[#16382E]'
                            : 'border-[#D4DAD6] bg-white text-[#535E58]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={val}
                          checked={paymentMethod === val}
                          onChange={() => setPaymentMethod(val)}
                          className="sr-only"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-3 text-[11px] leading-relaxed text-[#535E58]">
                  <div className="font-semibold text-[#141916]">
                    {locale === 'tc'
                      ? '收集個人資料聲明（PICS · 草稿範本，待商戶核定）'
                      : 'Personal Information Collection Statement (PICS · Draft Template)'}
                  </div>
                  <p className="mt-1">
                    {locale === 'tc'
                      ? '本沙盒表單所填資料僅作本地模擬訂單展示，不會作真實保存或第三方轉交。正式營運時須列明資料用途、轉移類別及查閱/改正聯絡途徑。'
                      : 'Fields entered in this sandbox checkout are strictly for local UI simulation and are never stored or shared externally.'}
                  </p>
                  <label className="mt-2 flex cursor-pointer items-start gap-2 text-[#141916]">
                    <input
                      type="checkbox"
                      checked={marketingOptIn}
                      onChange={(e) => setMarketingOptIn(e.target.checked)}
                      className="mt-0.5 accent-[#16382E]"
                    />
                    <span>
                      {locale === 'tc'
                        ? '本人同意接收最新茶飲推廣資訊（預設不勾選 · 遵循香港 PDPO 直接促銷同意原則 R12-C）'
                        : 'I agree to receive promotional updates (unchecked by default per HK PDPO R12-C direct marketing consent rule)'}
                    </span>
                  </label>
                </div>

                <div className="flex items-center justify-between border-t border-[#E3E6E3] pt-3 text-sm font-semibold">
                  <span>{locale === 'tc' ? '應付模擬金額' : 'Simulated Total'}</span>
                  <span className="tabular-nums" style={{ color: palette.primary }}>
                    {formatHkd(orderTotal)}
                  </span>
                </div>

                <button
                  type="submit"
                  className="w-full rounded-md py-2.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: palette.primary }}
                >
                  {locale === 'tc' ? '提交模擬訂單' : 'Place Sandbox Order'}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
