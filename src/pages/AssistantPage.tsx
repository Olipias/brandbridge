import React, { useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  Redo2,
  Send,
  Server,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { formatTimeShort } from '../components/ui/Badges';
import { SERVER_AI_SPEC, planAiOperation } from '../services/aiService';
import { useWorkspace } from '../store/WorkspaceContext';
import type { GeneratedSocialCopy, WorkbenchPageId } from '../types/domain';

interface AssistantPageProps {
  onNavigate: (page: WorkbenchPageId) => void;
}

const PRESET_COMMANDS = [
  '将冷萃乌龙置顶首页并打85折',
  '下架精品咖啡豆',
  '把主色调换成暖奶油色',
  '生成繁英双语Instagram推广文案',
  '将冷萃乌龙置顶首页并打85折，下架精品咖啡豆，把主色调换成暖奶油色，生成繁英双语Instagram推广文案',
];

export const AssistantPage: React.FC<AssistantPageProps> = ({ onNavigate }) => {
  const {
    state,
    setAiMode,
    addAiPlan,
    executeAiPlan,
    cancelAiPlan,
    undoLastAiAction,
    redoLastAiAction,
    showToast,
  } = useWorkspace();

  const [prompt, setPrompt] = useState('');
  const [planning, setPlanning] = useState(false);

  const handleSubmit = async (rawText?: string) => {
    const text = (rawText ?? prompt).trim();
    if (!text) return;
    setPlanning(true);
    try {
      const plan = await planAiOperation({
        prompt: text,
        mode: state.aiMode,
        brand: state.brand,
        products: state.products,
        storefront: state.storefront,
      });
      addAiPlan(plan);
      setPrompt('');
    } finally {
      setPlanning(false);
    }
  };

  const handleCopySocial = async (copy: GeneratedSocialCopy, lang: 'tc' | 'en' | 'both') => {
    const tcBlock = `${copy.headlineTc}\n\n${copy.bodyTc}\n\n${copy.hashtagsTc.join(' ')}`;
    const enBlock = `${copy.headlineEn}\n\n${copy.bodyEn}\n\n${copy.hashtagsEn.join(' ')}`;
    const payload = lang === 'tc' ? tcBlock : lang === 'en' ? enBlock : `${tcBlock}\n\n---\n\n${enBlock}`;

    try {
      await navigator.clipboard.writeText(payload);
      showToast('已复制 Instagram 推广文案至剪贴板');
    } catch {
      showToast('浏览器未授权剪贴板访问，请手动选中复制');
    }
  };

  return (
    <div className="space-y-5">
      {/* Mode Switcher & Safety Architecture Strip */}
      <section className="rounded-lg border border-[#E3E6E3] bg-white p-4">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[#141916]">自然语言经营助手</h2>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                  state.aiMode === 'local_mock'
                    ? 'border-[#C9DBD3] bg-[#F3F7F5] text-[#16382E]'
                    : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                }`}
              >
                {state.aiMode === 'local_mock'
                  ? '本地模拟解析模式（Phase 1 零付费 API）'
                  : '未来云端 AI 模式（Phase 2 预留接口）'}
              </span>
            </div>
            <p className="text-xs text-[#535E58]">
              指令先解析为结构化变更计划（修改前 → 修改后），经人工确认后才真正更新商品与店铺 JSON，全程支持撤销与恢复。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-[#E3E6E3] bg-[#F7F8F7] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setAiMode('local_mock')}
                className={`rounded px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                  state.aiMode === 'local_mock'
                    ? 'bg-white text-[#16382E] shadow-2xs'
                    : 'text-[#535E58] hover:text-[#141916]'
                }`}
              >
                本地模拟模式
              </button>
              <button
                type="button"
                onClick={() => setAiMode('cloud_reserved')}
                className={`rounded px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E] ${
                  state.aiMode === 'cloud_reserved'
                    ? 'bg-white text-[#141916] shadow-2xs'
                    : 'text-[#535E58] hover:text-[#141916]'
                }`}
              >
                未来真实 AI 模式
              </button>
            </div>

            <button
              type="button"
              onClick={undoLastAiAction}
              disabled={state.undoStack.length === 0}
              className="inline-flex items-center gap-1 rounded-md border border-[#E3E6E3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F3F5F3] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              撤销 ({state.undoStack.length})
            </button>

            <button
              type="button"
              onClick={redoLastAiAction}
              disabled={state.redoStack.length === 0}
              className="inline-flex items-center gap-1 rounded-md border border-[#E3E6E3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141916] transition-colors hover:bg-[#F3F5F3] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              恢复 ({state.redoStack.length})
            </button>
          </div>
        </div>

        {state.aiMode === 'cloud_reserved' ? (
          <div className="mt-3 flex items-start gap-2.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#78350F]">
            <Server className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
            <div className="space-y-1">
              <div className="font-semibold">
                服务端真实 AI 接口预留说明（<span className="font-mono">{SERVER_AI_SPEC.method} {SERVER_AI_SPEC.endpoint}</span>）
              </div>
              <p>{SERVER_AI_SPEC.keyStoragePolicy}</p>
              <p>Phase 1 不调用任何付费大模型 API；请切回「本地模拟模式」演示完整指令执行链路。</p>
            </div>
          </div>
        ) : null}
      </section>

      {/* Command Composer & Presets */}
      <section className="rounded-lg border border-[#E3E6E3] bg-white p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          <label htmlFor="ai-command-input" className="block text-xs font-semibold text-[#141916]">
            输入经营指令（支持单条或复合指令）
          </label>
          <div className="mt-2 flex flex-col gap-2.5 sm:flex-row">
            <input
              id="ai-command-input"
              type="text"
              autoComplete="off"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="例如：将冷萃乌龙置顶首页并打85折，下架精品咖啡豆，把主色调换成暖奶油色…"
              className="flex-1 rounded-md border border-[#D4DAD6] bg-white px-3.5 py-2.5 text-sm text-[#141916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            />
            <button
              type="submit"
              disabled={planning || !prompt.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#16382E] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {planning ? '解析计划中…' : '生成执行计划'}
            </button>
          </div>
        </form>

        <div className="mt-4">
          <div className="text-[11px] font-medium text-[#535E58]">演示指令快捷触发：</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESET_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => void handleSubmit(cmd)}
                className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] px-2.5 py-1.5 text-left text-xs text-[#141916] transition-colors hover:border-[#16382E] hover:bg-[#F3F7F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Planned & Historical Command Cards */}
      <section className="space-y-4">
        {state.aiHistory.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#D4DAD6] bg-white px-6 py-12 text-center">
            <Bot className="h-7 w-7 text-[#16382E]" aria-hidden="true" />
            <h3 className="mt-2.5 text-sm font-semibold text-[#141916]">尚未发起经营指令</h3>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-[#535E58]">
              点击上方任意预设指令，系统将先展示拟修改的商品字段与店铺 JSON 差异预览，确认后再真正写入并即时刷新店铺。
            </p>
          </div>
        ) : null}

        {state.aiHistory.map((plan) => (
          <article
            key={plan.id}
            className={`rounded-lg border bg-white ${
              plan.status === 'planned'
                ? 'border-[#16382E]'
                : plan.status === 'executed'
                  ? 'border-[#BBF7D0]'
                  : 'border-[#E3E6E3]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E6E3] px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-[#16382E]" aria-hidden="true" />
                <h3 className="truncate text-sm font-semibold text-[#141916]">{plan.prompt}</h3>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono text-[11px] text-[#7C8781]">
                  {formatTimeShort(plan.createdAt)}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                    plan.status === 'planned'
                      ? 'border-[#C9DBD3] bg-[#F3F7F5] text-[#16382E]'
                      : plan.status === 'executed'
                        ? 'border-[#BBF7D0] bg-[#ECFDF3] text-[#14532D]'
                        : plan.status === 'undone'
                          ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                          : 'border-[#E3E6E3] bg-[#F7F8F7] text-[#535E58]'
                  }`}
                >
                  {plan.status === 'planned'
                    ? '待确认执行'
                    : plan.status === 'executed'
                      ? '已执行生效'
                      : plan.status === 'undone'
                        ? '已撤销'
                        : '已取消'}
                </span>
              </div>
            </div>

            <div className="space-y-4 p-5">
              {plan.warnings?.length ? (
                <div className="flex items-start gap-2 rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="space-y-1">
                    {plan.warnings.map((w) => (
                      <p key={w}>{w}</p>
                    ))}
                  </div>
                </div>
              ) : null}

              {plan.mutations.length > 0 ? (
                <div className="overflow-x-auto rounded-md border border-[#E3E6E3]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E3E6E3] bg-[#F7F8F7] text-[#535E58]">
                        <th className="px-3.5 py-2 font-medium">计划执行动作</th>
                        <th className="px-3.5 py-2 font-medium">影响对象</th>
                        <th className="px-3.5 py-2 font-medium">变更前</th>
                        <th className="px-3.5 py-2 font-medium">拟变更为</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6E3]">
                      {plan.mutations.map((m) => (
                        <tr key={m.id}>
                          <td className="px-3.5 py-2.5 font-medium text-[#141916]">{m.summary}</td>
                          <td className="px-3.5 py-2.5 text-[#535E58]">{m.targetLabel}</td>
                          <td className="px-3.5 py-2.5 text-[#7C8781]">{m.beforeValue}</td>
                          <td className="px-3.5 py-2.5 font-medium text-[#16382E]">
                            {m.afterValue}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {/* Bilingual Instagram Copy Output */}
              {plan.socialCopy ? (
                <div className="rounded-md border border-[#E3E6E3] bg-[#FAFBF9] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E6E3] pb-2.5">
                    <span className="text-xs font-semibold text-[#141916]">
                      繁英双语 Instagram 推广文案（已规避违禁词）
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopySocial(plan.socialCopy!, 'tc')}
                        className="inline-flex items-center gap-1 rounded border border-[#D4DAD6] bg-white px-2 py-1 text-[11px] font-medium text-[#141916] hover:bg-[#F3F5F3]"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        复制繁中
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopySocial(plan.socialCopy!, 'en')}
                        className="inline-flex items-center gap-1 rounded border border-[#D4DAD6] bg-white px-2 py-1 text-[11px] font-medium text-[#141916] hover:bg-[#F3F5F3]"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        复制英文
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopySocial(plan.socialCopy!, 'both')}
                        className="inline-flex items-center gap-1 rounded bg-[#16382E] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1E4D3F]"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        复制双语全文
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-1.5 rounded-md border border-[#E3E6E3] bg-white p-3 text-xs">
                      <div className="font-semibold text-[#16382E]">
                        {plan.socialCopy.headlineTc}
                      </div>
                      <p className="whitespace-pre-line leading-relaxed text-[#3F4943]">
                        {plan.socialCopy.bodyTc}
                      </p>
                      <div className="pt-1 text-[11px] text-[#535E58]">
                        {plan.socialCopy.hashtagsTc.join(' ')}
                      </div>
                    </div>
                    <div className="space-y-1.5 rounded-md border border-[#E3E6E3] bg-white p-3 text-xs">
                      <div className="font-semibold text-[#16382E]">
                        {plan.socialCopy.headlineEn}
                      </div>
                      <p className="whitespace-pre-line leading-relaxed text-[#3F4943]">
                        {plan.socialCopy.bodyEn}
                      </p>
                      <div className="pt-1 text-[11px] text-[#535E58]">
                        {plan.socialCopy.hashtagsEn.join(' ')}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Confirmation Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {plan.status === 'planned' && plan.mutations.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => executeAiPlan(plan.id)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#16382E] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E4D3F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      确认执行变更
                    </button>
                    <button
                      type="button"
                      onClick={() => cancelAiPlan(plan.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#D4DAD6] bg-white px-3 py-2 text-xs font-medium text-[#3F4943] transition-colors hover:bg-[#F3F5F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      取消计划
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {plan.status === 'executed' ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('storefront')}
                        className="rounded-md border border-[#C9DBD3] bg-[#F3F7F5] px-3 py-1.5 text-xs font-medium text-[#16382E] transition-colors hover:bg-[#E9F1ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16382E]"
                      >
                        前往店铺预览查看效果
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
};
