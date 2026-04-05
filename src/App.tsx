import { useEffect, useMemo, useState, useTransition } from 'react';
import type { ReactNode } from 'react';
import {
  AlertCircle,
  Bot,
  Building2,
  CheckCircle2,
  CircleDot,
  ClipboardCheck,
  FileSpreadsheet,
  Film,
  GalleryVerticalEnd,
  Layers3,
  Mic,
  PauseCircle,
  Plus,
  Radar,
  ScanSearch,
  Send,
  ShieldCheck,
  Sparkles,
  SquarePen,
  WandSparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  MASTER_PRESETS,
  addFeedback,
  analyzeIntake,
  appendAsset,
  approveReview,
  applyRevisionPlan,
  createInitialWorkspaces,
  createNewWorkspace,
  fetchDeliverables,
  generatePlan,
  generateRevisionPlan,
  patchMasterMode,
  requestReviewChanges,
  runNextExecutionTask,
  selectPlanOption,
  startExecution,
  submitReview,
} from './mockApi.ts';
import type {
  DeliverableAsset,
  ExecutionTask,
  FeedbackItem,
  PlanOption,
  ProjectStatus,
  ReviewStatus,
  WorkflowStep,
  WorkspaceProject,
} from './types.ts';

const STAGE_ORDER: ProjectStatus[] = ['intake', 'plan', 'execution', 'review', 'delivery', 'feedback', 'revision'];

const STAGE_LABELS: Record<ProjectStatus, string> = {
  intake: '逆向勘测',
  plan: '节点图纸',
  execution: '参数建模',
  review: '造价算量',
  delivery: '物理合规',
  feedback: '沉浸提案',
  revision: '反馈闭环',
};

const STAGE_META: Record<ProjectStatus, { title: string; icon: LucideIcon; hint: string }> = {
  intake: { title: '逆向勘测', icon: Radar, hint: '采集平面图、现场图像与约束' },
  plan: { title: '节点图纸', icon: SquarePen, hint: '生成售前风格小样与结构方向' },
  execution: { title: '参数建模', icon: Layers3, hint: '联动渲染、视频、预算与执行链路' },
  review: { title: '造价算量', icon: FileSpreadsheet, hint: '内部复核与成本合理性门槛' },
  delivery: { title: '物理合规', icon: ShieldCheck, hint: '可交付版资产、报告与风险提示' },
  feedback: { title: '沉浸提案', icon: GalleryVerticalEnd, hint: '客户端可读版展示与批注回流' },
  revision: { title: '反馈闭环', icon: WandSparkles, hint: '基于反馈形成 revision plan 并回流' },
};

const NODE_MATRIX = [
  { key: 'intake', title: '现场勘测专家', subtitle: '采集 / 解析 / 建档' },
  { key: 'plan', title: '节点流架构师', subtitle: '风格 / 路线 / 小样' },
  { key: 'execution', title: 'ControlNet 总监', subtitle: '渲染 / 视频 / 联动' },
  { key: 'review', title: '造价算量师', subtitle: '预算 / BOM / 利润' },
  { key: 'delivery', title: '结构审查官', subtitle: '风险 / 合规 / 交付' },
  { key: 'feedback', title: '客户提案总监', subtitle: '提案 / 批注 / 转化' },
] as const;

const SIDEBAR_STAGES: ProjectStatus[] = ['intake', 'plan', 'execution', 'review', 'delivery', 'feedback'];

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ');
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    maximumFractionDigits: 0,
  }).format(value);
}

function computeEstimatedBom(workspace: WorkspaceProject) {
  const avgBudget = (workspace.project.budgetRange.min + workspace.project.budgetRange.max) / 2;
  const taskDoneCount = workspace.executionPlan?.tasks.filter((task) => task.status === 'done').length ?? 0;
  if (taskDoneCount === 0) return 0;
  const revisionDelta = workspace.revisionPlans[0]?.budgetDelta ?? 0;
  return Math.round(avgBudget * 0.88 + revisionDelta);
}

function computeProjectedMargin(workspace: WorkspaceProject) {
  const hardCap = workspace.project.budgetRange.max;
  const estimated = computeEstimatedBom(workspace);
  return Math.max(hardCap - estimated, 0);
}

function computeSpend(workspace: WorkspaceProject) {
  const apiCalls = workspace.apiJournal.length * 1.35;
  const mediaCalls = workspace.deliverables.filter((item) => item.previewUrl).length * 2.1;
  return apiCalls + mediaCalls;
}

function reviewStatusLabel(status: ReviewStatus) {
  return {
    not_started: 'NOT STARTED',
    in_review: 'IN REVIEW',
    approved: 'APPROVED',
    changes_requested: 'REWORK',
  }[status];
}

