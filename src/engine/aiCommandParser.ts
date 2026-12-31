import type {
  AiCommandPlan,
  BrandProfile,
  GeneratedSocialCopy,
  PlannedMutation,
  Product,
  StorefrontConfig,
} from '../types/domain';

const DISCOUNT_REGEX = /([1-9](?:\.[1-9])?|[1-9][0-9]?)\s*折/;

function parseChineseDiscountPercent(prompt: string): number | null {
  const match = prompt.match(DISCOUNT_REGEX);
  if (!match) return null;
  const raw = match[1];
  // e.g. "85折" -> 15% off; "8折" -> 20% off; "8.5折" -> 15% off
  let multiplier: number;
  if (raw.includes('.')) {
    multiplier = parseFloat(raw) / 10;
  } else if (raw.length === 2) {
    multiplier = parseInt(raw, 10) / 100;
  } else {
    multiplier = parseInt(raw, 10) / 10;
  }
  if (multiplier <= 0 || multiplier >= 1) return null;
  return Math.round((1 - multiplier) * 100);
}

function findProductByPromptSegment(products: Product[], text: string): Product | undefined {
  const normalized = text.toLowerCase();
  const aliasMap: Array<[string[], string]> = [
    [['冷萃乌龙', '冷萃烏龍', '乌龙茶', 'oolong'], 'ML-001'],
    [['芝士燕麦', '燕麦拿铁', 'oat latte'], 'ML-002'],
    [['茉莉白桃', '白桃茶', 'jasmine'], 'ML-003'],
    [['宇治抹茶', '抹茶拿铁', 'matcha'], 'ML-004'],
    [['桂花红茶', '桂花紅茶', 'osmanthus'], 'ML-005'],
    [['精品咖啡豆', '咖啡豆', '精品豆', 'coffee beans'], 'ML-006'],
  ];

  for (const [keywords, id] of aliasMap) {
    if (keywords.some((kw) => normalized.includes(kw))) {
      return products.find((p) => p.id === id);
    }
  }

  return products.find(
    (p) => normalized.includes(p.name.toLowerCase()) || normalized.includes(p.nameEn.toLowerCase()),
  );
}

function buildBilingualInstagramCopy(
  brand: BrandProfile,
  products: Product[],
  pinnedOrTarget?: Product,
  plannedDiscountPercent?: number,
): GeneratedSocialCopy {
  const target =
    pinnedOrTarget ??
    products.find((p) => p.isFeaturedPinned) ??
    products.find((p) => p.id === 'ML-001') ??
    products[0];

  const effectiveDiscount = plannedDiscountPercent ?? target.discountPercent;
  const finalPrice =
    effectiveDiscount > 0
      ? Math.round(target.priceHkd * (1 - effectiveDiscount / 100))
      : target.priceHkd;

  const discountLabelTc =
    effectiveDiscount > 0
      ? `限時 ${Math.round((100 - effectiveDiscount) / 10) === (100 - effectiveDiscount) / 10 ? (100 - effectiveDiscount) / 10 : 100 - effectiveDiscount} 折禮遇（HK$${finalPrice}，原價 HK$${target.priceHkd}）`
      : `精選價 HK$${target.priceHkd}`;

  const discountLabelEn =
    effectiveDiscount > 0
      ? `${effectiveDiscount}% Off Limited Offer (HK$${finalPrice}, orig. HK$${target.priceHkd})`
      : `HK$${target.priceHkd}`;

  const sugarNoteTc =
    target.nutrition.sugar !== null
      ? `每 ${target.nutrition.servingUnit} 含糖 ${target.nutrition.sugar}g，營養標示公開透明`
      : '附香港參考營養標示與完整配料披露';

  const sugarNoteEn =
    target.nutrition.sugar !== null
      ? `${target.nutrition.sugar}g sugar per ${target.nutrition.servingUnit} with transparent nutrition disclosure`
      : 'with transparent ingredients & HK label readiness';

  return {
    platform: 'Instagram',
    headlineTc: `山霧入港｜${target.nameTc}・${discountLabelTc}`,
    bodyTc: [
      `午後一點茶韻，讓節奏慢下來。${brand.nameTc} 精選「${target.nameTc}」，${target.descriptionTc}`,
      `· ${sugarNoteTc}`,
      `· 買滿 HK$${brand.freeShippingThresholdHkd} 即享香港本地免運費冷鏈直送（依店鋪配送政策）`,
      `點擊簡介連結進入官方雙語網店探索更多口味。`,
    ].join('\n'),
    hashtagsTc: ['#山霧茶研', '#香港冷萃茶', '#港島生活提案', '#當代東方茶飲', '#MistleafHK'],
    headlineEn: `${brand.nameEn} in Hong Kong | ${target.nameEn} — ${discountLabelEn}`,
    bodyEn: [
      `Pause the city pace with a clean cold-steeped pour. Discover our ${target.nameEn}: ${target.descriptionEn}`,
      `• ${sugarNoteEn}`,
      `• Free local chilled delivery across Hong Kong on orders of HK$${brand.freeShippingThresholdHkd} or more`,
      `Tap the link in bio to explore the bilingual storefront.`,
    ].join('\n'),
    hashtagsEn: ['#MistleafTeaStudio', '#HKTeaLovers', '#ColdBrewOolong', '#HongKongDrinks', '#ModernEasternTea'],
  };
}

