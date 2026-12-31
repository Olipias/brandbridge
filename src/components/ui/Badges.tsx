import React from 'react';
import type {
  BasisType,
  CheckStatus,
  ComputedComplianceStatus,
  ConflictStatus,
  CorpusClassification,
  EvidenceSourceType,
  ProductCategory,
  ProductListingStatus,
  RuleSeverity,
  ThreeTierVerdict,
} from '../../types/domain';

export const CATEGORY_LABELS: Record<ProductCategory, { cn: string; tc: string; en: string }> = {
  cold_tea: { cn: '冷萃原茶', tc: '冷萃原茶', en: 'Cold Brew Tea' },
  craft_latte: { cn: '东方特调拿铁', tc: '東方特調拿鐵', en: 'Craft Tea Latte' },
  fruit_tea: { cn: '鲜果冷泡茶', tc: '鮮果冷泡茶', en: 'Fruit Iced Tea' },
  coffee_beans: { cn: '精品咖啡豆', tc: '精品咖啡豆', en: 'Specialty Beans' },
};

export const CheckStatusBadge: React.FC<{ status: CheckStatus }> = ({ status }) => {
  const map: Record<CheckStatus, { label: string; cls: string; dot: string }> = {
    PASS: {
      label: '通过 PASS',
      cls: 'bg-[#ECFDF3] text-[#14532D] border-[#BBF7D0]',
      dot: 'bg-[#15803D]',
    },
    NEEDS_INFO: {
      label: '待补充 NEEDS_INFO',
      cls: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
      dot: 'bg-[#D97706]',
    },
    BLOCK: {
      label: '拦截 BLOCK',
      cls: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
      dot: 'bg-[#DC2626]',
    },
    NOT_APPLICABLE: {
      label: '不适用 N/A',
      cls: 'bg-[#F3F4F6] text-[#4B5563] border-[#D1D5DB]',
      dot: 'bg-[#6B7280]',
    },
  };
  const item = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium ${item.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} aria-hidden="true" />
      {item.label}
    </span>
  );
};

export const ThreeTierVerdictBadge: React.FC<{
  verdict: ThreeTierVerdict | 'NOT_APPLICABLE';
}> = ({ verdict }) => {
  const map: Record<
    ThreeTierVerdict | 'NOT_APPLICABLE',
    { label: string; cls: string; dot: string }
  > = {
    FAIL: {
      label: 'FAIL · 已确认冲突（拦截）',
      cls: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
      dot: 'bg-[#DC2626]',
    },
    PENDING_EVIDENCE: {
      label: 'PENDING_EVIDENCE · 待补证',
      cls: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
      dot: 'bg-[#D97706]',
    },
    PASS: {
      label: 'PASS · 证据达标',
      cls: 'bg-[#ECFDF3] text-[#14532D] border-[#BBF7D0]',
      dot: 'bg-[#15803D]',
    },
    NOT_APPLICABLE: {
      label: 'N/A · 无该类声称',
      cls: 'bg-[#F3F4F6] text-[#4B5563] border-[#D1D5DB]',
      dot: 'bg-[#6B7280]',
    },
  };
  const item = map[verdict];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium ${item.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} aria-hidden="true" />
      {item.label}
    </span>
  );
};

export const EvidenceSourceBadge: React.FC<{ sourceType: EvidenceSourceType }> = ({
  sourceType,
}) => {
  const map: Record<EvidenceSourceType, { label: string; cls: string }> = {
    LABEL: {
      label: '实物标签值',
      cls: 'bg-[#ECFDF3] text-[#14532D] border-[#BBF7D0]',
    },
    LAB_REPORT: {
      label: '检测报告值',
      cls: 'bg-[#ECFDF3] text-[#14532D] border-[#BBF7D0]',
    },
    MANUAL_VERIFIED: {
      label: '人工核实值',
      cls: 'bg-[#F3F7F5] text-[#16382E] border-[#C9DBD3]',
    },
    SUPPLIER: {
      label: '供应商资料',
      cls: 'bg-[#F3F7F5] text-[#16382E] border-[#C9DBD3]',
    },
    MERCHANT: {
      label: '官方页面录值',
      cls: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
    },
    THIRD_PARTY: {
      label: '第三方数据（待核）',
      cls: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
    },
    ESTIMATED: {
      label: '推算值（禁止定案）',
      cls: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
    },
    DEMO: {
      label: '模拟演示值',
      cls: 'bg-[#F7F8F7] text-[#535E58] border-[#E3E6E3]',
    },
    UNKNOWN: {
      label: '未知来源',
      cls: 'bg-[#F3F4F6] text-[#4B5563] border-[#D1D5DB]',
    },
  };
  const item = map[sourceType];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-medium ${item.cls}`}
    >
      {item.label}
    </span>
  );
};

export const ConflictStatusBadge: React.FC<{ conflict: ConflictStatus }> = ({ conflict }) => {
  const map: Record<ConflictStatus, { label: string; cls: string }> = {
    CONFIRMED: {
      label: '已确认冲突',
      cls: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
    },
    SUSPECTED: {
      label: '疑似冲突/风险',
      cls: 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]',
    },
    NONE: {
      label: '无冲突',
      cls: 'bg-[#F7F8F7] text-[#535E58] border-[#E3E6E3]',
    },
  };
  const item = map[conflict];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-medium ${item.cls}`}
    >
      {item.label}
    </span>
  );
};