function workflowChip(step?: WorkflowStep) {
  if (!step) return { label: 'IDLE', className: 'border-white/10 bg-white/5 text-[#c7b8a6]' };

  if (step.status === 'changes_requested' || step.reviewStatus === 'changes_requested') {
    return { label: 'REWORK', className: 'border-rose-300/30 bg-rose-500/10 text-rose-200' };
  }
  if (step.status === 'done' || step.reviewStatus === 'approved') {
    return { label: 'SYNCED', className: 'border-[#9ec1a4]/30 bg-[#9ec1a4]/10 text-[#cfe8d4]' };
  }
  if (step.status === 'active' || step.reviewStatus === 'in_review') {
    return { label: 'WORKING', className: 'border-[#c79b61]/30 bg-[#c79b61]/10 text-[#f3d7b3]' };
  }
  if (step.status === 'ready') {
    return { label: 'READY', className: 'border-white/10 bg-white/5 text-[#d8c8b5]' };
  }
  return { label: 'IDLE', className: 'border-white/10 bg-white/5 text-[#c7b8a6]' };
}

function taskChip(task?: ExecutionTask) {
  if (!task) return { label: 'IDLE', className: 'border-stone-200 bg-stone-50 text-stone-500' };
  if (task.status === 'blocked') return { label: 'N/A', className: 'border-stone-200 bg-stone-50 text-stone-400' };
  if (task.status === 'done') return { label: 'SYNCED', className: 'border-[#cfe2d1] bg-[#edf6ee] text-[#4c6851]' };
  if (task.status === 'running') return { label: 'WORKING', className: 'border-[#e7cfb5] bg-[#fbf1e5] text-[#986d42]' };
  return { label: 'IDLE', className: 'border-stone-200 bg-stone-50 text-stone-500' };
}

function stageFromNodeKey(key: (typeof NODE_MATRIX)[number]['key']): ProjectStatus {
  return key;
}

function normalizeSidebarStage(stage: ProjectStatus) {
  if (stage === 'revision') return 'feedback';
  return stage;
}

function getDirectorMessage(workspace: WorkspaceProject, activeStage: ProjectStatus) {
  const step = workspace.workflowSteps.find((item) => item.key === activeStage);
  const approvedStyle = workspace.styleDirections.find((item) => item.id === workspace.approvedStyleDirectionId);

  if (activeStage === 'plan' && workspace.planOptions.length === 0) {
    return 'Boss，当前项目还没进入售前 style MVP 对齐。建议先把平面图、现场资料与风格参考补齐，再生成 3 套可签单的小样方向。';
  }

  if (activeStage === 'execution' && !workspace.executionPlan) {
    return `Boss，风格基线还没锁死。建议先确认 ${approvedStyle?.title ?? '一个明确的方向'}，否则渲染、视频和预算会同时漂移。`;
  }

  if (activeStage === 'feedback' && workspace.feedbackItems.length > 0) {
    return 'Boss，客户反馈已经形成结构化批注。下一步不应该一句一句改，而是先归并影响范围，再生成 revision plan。';
  }

  return `Boss，无界空间设计已经接入「${step?.owner ?? '主控链路'}」，当前重点是：${step?.summary ?? '推进当前节点并保持预算、风格与交付口径一致。'}`;
}

function getActionLabel(workspace: WorkspaceProject, activeStage: ProjectStatus) {
  switch (activeStage) {
    case 'intake':
      return '启动生态引擎';
    case 'plan':
      return workspace.planOptions.length === 0 ? '生成风格小样' : '确认方向并推进';
    case 'execution':
      return workspace.executionPlan ? '推进当前板块' : '启动执行工作区';
    case 'review':
      return '通过内部复核';
    case 'delivery':
      return '刷新客户交付包';
    case 'feedback':
      return '导入客户反馈';
    case 'revision':
      return workspace.revisionPlans.some((item) => item.status === 'draft') ? '应用修订计划' : '生成修订计划';
    default:
      return '启动生态引擎';
  }
}