export function parseLocalAiCommand(
  rawPrompt: string,
  brand: BrandProfile,
  products: Product[],
  storefront: StorefrontConfig,
): AiCommandPlan {
  const prompt = rawPrompt.trim();
  const mutations: PlannedMutation[] = [];
  const warnings: string[] = [];
  let socialCopy: GeneratedSocialCopy | undefined;

  const segments = prompt
    .split(/[，,。；;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let targetForCopy: Product | undefined;
  let plannedDiscountForCopy: number | undefined;

  // 1. Check pin + discount instructions
  for (const seg of segments) {
    const product = findProductByPromptSegment(products, seg);
    const wantsPin = /置顶|置頂|首屏|主推|头图/.test(seg);
    const discountPercent = parseChineseDiscountPercent(seg);
    const wantsRestorePrice = /恢复原价|恢復原價|取消折扣/.test(seg);
    const wantsOffShelf = /下架|停售|隐藏|隱藏/.test(seg);
    const wantsOnShelf = /重新上架|恢复上架|上架/.test(seg) && !wantsOffShelf;

    if (wantsPin) {
      const target = product ?? products.find((p) => p.id === 'ML-001');
      if (target) {
        targetForCopy = target;
        mutations.push({
          id: `mut-pin-${target.id}`,
          actionType: 'pin_product',
          summary: `将「${target.name}」设为首页首屏置顶主推商品`,
          targetLabel: `${target.name} (${target.sku}) · 首页主推位`,
          beforeValue:
            storefront.featuredProductId === target.id && target.isFeaturedPinned
              ? '已置顶'
              : `当前主推：${products.find((p) => p.id === storefront.featuredProductId)?.name ?? '未指定'}`,
          afterValue: `首页置顶主推：${target.name}`,
          payload: { productId: target.id },
        });
      }
    }

    if (discountPercent !== null) {
      const target = product ?? targetForCopy ?? products.find((p) => p.id === 'ML-001');
      if (target) {
        targetForCopy = target;
        plannedDiscountForCopy = discountPercent;
        const discountedPrice = Math.round(target.priceHkd * (1 - discountPercent / 100));
        const foldLabel =
          (100 - discountPercent) % 10 === 0
            ? `${(100 - discountPercent) / 10}折`
            : `${100 - discountPercent}折`;
        mutations.push({
          id: `mut-discount-${target.id}`,
          actionType: 'discount_product',
          summary: `为「${target.name}」设置 ${foldLabel}（立减 ${discountPercent}%）`,
          targetLabel: `${target.name} · 零售价与折扣`,
          beforeValue:
            target.discountPercent > 0
              ? `HK$${Math.round(target.priceHkd * (1 - target.discountPercent / 100))}（原价 HK$${target.priceHkd}，-${target.discountPercent}%）`
              : `HK$${target.priceHkd}（无折扣）`,
          afterValue: `HK$${discountedPrice}（原价 HK$${target.priceHkd}，${foldLabel}）`,
          payload: { productId: target.id, discountPercent },
        });
      }
    } else if (wantsRestorePrice && product) {
      mutations.push({
        id: `mut-restore-price-${product.id}`,
        actionType: 'discount_product',
        summary: `恢复「${product.name}」原价销售`,
        targetLabel: `${product.name} · 零售价与折扣`,
        beforeValue: `当前折扣 -${product.discountPercent}%`,
        afterValue: `HK$${product.priceHkd}（无折扣）`,
        payload: { productId: product.id, discountPercent: 0 },
      });
    }

    if (wantsOffShelf) {
      const target = product ?? products.find((p) => p.id === 'ML-006');
      if (target) {
        mutations.push({
          id: `mut-offshelf-${target.id}`,
          actionType: 'set_product_status',
          summary: `下架「${target.name}」，从前台商店目录移除`,
          targetLabel: `${target.name} (${target.sku}) · 上架状态`,
          beforeValue: target.status === 'active' ? '上架中 (active)' : '已下架 (off_shelf)',
          afterValue: '已下架 (off_shelf)',
          payload: { productId: target.id, status: 'off_shelf' },
        });
      }
    } else if (wantsOnShelf && product) {
      mutations.push({
        id: `mut-onshelf-${product.id}`,
        actionType: 'set_product_status',
        summary: `重新上架「${product.name}」`,
        targetLabel: `${product.name} (${product.sku}) · 上架状态`,
        beforeValue: product.status === 'active' ? '上架中 (active)' : '已下架 (off_shelf)',
        afterValue: '上架中 (active)',
        payload: { productId: product.id, status: 'active' },
      });
    }
  }

  // 2. Check theme / palette instructions across full prompt
  if (/暖奶油|奶油色|米奶油|cream|warm cream/i.test(prompt)) {
    mutations.push({
      id: 'mut-palette-warm-cream',
      actionType: 'update_theme_palette',
      summary: '将店铺主色调切换为「暖奶油色」柔和主题配色（保持 4.5:1 以上文本可读对比度）',
      targetLabel: '店铺 JSON 配置 · paletteOverride',
      beforeValue: `背景 ${storefront.paletteOverride.pageBg} / 主色 ${storefront.paletteOverride.primary} / 强调 ${storefront.paletteOverride.accent}`,
      afterValue: '背景 #F6EFE2 / 主色 #5A4634 / 强调 #B68D5B（暖奶油色系）',
      payload: {
        palette: {
          pageBg: '#F6EFE2',
          surfaceBg: '#FFFDF8',
          primary: '#5A4634',
          accent: '#B68D5B',
          textPrimary: '#241D17',
          textMuted: '#6B5D50',
          border: '#E5DAC6',
        },
      },
    });
  } else if (/墨绿|墨綠|深绿|东方茶韵/.test(prompt)) {
    mutations.push({
      id: 'mut-palette-pine',
      actionType: 'update_theme_palette',
      summary: '将店铺主色调切换为「深松墨绿 · 东方茶韵」配色',
      targetLabel: '店铺 JSON 配置 · paletteOverride',
      beforeValue: `背景 ${storefront.paletteOverride.pageBg} / 主色 ${storefront.paletteOverride.primary}`,
      afterValue: '背景 #FAF8F4 / 主色 #16382E / 强调 #9A7B4F',
      payload: {
        themeId: 'eastern_tea',
        palette: {
          pageBg: '#FAF8F4',
          surfaceBg: '#FFFFFF',
          primary: '#16382E',
          accent: '#9A7B4F',
          textPrimary: '#1A1E1B',
          textMuted: '#5D6660',
          border: '#E7E2D8',
        },
      },
    });
  } else if (/现代极简|極簡|黑白/.test(prompt)) {
    mutations.push({
      id: 'mut-palette-minimal',
      actionType: 'update_theme_palette',
      summary: '将店铺切换为「现代极简」主题配色',
      targetLabel: '店铺 JSON 配置 · themeId & paletteOverride',
      beforeValue: `主题 ${storefront.themeId} / 主色 ${storefront.paletteOverride.primary}`,
      afterValue: '主题 modern_minimal / 主色 #14171A',
      payload: {
        themeId: 'modern_minimal',
        palette: {
          pageBg: '#FFFFFF',
          surfaceBg: '#F9FAFB',
          primary: '#14171A',
          accent: '#2E5A4C',
          textPrimary: '#111315',
          textMuted: '#5E646C',
          border: '#E4E7EB',
        },
      },
    });
  }

  // 3. Check Instagram bilingual copy generation
  if (/instagram|ig|推广文案|推廣文案|社媒文案|双语文案|雙語文案/i.test(prompt)) {
    socialCopy = buildBilingualInstagramCopy(brand, products, targetForCopy, plannedDiscountForCopy);
    mutations.push({
      id: 'mut-social-ig',
      actionType: 'generate_social_copy',
      summary: '生成符合香港合规口径的繁英双语 Instagram 推广文案',
      targetLabel: '社媒宣发草稿 · Instagram（繁中 + 英文）',
      beforeValue: '暂无本次活动文案',
      afterValue: `已生成双语帖文与标签（围绕「${(targetForCopy ?? products[0]).nameTc}」）`,
      payload: { generated: true },
    });
  }

  if (mutations.length === 0) {
    warnings.push(
      '当前为本地模拟解析器（Phase 1 零付费 API 模式），未识别到匹配的预设指令。请尝试例如：「将冷萃乌龙置顶首页并打85折」、「下架精品咖啡豆」、「把主色调换成暖奶油色」、「生成繁英双语Instagram推广文案」或其组合指令。',
    );
  }

  return {
    id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    prompt,
    createdAt: new Date().toISOString(),
    mode: 'local_mock',
    mutations,
    socialCopy,
    status: 'planned',
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}