export const BasisTypeBadge: React.FC<{ basisType: BasisType }> = ({ basisType }) => {
  const map: Record<BasisType, string> = {
    REGULATORY: '法规条款预检',
    OFFICIAL_GUIDANCE: '官方技术指引',
    PRODUCT_POLICY: '项目安全策略',
    MANUAL_REVIEW: '人工复核项',
  };
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded border border-[#E3E6E3] bg-[#F7F8F7] px-1.5 py-0.5 text-[10px] font-medium text-[#3F4943]">
      {map[basisType]}
    </span>
  );
};

export const CorpusClassBadge: React.FC<{ classification: CorpusClassification }> = ({
  classification,
}) => {
  const map: Record<CorpusClassification, { label: string; cls: string }> = {
    T: {
      label: 'T · 表达模板',
      cls: 'bg-[#ECFDF3] text-[#14532D] border-[#BBF7D0]',
    },
    V: {
      label: 'V · 证据变量',
      cls: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
    },
    X: {
      label: 'X · 须重写（禁止原样）',
      cls: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
    },
  };
  const item = map[classification];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-medium ${item.cls}`}
    >
      {item.label}
    </span>
  );
};

export const ComplianceStatusBadge: React.FC<{ status: ComputedComplianceStatus }> = ({
  status,
}) => {
  const styles: Record<ComputedComplianceStatus, { label: string; cls: string; dot: string }> = {
    compliant: {
      label: '预检通过',
      cls: 'bg-[#ECFDF3] text-[#14532D] border-[#BBF7D0]',
      dot: 'bg-[#15803D]',
    },
    needs_review: {
      label: '待补充 / 复核',
      cls: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
      dot: 'bg-[#D97706]',
    },
    pending_supplement: {
      label: '营养数据待补充',
      cls: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
      dot: 'bg-[#2563EB]',
    },
    blocked: {
      label: '预检拦截',
      cls: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
      dot: 'bg-[#DC2626]',
    },
  };

  const item = styles[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${item.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} aria-hidden="true" />
      {item.label}
    </span>
  );
};

export const ListingStatusBadge: React.FC<{ status: ProductListingStatus }> = ({ status }) => {
  const styles: Record<ProductListingStatus, { label: string; cls: string }> = {
    active: {
      label: '上架中',
      cls: 'bg-[#F3F7F5] text-[#16382E] border-[#C9DBD3]',
    },
    off_shelf: {
      label: '已下架',
      cls: 'bg-[#F3F4F6] text-[#4B5563] border-[#D1D5DB]',
    },
    draft: {
      label: '草稿',
      cls: 'bg-[#F9FAFB] text-[#6B7280] border-[#E5E7EB]',
    },
  };

  const item = styles[status];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${item.cls}`}
    >
      {item.label}
    </span>
  );
};

export const SeverityBadge: React.FC<{ severity: RuleSeverity }> = ({ severity }) => {
  const styles: Record<RuleSeverity, { label: string; cls: string }> = {
    high: {
      label: '拦截 BLOCK',
      cls: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
    },
    medium: {
      label: '待补充 / 复核',
      cls: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
    },
    missing_fact: {
      label: '数据待补充（不可跳过）',
      cls: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
    },
  };

  const item = styles[severity];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${item.cls}`}
    >
      {item.label}
    </span>
  );
};

export function formatHkd(amount: number): string {
  return new Intl.NumberFormat('zh-HK', {
    style: 'currency',
    currency: 'HKD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatTimeShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