function App() {
  const initialWorkspaces = useMemo(() => createInitialWorkspaces(), []);
  const [workspaces, setWorkspaces] = useState<WorkspaceProject[]>(initialWorkspaces);
  const [selectedProjectId, setSelectedProjectId] = useState(initialWorkspaces[0]?.project.id ?? '');
  const [activeStage, setActiveStage] = useState<ProjectStatus>(initialWorkspaces[0]?.project.status ?? 'intake');
  const [selectedPlanOptionId, setSelectedPlanOptionId] = useState<string | null>(initialWorkspaces[0]?.planOptions[0]?.id ?? null);
  const [commandDraft, setCommandDraft] = useState(initialWorkspaces[0]?.project.brief ?? '');
  const [directorDraft, setDirectorDraft] = useState('');
  const [pipelineHalted, setPipelineHalted] = useState(false);
  const [banner, setBanner] = useState('已恢复原始 UI 骨架，当前在原布局中串接商业化 workflow。');
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedWorkspace = useMemo(() => (
    workspaces.find((workspace) => workspace.project.id === selectedProjectId) ?? workspaces[0]
  ), [selectedProjectId, workspaces]);

  useEffect(() => {
    if (!selectedWorkspace) return;
    setActiveStage(selectedWorkspace.project.status);
    setCommandDraft(selectedWorkspace.project.brief);
    setSelectedPlanOptionId(selectedWorkspace.planOptions[0]?.id ?? null);
  }, [selectedWorkspace?.project.id]);

  const currentStep = selectedWorkspace?.workflowSteps.find((step) => step.key === activeStage);
  const approvedStyle = selectedWorkspace?.styleDirections.find((item) => item.id === selectedWorkspace.approvedStyleDirectionId);
  const selectedPlanOption = selectedWorkspace?.planOptions.find((item) => item.id === selectedPlanOptionId) ?? selectedWorkspace?.planOptions[0];
  const selectedMasterPreset = MASTER_PRESETS.find((item) => item.id === selectedWorkspace?.masterMode.selectedPresetId);

  function replaceWorkspace(updated: WorkspaceProject) {
    setWorkspaces((previous) => previous.map((workspace) => (
      workspace.project.id === updated.project.id ? updated : workspace
    )));
  }

  async function runMutation(label: string, runner: (workspace: WorkspaceProject) => Promise<{ workspace: WorkspaceProject; response: { message: string } }>, workspaceOverride?: WorkspaceProject) {
    if (!selectedWorkspace) return;
    if (pipelineHalted) {
      setBanner('Pipeline 当前处于暂停状态，恢复后才能继续推进。');
      return;
    }

    const target = workspaceOverride ?? selectedWorkspace;
    setBusyLabel(label);
    try {
      const result = await runner(target);
      startTransition(() => {
        replaceWorkspace(result.workspace);
        setBanner(result.response.message);
        setActiveStage(result.workspace.project.status);
        setSelectedPlanOptionId(result.workspace.planOptions[0]?.id ?? null);
      });
    } finally {
      setBusyLabel(null);
    }
  }

  function patchCurrentWorkspace(patcher: (workspace: WorkspaceProject) => WorkspaceProject) {
    if (!selectedWorkspace) return;
    replaceWorkspace(patcher(selectedWorkspace));
  }

  function workspaceWithCommandBrief() {
    const cloned = structuredClone(selectedWorkspace) as WorkspaceProject;
    cloned.project.brief = commandDraft.trim() || cloned.project.brief;
    return cloned;
  }

  async function handlePrimaryAction() {
    if (!selectedWorkspace) return;
    const base = workspaceWithCommandBrief();

    switch (activeStage) {
      case 'intake':
        await runMutation('解析项目包', analyzeIntake, base);
        return;
      case 'plan':
        if (base.planOptions.length === 0) {
          await runMutation('生成风格小样', generatePlan, base);
          return;
        }
        if (selectedPlanOptionId) {
          await runMutation('确认风格方向', (workspace) => selectPlanOption(workspace, selectedPlanOptionId), base);
        }
        return;
      case 'execution':
        if (!base.executionPlan) {
          await runMutation('启动执行工作区', startExecution, base);
        } else {
          await runMutation('推进执行板块', runNextExecutionTask, base);
        }
        return;
      case 'review':
        await runMutation('通过内部复核', approveReview, base);
        return;
      case 'delivery':
        await runMutation('刷新交付包', fetchDeliverables, base);
        return;
      case 'feedback':
        await runMutation('导入客户反馈', addFeedback, base);
        return;
      case 'revision': {
        const draftRevision = base.revisionPlans.find((item) => item.status === 'draft');
        if (draftRevision) {
          await runMutation('应用修订计划', (workspace) => applyRevisionPlan(workspace, draftRevision.id), base);
        } else {
          await runMutation('生成修订计划', generateRevisionPlan, base);
        }
        return;
      }
      default:
        return;
    }
  }

  async function handleSecondaryAction() {
    if (!selectedWorkspace) return;
    const base = workspaceWithCommandBrief();

    if (activeStage === 'review') {
      await runMutation('打回复核', requestReviewChanges, base);
      return;
    }

    if (activeStage === 'plan' && selectedWorkspace.planOptions.length > 0) {
      patchCurrentWorkspace((workspace) => patchMasterMode(workspace, !workspace.masterMode.enabled, workspace.masterMode.selectedPresetId ?? MASTER_PRESETS[0].id));
      setBanner(selectedWorkspace.masterMode.enabled ? '大师模式已关闭，恢复标准风格引擎。' : '大师模式已开启，后续生成会注入策展约束。');
      return;
    }

    if (activeStage === 'execution') {
      await runMutation('提交内部复核', submitReview, base);
      return;
    }
  }

  function handleDirectorSend() {
    if (!selectedWorkspace || !directorDraft.trim()) return;
    const text = directorDraft.trim();
    const next = structuredClone(selectedWorkspace) as WorkspaceProject;

    if (activeStage === 'feedback' || activeStage === 'revision') {
      next.feedbackItems.unshift({
        id: `feedback-manual-${Date.now()}`,
        projectId: next.project.id,
        deliverableId: next.deliverables[0]?.id ?? `deliverable-${Date.now()}`,
        author: 'consultant',
        anchor: activeStage === 'feedback' ? '右侧 Direct Link 批注' : 'Revision Desk',
        comment: text,
        severity: 'major',
        status: 'open',
      });
      next.activityFeed.unshift({
        id: `activity-${Date.now()}`,
        label: '顾问手动录入反馈',
        detail: text,
        time: new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()),
        tone: 'neutral',
      });
      replaceWorkspace(next);
      setBanner('已将右侧输入内容写入反馈池。');
    } else {
      next.project.brief = text;
      next.activityFeed.unshift({
        id: `activity-${Date.now()}`,
        label: '更新总控指令',
        detail: text,
        time: new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()),
        tone: 'neutral',
      });
      replaceWorkspace(next);
      setCommandDraft(text);
      setBanner('总控指令已更新。');
    }

    setDirectorDraft('');
  }

  function renderDetailBoard(workspace: WorkspaceProject) {
    if (activeStage === 'plan') {
      return (
        <PanelCard
          title="Plan Studio"
          subtitle="把售前 style MVP 收进原有画布下方，不改变主结构。"
          action={workspace.planOptions.length > 0 ? (
            <button
              type="button"
              onClick={handleSecondaryAction}
              className="rounded-full border border-[#d9c2a6] bg-[#f9f4ec] px-4 py-2 text-xs font-semibold text-[#8d6640] transition hover:border-[#b58a61]"
            >
              {workspace.masterMode.enabled ? '关闭大师模式' : '开启大师模式'}
            </button>
          ) : null}
        >
          {workspace.planOptions.length === 0 ? (
            <EmptyHint text="先从上方意图汇编器生成 3 套风格小样，这里会展示 style MVP、预算倾向与大师模式约束。" />
          ) : (
            <div className="grid gap-4 xl:grid-cols-[1.28fr_0.72fr]">
              <div className="grid gap-3 lg:grid-cols-3">
                {workspace.planOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSelectedPlanOptionId(option.id)}
                    className={cn(
                      'rounded-[22px] border p-3.5 text-left transition',
                      selectedPlanOptionId === option.id
                        ? 'border-[#b7885e] bg-[#faf3ea] shadow-[0_12px_28px_rgba(53,40,28,0.06)]'
                        : 'border-[#ebe2d6] bg-white hover:border-[#d6b48d]',
                    )}
                  >
                    {option.previewImageUrl ? (
                      <img src={option.previewImageUrl} alt={option.title} className="h-28 w-full rounded-[16px] object-cover" />
                    ) : (
                      <div className="flex h-28 items-end rounded-[16px] bg-[linear-gradient(135deg,#efe0c9_0%,#cfb08a_52%,#5d655a_100%)] p-3.5">
                        <p className="text-base font-semibold tracking-tight text-white">{option.title}</p>
                      </div>
                    )}
                    <p className="mt-3 text-sm font-semibold text-stone-900">{option.title}</p>
                    <p className="mt-1.5 line-clamp-3 text-sm leading-6 text-stone-600">{option.narrative}</p>
                  </button>
                ))}
              </div>
              <div className="space-y-3">
                <DataCard title="已选方向" value={selectedPlanOption?.title ?? '待选择'} />
                <DataCard title="预算倾向" value={selectedPlanOption?.estimatedBudgetBand ?? '待生成'} />
                <DataCard title="大师模式" value={selectedMasterPreset?.name ?? '标准模式'} />
                <TagCluster tags={selectedPlanOption?.previewImages ?? []} />
              </div>
            </div>
          )}
        </PanelCard>
      );
    }

    if (activeStage === 'execution') {
      return (
        <PanelCard
          title="Execution Deck"
          subtitle="执行链路继续挂在原中台画布下方，以轻量卡片形式呈现。"
          action={selectedWorkspace?.executionPlan ? (
            <button
              type="button"
              onClick={handleSecondaryAction}
              className="rounded-full border border-[#d9c2a6] bg-[#f9f4ec] px-4 py-2 text-xs font-semibold text-[#8d6640] transition hover:border-[#b58a61]"
            >
              提交内部复核
            </button>
          ) : null}
        >
          {!workspace.executionPlan ? (
            <EmptyHint text="风格基线确认后，执行链路会在这里展示每个板块的负责人、输入来源与实时产物。" />
          ) : (
            <div className="grid gap-4 xl:grid-cols-[1.18fr_0.82fr]">
              <div className="grid gap-3 md:grid-cols-2">
                {workspace.executionPlan.tasks.map((task) => {
                  const chip = taskChip(task);
                  return (
                    <div key={task.id} className="rounded-[20px] border border-[#ebe2d6] bg-white p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-stone-900">{task.title}</p>
                          <p className="mt-1 text-xs text-stone-500">{task.owner}</p>
                        </div>
                        <span className={cn('rounded-full border px-3 py-1 text-[11px] font-semibold', chip.className)}>{chip.label}</span>
                      </div>
                      <p className="mt-3 text-sm leading-6 text-stone-600">{task.summary}</p>
                      <p className="mt-3 text-[10px] uppercase tracking-[0.18em] text-stone-400">Latest Input</p>
                      <p className="mt-1 text-sm text-stone-700">{task.latestInputSource}</p>
                    </div>
                  );
                })}
              </div>
              <div className="space-y-3">
                {workspace.deliverables.filter((item) => item.previewUrl).length > 0 ? workspace.deliverables
                  .filter((item) => item.previewUrl)
                  .slice(0, 2)
                  .map((deliverable) => (
                    <DeliverablePreview key={deliverable.id} deliverable={deliverable} />
                  )) : (
                  <EmptyHint text="执行完成后，这里会展示真实模型生成的渲染图和视频预览。" />
                )}
              </div>
            </div>
          )}
        </PanelCard>
      );
    }

    if (activeStage === 'review' || activeStage === 'delivery') {
      return (
        <PanelCard
          title={activeStage === 'review' ? 'Review Gate' : 'Delivery Center'}
          subtitle={activeStage === 'review' ? '保留人工兜底，不让模型结果直接越权交付。' : '客户只看统一口径的可交付资产。'}
          action={activeStage === 'review' ? (
            <button
              type="button"
              onClick={handleSecondaryAction}
              className="rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:border-rose-300"
            >
              打回修改
            </button>
          ) : null}
        >
          <div className="grid gap-4 xl:grid-cols-[1.18fr_0.82fr]">
            <div className="grid gap-3 md:grid-cols-2">
              {workspace.deliverables.map((deliverable) => (
                <div key={deliverable.id} className="rounded-[20px] border border-[#ebe2d6] bg-white p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-stone-900">{deliverable.title}</p>
                      <p className="mt-1 text-xs text-stone-500">{deliverable.kind} · {deliverable.version}</p>
                    </div>
                    <span className="rounded-full border border-[#ebe2d6] bg-[#faf6ef] px-3 py-1 text-[11px] font-semibold text-stone-500">
                      {deliverable.reviewStatus}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-stone-600">{deliverable.summary}</p>
                </div>
              ))}
            </div>
            <div className="space-y-3">
              {workspace.deliverables.filter((item) => item.previewUrl).slice(0, 2).map((deliverable) => (
                <DeliverablePreview key={deliverable.id} deliverable={deliverable} />
              ))}
            </div>
          </div>
        </PanelCard>
      );
    }

    if (activeStage === 'feedback' || activeStage === 'revision') {
      return (
        <PanelCard
          title={activeStage === 'feedback' ? 'Feedback Center' : 'Revision Desk'}
          subtitle={activeStage === 'feedback' ? '客户批注先入池，再整理成修订计划。' : 'Revision 不是临场改稿，而是版本化回流。'}
        >
          <div className="grid gap-4 xl:grid-cols-[1.12fr_0.88fr]">
            <div className="space-y-3">
              {workspace.feedbackItems.length > 0 ? workspace.feedbackItems.map((item) => (
                <div key={item.id} className="rounded-[20px] border border-[#ebe2d6] bg-white p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-stone-900">{item.anchor}</p>
                      <p className="mt-1 text-xs text-stone-500">{item.author} · {item.severity}</p>
                    </div>
                    <span className="rounded-full border border-[#ebe2d6] bg-[#faf6ef] px-3 py-1 text-[11px] font-semibold text-stone-500">
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-stone-600">{item.comment}</p>
                </div>
              )) : <EmptyHint text="反馈池暂时为空，右侧 Direct Link 可以直接录入新的反馈意见。" />}
            </div>
            <div className="space-y-4">
              {workspace.revisionPlans.length > 0 ? workspace.revisionPlans.map((plan) => (
                <div key={plan.id} className="rounded-[20px] border border-[#ebe2d6] bg-white p-3.5">
                  <p className="text-sm font-semibold text-stone-900">{plan.changeSummary}</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <DataCard title="ETA" value={plan.eta} compact />
                    <DataCard title="预算变化" value={formatMoney(plan.budgetDelta)} compact />
                  </div>
                  <TagCluster tags={plan.affectedDeliverables} />
                </div>
              )) : <EmptyHint text="系统会根据反馈自动生成 revision plan，并标记影响范围、耗时和预算波动。" />}
            </div>
          </div>
        </PanelCard>
      );
    }

    return (
      <PanelCard title="System Extension" subtitle="所有新增功能都继续挂在原有信息架构下，不再改动整体骨架。">
        <EmptyHint text={currentStep?.summary ?? '请选择左侧节点开始操作。'} />
      </PanelCard>
    );
  }

  if (!selectedWorkspace) {
    return null;
  }

  const hardCap = selectedWorkspace.project.budgetRange.max;
  const estimatedBom = computeEstimatedBom(selectedWorkspace);
  const projectedMargin = computeProjectedMargin(selectedWorkspace);
  const computeSpendValue = computeSpend(selectedWorkspace);
  const disabled = pipelineHalted || Boolean(busyLabel) || isPending;

  return (
    <div className="min-h-screen bg-[#f6f1e8] text-[#2f241b]">
      <div className="grid min-h-screen grid-cols-[82px_minmax(0,1fr)_300px]">
        <aside className="border-r border-[#40352b] bg-[#27211d] px-3 py-6 text-[#d8c7b5]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[18px] bg-[#d2a067] text-[#2a241f] shadow-[0_14px_30px_rgba(0,0,0,0.2)]">
            <Building2 className="h-7 w-7" />
          </div>

          <div className="mt-7 h-px bg-white/10" />

          <div className="mt-7 space-y-2.5">
            {SIDEBAR_STAGES.map((stage) => {
              const meta = STAGE_META[stage];
              const Icon = meta.icon;
              const isActive = normalizeSidebarStage(activeStage) === stage;
              return (
                <button
                  key={stage}
                  type="button"
                  onClick={() => setActiveStage(stage)}
                  className={cn(
                    'flex w-full flex-col items-center gap-2 rounded-[18px] px-2 py-3 text-center transition',
                    isActive ? 'bg-[#3a3027] text-[#f1ddc4]' : 'text-[#8f8376] hover:bg-white/5 hover:text-[#d7c4af]',
                  )}
                >
                  <Icon className="h-4.5 w-4.5" />
                  <span className="text-[9px] leading-4">{meta.title}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-7 h-px bg-white/10" />

          <button
            type="button"
            onClick={() => {
              const newWorkspace = createNewWorkspace();
              startTransition(() => {
                setWorkspaces((previous) => [newWorkspace, ...previous]);
                setSelectedProjectId(newWorkspace.project.id);
                setActiveStage(newWorkspace.project.status);
                setCommandDraft(newWorkspace.project.brief);
                setBanner('已创建新项目，仍使用原始 UI 骨架。');
              });
            }}
            className="mt-7 flex w-full flex-col items-center gap-2 rounded-[18px] px-2 py-3 text-center text-[#8f8376] transition hover:bg-white/5 hover:text-[#d7c4af]"
          >
            <Plus className="h-4.5 w-4.5" />
            <span className="text-[9px] leading-4">新建项目</span>
          </button>
        </aside>

        <main className="relative overflow-hidden bg-[linear-gradient(to_right,rgba(197,183,165,0.16)_1px,transparent_1px),linear-gradient(to_bottom,rgba(197,183,165,0.16)_1px,transparent_1px)] bg-[size:28px_28px]">
          <div className="mx-auto flex h-full w-full max-w-[1088px] flex-col px-10 pb-8 pt-8">
            <div className="flex items-start justify-between gap-6">
              <div>
                <div className="flex items-end gap-3">
                  <h1 className="text-[39px] font-semibold tracking-[-0.06em] text-[#2d251f]">INFINITY <span className="text-[#ad7a43]">SPATIAL</span></h1>
                </div>
                <p className="mt-1.5 text-[9px] font-semibold uppercase tracking-[0.42em] text-[#87786c]">Generative Design & Financial OS</p>
              </div>
              <button
                type="button"
                onClick={() => setPipelineHalted((value) => !value)}
                className={cn(
                  'mt-2 inline-flex items-center gap-2 rounded-[16px] border px-5 py-3 text-[13px] font-semibold shadow-sm transition',
                  pipelineHalted
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-[#e7dfd4] bg-white text-[#5f5146] hover:border-[#d8c8b6]',
                )}
              >
                <PauseCircle className="h-4 w-4" />
                {pipelineHalted ? 'RESUME PIPELINE' : 'HALT PIPELINE'}
              </button>
            </div>

            <div className="mt-8 max-w-[814px] rounded-[28px] border border-[#4a3d32] bg-[#352c25] px-6 py-5 shadow-[0_20px_48px_rgba(53,40,28,0.22)]">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[13px] font-semibold tracking-[0.08em] text-[#f0d9bf]">空间意图汇编器</p>
                </div>
                <span className="rounded-full bg-[#4b3c2d] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#d1ab7c]">
                  OMNI-ROUTER AI
                </span>
              </div>

              <div className="mt-4 flex flex-col gap-4 xl:flex-row xl:items-center">
                <textarea
                  value={commandDraft}
                  onChange={(event) => setCommandDraft(event.target.value)}
                  placeholder="e.g. 客户上传了毛坯平面图、庭院照片和参考图，请先生成三套风格小样，再进入深化执行。"
                  className="h-[62px] flex-1 resize-none rounded-[18px] border border-[#544438] bg-[#2c241f] px-5 py-4 text-sm leading-7 text-[#f0e1d2] outline-none transition placeholder:text-[#857567] focus:border-[#b7885e] focus:ring-4 focus:ring-[#b7885e]/15"
                />
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handlePrimaryAction}
                  className={cn(
                    'inline-flex h-[62px] min-w-[154px] items-center justify-center gap-2 rounded-[18px] px-6 text-sm font-semibold transition',
                    disabled
                      ? 'cursor-not-allowed bg-[#6c5a4c] text-[#c7b9a9]'
                      : 'bg-[#b78855] text-white shadow-[0_16px_32px_rgba(183,136,85,0.24)] hover:bg-[#a47748]',
                  )}
                >
                  <Sparkles className="h-4 w-4" />
                  {busyLabel ?? getActionLabel(selectedWorkspace, activeStage)}
                </button>
              </div>

              <p className="mt-3 text-[10px] uppercase tracking-[0.24em] text-[#8d7e71]">
                {selectedWorkspace.project.name} · {approvedStyle?.title ?? 'STYLE PENDING'} · {selectedMasterPreset ? `MASTER ${selectedMasterPreset.name}` : 'STANDARD MODE'} · {selectedWorkspace.version}
              </p>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              <MetricCard title="CLIENT HARD CAP" value={formatMoney(hardCap)} tone="neutral" />
              <MetricCard title="EST. BOM COST" value={formatMoney(estimatedBom)} tone={estimatedBom === 0 ? 'neutral' : 'warm'} />
              <MetricCard title="PROJECTED MARGIN" value={formatMoney(projectedMargin)} tone={projectedMargin > 0 ? 'good' : 'warn'} />
              <MetricCard title="COMPUTE SPEND" value={`$${computeSpendValue.toFixed(2)}`} tone="warm" />
            </div>

            <div className="mt-9">
              <div className="flex items-center justify-between gap-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.34em] text-[#9f9487]">System Node Matrix（节点流图谱）</p>
                <div className="flex flex-wrap gap-2">
                  {workspaces.map((workspace) => (
                    <button
                      key={workspace.project.id}
                      type="button"
                      onClick={() => setSelectedProjectId(workspace.project.id)}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-[11px] font-semibold transition',
                        workspace.project.id === selectedWorkspace.project.id
                          ? 'border-[#c4a17a] bg-[#f7efe3] text-[#8c643c]'
                          : 'border-[#e8dfd4] bg-white/80 text-[#85796d] hover:border-[#d4b48d]',
                      )}
                    >
                      {workspace.project.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {NODE_MATRIX.map((node) => {
                  const step = selectedWorkspace.workflowSteps.find((item) => item.key === node.key);
                  const mappedTask =
                    node.key === 'execution'
                      ? selectedWorkspace.executionPlan?.tasks.find((task) => task.key === 'render' || task.key === 'video')
                      : node.key === 'review'
                      ? selectedWorkspace.executionPlan?.tasks.find((task) => task.key === 'budget')
                      : node.key === 'delivery'
                      ? selectedWorkspace.executionPlan?.tasks.find((task) => task.key === 'compliance')
                      : undefined;
                  const chip = mappedTask ? taskChip(mappedTask) : workflowChip(step);

                  return (
                    <button
                      key={node.title}
                      type="button"
                      onClick={() => setActiveStage(stageFromNodeKey(node.key))}
                      className={cn(
                        'min-h-[168px] rounded-[28px] border bg-white/62 p-5 text-left shadow-[0_8px_20px_rgba(60,46,33,0.02)] transition',
                        activeStage === stageFromNodeKey(node.key)
                          ? 'border-[#d0b08a] bg-white shadow-[0_14px_30px_rgba(60,46,33,0.05)]'
                          : 'border-[#f1e8de] hover:border-[#dac0a2] hover:bg-white',
                      )}
                    >
                      <p className="text-sm font-semibold text-[#5d4f43]">{node.title}</p>
                      <p className="mt-2 text-xs uppercase tracking-[0.18em] text-[#b1a396]">{node.subtitle}</p>
                      <div className={cn('mt-6 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold', chip.className)}>
                        <CircleDot className="h-3.5 w-3.5" />
                        {chip.label}
                      </div>
                      {activeStage === stageFromNodeKey(node.key) ? (
                        <p className="mt-4 text-[13px] leading-6 text-[#8a7d70]">{step?.summary ?? '等待上游节点释放输入。'}</p>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-7">
              {renderDetailBoard(selectedWorkspace)}
            </div>
          </div>
        </main>

        <aside className="border-l border-[#ece4da] bg-[#fbf8f3]">
          <div className="flex h-full flex-col">
            <div className="border-b border-[#efe7dd] px-5 py-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Bot className="h-4 w-4 text-[#9d7244]" />
                    <p className="text-[15px] font-semibold tracking-[0.18em] text-[#3e3329]">DIRECT LINK</p>
                  </div>
                  <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.28em] text-[#a99b8d]">Natural AI Agents</p>
                </div>
                <div className="flex -space-x-2">
                  {['总', '控', '渲', '算', '审', '提'].map((token) => (
                    <div key={token} className="flex h-6 w-6 items-center justify-center rounded-full border border-white bg-[#f4ede4] text-[9px] font-semibold text-[#8b6a45]">
                      {token}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              <SidebarBlock title="设计总监 Director">
                <div className="rounded-[22px] border border-[#e4d8c9] bg-white p-4 shadow-[0_8px_24px_rgba(60,46,33,0.04)]">
                  <p className="text-sm leading-7 text-[#4d4035]">{getDirectorMessage(selectedWorkspace, activeStage)}</p>
                </div>
              </SidebarBlock>

              <div className="mt-6 flex flex-wrap gap-2">
                <SmallChip label={STAGE_META[activeStage].title} active />
                <SmallChip label={selectedWorkspace.version} />
                <SmallChip label={approvedStyle?.title ?? 'STYLE PENDING'} />
              </div>

              <div className="mt-6 rounded-[22px] border border-[#ece2d7] bg-white/72 px-4 py-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#a69788]">当前负责人链路</p>
                <p className="mt-3 text-sm leading-7 text-[#4d4035]">{`${currentStep?.owner ?? '待分派'} / ${currentStep?.reviewer ?? '待复核'}`}</p>
              </div>
            </div>

            <div className="border-t border-[#efe7dd] px-5 py-5">
              <div className="rounded-[24px] border border-[#e4d8c9] bg-white p-4 shadow-[0_12px_28px_rgba(60,46,33,0.05)]">
                <textarea
                  value={directorDraft}
                  onChange={(event) => setDirectorDraft(event.target.value)}
                  placeholder="向设计师或运营链路补充新指令（e.g. 调高木作比例 / 把反馈写入 revision）..."
                  className="h-22 w-full resize-none bg-transparent text-sm leading-7 text-[#4b3f34] outline-none placeholder:text-[#b2a497]"
                />
                <div className="mt-3 flex items-center justify-between">
                  <button type="button" className="rounded-full p-2 text-[#b49f8c] transition hover:bg-[#f7f1e8]">
                    <Mic className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDirectorSend}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#d8c8b5] text-white transition hover:bg-[#c3af96]"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function MetricCard({
  title,
  value,
  tone,
}: {
  key?: string;
  title: string;
  value: string;
  tone: 'neutral' | 'warm' | 'good' | 'warn';
}) {
  const color = tone === 'good' ? 'text-[#6b8b63]' : tone === 'warn' ? 'text-[#aa6a48]' : tone === 'warm' ? 'text-[#9b7348]' : 'text-[#5f5146]';

  return (
    <div className="min-h-[134px] rounded-[26px] border border-[#ebe1d5] bg-white/88 px-6 py-6 shadow-[0_12px_24px_rgba(60,46,33,0.03)]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-[#b0a294]">{title}</p>
      <p className={cn('mt-6 text-[40px] font-light tracking-[-0.05em]', color)}>{value}</p>
    </div>
  );
}

function PanelCard({
  title,
  subtitle,
  action,
  children,
}: {
  key?: string;
  title: string;
  subtitle: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[28px] border border-[#ece3d9] bg-white/68 p-4 shadow-[0_12px_28px_rgba(60,46,33,0.035)] backdrop-blur">
      <div className="flex flex-col gap-4 border-b border-[#f0e8de] pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[13px] font-semibold tracking-[0.08em] text-[#5f5146]">{title}</p>
          <p className="mt-2 text-[13px] leading-6 text-[#8b7d71]">{subtitle}</p>
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function SidebarBlock({ title, children }: { key?: string; title: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#a69788]">{title}</p>
      {children}
    </section>
  );
}

function MiniInfo({ title, value }: { key?: string; title: string; value: string }) {
  return (
    <div className="rounded-[20px] border border-[#e7ddd1] bg-white px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#a69788]">{title}</p>
      <p className="mt-2 text-sm leading-6 text-[#4d4035]">{value}</p>
    </div>
  );
}

function DataCard({
  title,
  value,
  compact = false,
}: {
  key?: string;
  title: string;
  value: string;
  compact?: boolean;
}) {
  return (
    <div className={cn('rounded-[22px] border border-[#ebe2d6] bg-white', compact ? 'px-4 py-4' : 'px-5 py-5')}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#a89a8b]">{title}</p>
      <p className="mt-3 text-sm font-semibold leading-6 text-[#4c4035]">{value}</p>
    </div>
  );
}

function TagCluster({ tags }: { key?: string; tags: string[] }) {
  return (
    <div className="rounded-[22px] border border-[#ebe2d6] bg-white px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#a89a8b]">Linked Outputs</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {tags.map((tag) => (
          <span key={tag} className="rounded-full bg-[#f7f1e8] px-3 py-1 text-xs text-[#7c6f63]">
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}

function DeliverablePreview({
  deliverable,
  compact = false,
}: {
  key?: string;
  deliverable: DeliverableAsset;
  compact?: boolean;
}) {
  return (
    <div className="rounded-[22px] border border-[#ebe2d6] bg-white p-4">
      {deliverable.previewUrl && deliverable.previewMimeType?.startsWith('image/') && (
        <img
          src={deliverable.previewUrl}
          alt={deliverable.title}
          className={cn('w-full rounded-[16px] object-cover', compact ? 'h-36' : 'h-48')}
        />
      )}
      {deliverable.previewUrl && deliverable.previewMimeType?.startsWith('video/') && (
        <video
          src={deliverable.previewUrl}
          controls
          className={cn('w-full rounded-[16px] bg-stone-100 object-cover', compact ? 'h-36' : 'h-48')}
        />
      )}
      <p className="mt-3 text-sm font-semibold text-[#4c4035]">{deliverable.title}</p>
      {!compact && <p className="mt-2 text-sm leading-6 text-[#807266]">{deliverable.summary}</p>}
    </div>
  );
}

function EmptyHint({ text }: { text: string }) {
  return (
    <div className="rounded-[24px] border border-dashed border-[#dccab5] bg-[#faf6ef] px-5 py-8 text-sm leading-7 text-[#8a7d70]">
      {text}
    </div>
  );
}

function SmallChip({ label, active = false }: { key?: string; label: string; active?: boolean }) {
  return (
    <span className={cn(
      'rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.24em]',
      active ? 'border-[#c79a6b] bg-[#f4eadf] text-[#9c6f42]' : 'border-[#5a4b3e] bg-[#2d241f] text-[#b5a492]',
    )}>
      {label}
    </span>
  );
}

export default App;
