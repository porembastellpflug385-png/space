import { useEffect, useMemo, useState, useTransition } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import {
  ArrowRight,
  Blocks,
  Bot,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Compass,
  Film,
  FolderKanban,
  House,
  Image,
  Layers3,
  MapPinned,
  MessageSquareQuote,
  Plus,
  RefreshCw,
  Ruler,
  Send,
  ShieldCheck,
  Sparkles,
  Store,
  SwatchBook,
  UploadCloud,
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
  MasterPreset,
  ModelAssignment,
  PlanOption,
  ProjectFilter,
  ProjectStatus,
  ReviewStatus,
  WorkflowStep,
  WorkspaceProject,
} from './types.ts';

const STAGE_ORDER: ProjectStatus[] = ['intake', 'plan', 'execution', 'review', 'delivery', 'feedback', 'revision'];

const STAGE_LABELS: Record<ProjectStatus, string> = {
  intake: 'Intake',
  plan: 'Plan Studio',
  execution: 'Execution',
  review: 'Internal Review',
  delivery: 'Delivery Center',
  feedback: 'Feedback Center',
  revision: 'Revision',
};

const STAGE_ICONS: Record<ProjectStatus, LucideIcon> = {
  intake: UploadCloud,
  plan: SwatchBook,
  execution: Layers3,
  review: ClipboardCheck,
  delivery: Send,
  feedback: MessageSquareQuote,
  revision: RefreshCw,
};

const FILTERS: Array<{ key: ProjectFilter; label: string }> = [
  { key: 'all', label: '全部项目' },
  { key: 'intake', label: '售前中' },
  { key: 'execution', label: '执行中' },
  { key: 'feedback', label: '待反馈' },
  { key: 'delivery', label: '已交付' },
];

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

function formatBudgetRange(project: WorkspaceProject['project']) {
  return `${formatMoney(project.budgetRange.min)} - ${formatMoney(project.budgetRange.max)}`;
}

function stageStatusLabel(status: WorkflowStep['status']) {
  return {
    locked: '未解锁',
    ready: '待启动',
    active: '进行中',
    done: '已完成',
    changes_requested: '被打回',
  }[status];
}

function stageStatusClass(status: WorkflowStep['status']) {
  return {
    locked: 'border-stone-200 bg-stone-100 text-stone-500',
    ready: 'border-[#d9c5ac] bg-[#f6eee5] text-[#8c6239]',
    active: 'border-[#8c6239]/35 bg-[#8c6239]/10 text-[#6f4d2c]',
    done: 'border-[#5f7e55]/25 bg-[#5f7e55]/10 text-[#47603f]',
    changes_requested: 'border-rose-200 bg-rose-50 text-rose-700',
  }[status];
}

function reviewStatusLabel(status: ReviewStatus) {
  return {
    not_started: '未开始',
    in_review: '审阅中',
    approved: '已批准',
    changes_requested: '待修改',
  }[status];
}

function reviewStatusClass(status: ReviewStatus) {
  return {
    not_started: 'text-stone-500',
    in_review: 'text-[#8c6239]',
    approved: 'text-[#47603f]',
    changes_requested: 'text-rose-700',
  }[status];
}

function taskStatusLabel(status: ExecutionTask['status']) {
  return {
    pending: '待跑',
    running: '处理中',
    done: '已完成',
    blocked: '不适用',
  }[status];
}

function deliverableStatusLabel(status: DeliverableAsset['reviewStatus']) {
  return {
    draft: '草稿',
    internal_review: '内部复核中',
    approved: '内部通过',
    client_visible: '客户可见',
  }[status];
}

function feedbackStatusLabel(status: FeedbackItem['status']) {
  return {
    open: '待处理',
    triaged: '已归类',
    planned: '已纳入计划',
    resolved: '已解决',
  }[status];
}

function getCurrentOwner(step?: WorkflowStep) {
  return step ? `${step.owner} / ${step.reviewer}` : '等待分派';
}

function getBudgetSignal(workspace: WorkspaceProject) {
  const delta = workspace.revisionPlans[0]?.budgetDelta ?? 0;
  if (delta > 15000) return '预算波动偏高';
  if (delta > 0) return '预算轻微上浮';
  return '预算基本稳定';
}

function findSelectedPlanOption(workspace: WorkspaceProject, optionId: string | null) {
  return workspace.planOptions.find((option) => option.id === optionId) ?? workspace.planOptions[0];
}

function App() {
  const initialWorkspaces = useMemo(() => createInitialWorkspaces(), []);
  const [workspaces, setWorkspaces] = useState<WorkspaceProject[]>(initialWorkspaces);
  const [selectedProjectId, setSelectedProjectId] = useState(initialWorkspaces[0]?.project.id ?? '');
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>('all');
  const [activeStage, setActiveStage] = useState<ProjectStatus>(initialWorkspaces[0]?.project.status ?? 'intake');
  const [selectedPlanOptionId, setSelectedPlanOptionId] = useState<string | null>(initialWorkspaces[0]?.planOptions[0]?.id ?? null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [banner, setBanner] = useState('商业化 v1 工作区已就绪，先在售前阶段确认风格基线，再推进执行与交付。');
  const [isPending, startTransition] = useTransition();

  const visibleWorkspaces = useMemo(() => (
    projectFilter === 'all'
      ? workspaces
      : workspaces.filter((workspace) => workspace.project.status === projectFilter)
  ), [projectFilter, workspaces]);

  const selectedWorkspace = useMemo(() => (
    workspaces.find((workspace) => workspace.project.id === selectedProjectId) ?? workspaces[0]
  ), [selectedProjectId, workspaces]);

  useEffect(() => {
    if (!selectedWorkspace) return;
    setActiveStage(selectedWorkspace.project.status);
  }, [selectedWorkspace?.project.id]);

  useEffect(() => {
    if (!selectedWorkspace) return;
    const fallbackOption = selectedWorkspace.planOptions[0]?.id ?? null;
    const exists = selectedWorkspace.planOptions.some((option) => option.id === selectedPlanOptionId);
    if (!exists) {
      setSelectedPlanOptionId(fallbackOption);
    }
  }, [selectedPlanOptionId, selectedWorkspace]);

  const currentStep = selectedWorkspace?.workflowSteps.find((step) => step.key === activeStage);
  const approvedStyle = selectedWorkspace?.styleDirections.find((direction) => direction.id === selectedWorkspace.approvedStyleDirectionId);
  const selectedMasterPreset = MASTER_PRESETS.find((item) => item.id === selectedWorkspace?.masterMode.selectedPresetId);
  const pendingFeedback = selectedWorkspace?.feedbackItems.filter((item) => item.status !== 'resolved').length ?? 0;
  const visibleDeliverables = selectedWorkspace?.deliverables.filter((item) => item.clientVisible).length ?? 0;

  function replaceWorkspace(updated: WorkspaceProject) {
    setWorkspaces((previous) => previous.map((workspace) => (
      workspace.project.id === updated.project.id ? updated : workspace
    )));
  }

  function mutateSelectedWorkspace(updater: (workspace: WorkspaceProject) => WorkspaceProject) {
    if (!selectedWorkspace) return;
    const updated = updater(selectedWorkspace);
    replaceWorkspace(updated);
  }

  async function runMutation(label: string, runner: (workspace: WorkspaceProject) => Promise<{ workspace: WorkspaceProject; response: { message: string } }>) {
    if (!selectedWorkspace) return;
    setBusyLabel(label);
    const currentProjectId = selectedWorkspace.project.id;
    try {
      const result = await runner(selectedWorkspace);
      startTransition(() => {
        replaceWorkspace(result.workspace);
        setBanner(result.response.message);
        setActiveStage(result.workspace.project.status);
        if (currentProjectId === result.workspace.project.id) {
          const nextOptionId = result.workspace.planOptions[0]?.id ?? null;
          if (nextOptionId && !result.workspace.planOptions.some((option) => option.id === selectedPlanOptionId)) {
            setSelectedPlanOptionId(nextOptionId);
          }
        }
      });
    } finally {
      setBusyLabel(null);
    }
  }

  function handleTextChange(field: 'name' | 'brief', value: string) {
    mutateSelectedWorkspace((workspace) => {
      const next = structuredClone(workspace) as WorkspaceProject;
      if (field === 'name') next.project.name = value;
      if (field === 'brief') next.project.brief = value;
      return next;
    });
  }

  function handleClientChange(value: string) {
    mutateSelectedWorkspace((workspace) => {
      const next = structuredClone(workspace) as WorkspaceProject;
      next.project.clientProfile.name = value;
      return next;
    });
  }

  function handleSelectChange(field: 'projectType' | 'scope', value: string) {
    mutateSelectedWorkspace((workspace) => {
      const next = structuredClone(workspace) as WorkspaceProject;
      if (field === 'projectType') next.project.projectType = value as WorkspaceProject['project']['projectType'];
      if (field === 'scope') next.project.scope = value as WorkspaceProject['project']['scope'];
      return next;
    });
  }

  function handleSiteChange(field: 'city' | 'district' | 'areaSqm' | 'timelineGoal', value: string) {
    mutateSelectedWorkspace((workspace) => {
      const next = structuredClone(workspace) as WorkspaceProject;
      if (field === 'areaSqm') {
        const numeric = Number(value) || 0;
        next.project.siteInfo.areaSqm = numeric;
        next.project.siteInfo.areaLabel = `${numeric}m²`;
      } else if (field === 'timelineGoal') {
        next.project.siteInfo.timelineGoal = value;
      } else {
        next.project.siteInfo[field] = value;
      }
      return next;
    });
  }

  function handleBudgetChange(field: 'min' | 'max', value: string) {
    mutateSelectedWorkspace((workspace) => {
      const next = structuredClone(workspace) as WorkspaceProject;
      next.project.budgetRange[field] = Number(value) || 0;
      return next;
    });
  }

  function handlePriorityChange(index: number, value: string) {
    mutateSelectedWorkspace((workspace) => {
      const next = structuredClone(workspace) as WorkspaceProject;
      next.project.clientProfile.priorities[index] = value;
      return next;
    });
  }

  function renderStagePrimaryAction() {
    if (!selectedWorkspace || !currentStep) return null;

    const disabled = isPending || Boolean(busyLabel) || currentStep.status === 'locked';
    const baseClass = 'inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold transition';

    switch (activeStage) {
      case 'intake':
        return (
          <button
            type="button"
            disabled={disabled}
            onClick={() => runMutation('解析项目包', analyzeIntake)}
            className={cn(baseClass, disabled ? 'cursor-not-allowed bg-stone-200 text-stone-500' : 'bg-[#8c6239] text-white hover:bg-[#744f2f]')}
          >
            <UploadCloud className="h-4 w-4" />
            {busyLabel === '解析项目包' ? '正在解析' : '解析项目包'}
          </button>
        );
      case 'plan':
        if (selectedWorkspace.planOptions.length === 0) {
          return (
            <button
              type="button"
              disabled={disabled}
              onClick={() => runMutation('生成风格小样', generatePlan)}
              className={cn(baseClass, disabled ? 'cursor-not-allowed bg-stone-200 text-stone-500' : 'bg-[#8c6239] text-white hover:bg-[#744f2f]')}
            >
              <Sparkles className="h-4 w-4" />
              {busyLabel === '生成风格小样' ? '正在生成' : '生成 3 套风格小样'}
            </button>
          );
        }
        return (
          <button
            type="button"
            disabled={disabled || !selectedPlanOptionId}
            onClick={() => selectedPlanOptionId && runMutation('确认风格基线', (workspace) => selectPlanOption(workspace, selectedPlanOptionId))}
            className={cn(baseClass, disabled ? 'cursor-not-allowed bg-stone-200 text-stone-500' : 'bg-[#8c6239] text-white hover:bg-[#744f2f]')}
          >
            <CheckCircle2 className="h-4 w-4" />
            确认当前风格方向
          </button>
        );
      case 'execution':
        if (!selectedWorkspace.executionPlan) {
          return (
            <button
              type="button"
              disabled={disabled}
              onClick={() => runMutation('启动执行工作区', startExecution)}
              className={cn(baseClass, disabled ? 'cursor-not-allowed bg-stone-200 text-stone-500' : 'bg-[#8c6239] text-white hover:bg-[#744f2f]')}
            >
              <Blocks className="h-4 w-4" />
              启动执行工作区
            </button>
          );
        }
        return (
          <button
            type="button"
            disabled={disabled}
            onClick={() => runMutation('推进执行板块', runNextExecutionTask)}
            className={cn(baseClass, disabled ? 'cursor-not-allowed bg-stone-200 text-stone-500' : 'bg-[#8c6239] text-white hover:bg-[#744f2f]')}
          >
            <ArrowRight className="h-4 w-4" />
            推进当前执行板块
          </button>
        );
      case 'review':
        return (
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={disabled}
              onClick={() => runMutation('提交复核', selectedWorkspace.project.status === 'review' ? approveReview : submitReview)}
              className={cn(baseClass, disabled ? 'cursor-not-allowed bg-stone-200 text-stone-500' : 'bg-[#8c6239] text-white hover:bg-[#744f2f]')}
            >
              <ClipboardCheck className="h-4 w-4" />
              {selectedWorkspace.project.status === 'review' ? '通过内部复核' : '提交内部复核'}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => runMutation('打回修改', requestReviewChanges)}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-700 transition hover:border-rose-300"
            >
              <RefreshCw className="h-4 w-4" />
              打回修改
            </button>
          </div>
        );
      case 'delivery':
        return (
          <button
            type="button"
            disabled={disabled}
            onClick={() => runMutation('刷新交付包', fetchDeliverables)}
            className={cn(baseClass, disabled ? 'cursor-not-allowed bg-stone-200 text-stone-500' : 'bg-[#8c6239] text-white hover:bg-[#744f2f]')}
          >
            <Send className="h-4 w-4" />
            刷新客户交付包
          </button>
        );
      case 'feedback':
        return (
          <button
            type="button"
            disabled={disabled}
            onClick={() => runMutation('导入客户反馈', addFeedback)}
            className={cn(baseClass, disabled ? 'cursor-not-allowed bg-stone-200 text-stone-500' : 'bg-[#8c6239] text-white hover:bg-[#744f2f]')}
          >
            <MessageSquareQuote className="h-4 w-4" />
            导入客户批注
          </button>
        );
      case 'revision': {
        const draftRevision = selectedWorkspace.revisionPlans.find((item) => item.status === 'draft');
        return (
          <button
            type="button"
            disabled={disabled}
            onClick={() => draftRevision
              ? runMutation('应用修订计划', (workspace) => applyRevisionPlan(workspace, draftRevision.id))
              : runMutation('生成修订计划', generateRevisionPlan)}
            className={cn(baseClass, disabled ? 'cursor-not-allowed bg-stone-200 text-stone-500' : 'bg-[#8c6239] text-white hover:bg-[#744f2f]')}
          >
            <WandSparkles className="h-4 w-4" />
            {draftRevision ? '应用最新修订计划' : '生成修订计划'}
          </button>
        );
      }
      default:
        return null;
    }
  }

  function renderIntakePanel(workspace: WorkspaceProject) {
    const assetButtons: Array<{ label: string; kind: Parameters<typeof appendAsset>[1]; zone: Parameters<typeof appendAsset>[2] }> = [
      { label: '平面图', kind: 'floorplan', zone: 'indoor' },
      { label: '室外图纸', kind: 'siteplan', zone: 'outdoor' },
      { label: '照片', kind: 'photo', zone: 'indoor' },
      { label: '视频', kind: 'video', zone: 'mixed' },
      { label: '参考图', kind: 'reference', zone: 'mixed' },
    ];

    return (
      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <SectionCard
          title="项目 Intake"
          eyebrow="多模态项目包"
          description="把客户输入统一整理成结构化项目包，为 Plan Studio 和后续执行提供单一事实来源。"
          action={renderStagePrimaryAction()}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <InputField label="项目名称" value={workspace.project.name} onChange={(event) => handleTextChange('name', event.target.value)} />
            <InputField label="客户名称" value={workspace.project.clientProfile.name} onChange={(event) => handleClientChange(event.target.value)} />
            <SelectField
              label="项目类型"
              value={workspace.project.projectType}
              onChange={(event) => handleSelectChange('projectType', event.target.value)}
              options={[
                { value: 'residential', label: '家装' },
                { value: 'commercial', label: '商业空间' },
              ]}
            />
            <SelectField
              label="覆盖范围"
              value={workspace.project.scope}
              onChange={(event) => handleSelectChange('scope', event.target.value)}
              options={[
                { value: 'indoor', label: '室内' },
                { value: 'outdoor', label: '室外' },
                { value: 'mixed', label: '室内 + 常见室外' },
              ]}
            />
            <InputField label="城市" value={workspace.project.siteInfo.city} onChange={(event) => handleSiteChange('city', event.target.value)} />
            <InputField label="区域" value={workspace.project.siteInfo.district} onChange={(event) => handleSiteChange('district', event.target.value)} />
            <InputField
              label="面积（m²）"
              value={String(workspace.project.siteInfo.areaSqm)}
              onChange={(event) => handleSiteChange('areaSqm', event.target.value)}
            />
            <InputField
              label="目标周期"
              value={workspace.project.siteInfo.timelineGoal}
              onChange={(event) => handleSiteChange('timelineGoal', event.target.value)}
            />
            <InputField
              label="预算下限"
              value={String(workspace.project.budgetRange.min)}
              onChange={(event) => handleBudgetChange('min', event.target.value)}
            />
            <InputField
              label="预算上限"
              value={String(workspace.project.budgetRange.max)}
              onChange={(event) => handleBudgetChange('max', event.target.value)}
            />
          </div>

          <div className="mt-5">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">客户偏好与目标</p>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {workspace.project.clientProfile.priorities.map((priority, index) => (
                <InputField
                  key={`${priority}-${index}`}
                  label={`偏好 ${index + 1}`}
                  value={priority}
                  onChange={(event) => handlePriorityChange(index, event.target.value)}
                />
              ))}
            </div>
            <div className="mt-4">
              <label className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">项目 brief</label>
              <textarea
                value={workspace.project.brief}
                onChange={(event) => handleTextChange('brief', event.target.value)}
                className="mt-2 h-32 w-full rounded-[22px] border border-stone-200 bg-white px-4 py-4 text-sm leading-7 text-stone-700 outline-none transition focus:border-[#8c6239] focus:ring-4 focus:ring-[#8c6239]/10"
              />
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="资产仓"
          eyebrow="输入完整度"
          description="至少保证图纸、现场资料和风格参考各一类，系统才会真正进入 Plan 阶段。"
        >
          <div className="flex flex-wrap gap-2">
            {assetButtons.map((asset) => (
              <button
                key={`${asset.kind}-${asset.zone}`}
                type="button"
                onClick={() => mutateSelectedWorkspace((current) => appendAsset(current, asset.kind, asset.zone))}
                className="rounded-full border border-[#dfd2c2] bg-[#faf5ee] px-3 py-2 text-sm text-stone-600 transition hover:border-[#8c6239] hover:text-[#8c6239]"
              >
                添加{asset.label}
              </button>
            ))}
          </div>

          <div className="mt-5 space-y-3">
            {workspace.assets.map((asset) => (
              <div key={asset.id} className="rounded-[24px] border border-stone-200 bg-white px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-stone-800">{asset.title}</p>
                    <p className="mt-1 text-xs text-stone-500">
                      {asset.kind} · {asset.zoneTag} · {asset.fileMeta.source}
                    </p>
                  </div>
                  <span className="rounded-full bg-stone-100 px-3 py-1 text-[11px] font-semibold text-stone-500">
                    {asset.fileMeta.sizeLabel}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-6 text-stone-600">{asset.parsedSummary}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    );
  }

  function renderPlanPanel(workspace: WorkspaceProject) {
    const currentOption = findSelectedPlanOption(workspace, selectedPlanOptionId);

    return (
      <div className="grid gap-5 xl:grid-cols-[1.18fr_0.82fr]">
        <SectionCard
          title="Plan Studio"
          eyebrow="风格确认"
          description="先用 3 套小样与客户对齐，再把一个明确的方案基线推进到执行环节。"
          action={renderStagePrimaryAction()}
        >
          <div className="grid gap-3 md:grid-cols-2">
            <button
              type="button"
              onClick={() => mutateSelectedWorkspace((current) => patchMasterMode(current, false))}
              className={cn(
                'rounded-[24px] border px-4 py-4 text-left transition',
                !workspace.masterMode.enabled ? 'border-[#8c6239]/35 bg-[#f8f0e6]' : 'border-stone-200 bg-white hover:border-[#d8c2a6]',
              )}
            >
              <p className="text-sm font-semibold text-stone-800">标准模式</p>
              <p className="mt-2 text-sm leading-6 text-stone-600">不显式引用大师模板，适合快速获取品牌安全、预算可控的售前方向。</p>
            </button>
            <button
              type="button"
              onClick={() => mutateSelectedWorkspace((current) => patchMasterMode(current, true, current.masterMode.selectedPresetId ?? MASTER_PRESETS[0].id))}
              className={cn(
                'rounded-[24px] border px-4 py-4 text-left transition',
                workspace.masterMode.enabled ? 'border-[#8c6239]/35 bg-[#f8f0e6]' : 'border-stone-200 bg-white hover:border-[#d8c2a6]',
              )}
            >
              <p className="text-sm font-semibold text-stone-800">大师模式</p>
              <p className="mt-2 text-sm leading-6 text-stone-600">把大师理念转成空间秩序、材质、光影与比例约束，但不做具体项目复刻。</p>
            </button>
          </div>

          {workspace.masterMode.enabled && (
            <div className="mt-5 grid gap-3 lg:grid-cols-2">
              {MASTER_PRESETS.map((preset) => (
                <MasterPresetCard
                  key={preset.id}
                  preset={preset}
                  selected={workspace.masterMode.selectedPresetId === preset.id}
                  onSelect={() => mutateSelectedWorkspace((current) => patchMasterMode(current, true, preset.id))}
                />
              ))}
            </div>
          )}

          {workspace.planOptions.length > 0 ? (
            <div className="mt-5 grid gap-4 xl:grid-cols-3">
              {workspace.planOptions.map((option) => (
                <PlanOptionCard
                  key={option.id}
                  option={option}
                  selected={selectedPlanOptionId === option.id}
                  onSelect={() => setSelectedPlanOptionId(option.id)}
                />
              ))}
            </div>
          ) : (
            <div className="mt-5 rounded-[28px] border border-dashed border-[#d8c2a6] bg-[#fcf8f2] px-6 py-10 text-center">
              <Sparkles className="mx-auto h-8 w-8 text-[#8c6239]" />
              <p className="mt-3 text-base font-semibold text-stone-800">还没有生成风格小样</p>
              <p className="mt-2 text-sm text-stone-600">先用主按钮生成 3 套候选方向，系统会自动附带预算倾向和适配说明。</p>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="当前候选方向"
          eyebrow="Approved Style Direction"
          description="这一列专门服务售前沟通，确保客户在真正执行之前已经理解价值、边界和预算逻辑。"
        >
          {currentOption ? (
            <div className="space-y-4">
              <div className="rounded-[28px] border border-[#e2d6c7] bg-[#fbf7f1] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#8c6239]">推荐方案</p>
                <h3 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900">{currentOption.title}</h3>
                {currentOption.previewImageUrl && (
                  <img
                    src={currentOption.previewImageUrl}
                    alt={currentOption.title}
                    className="mt-4 h-56 w-full rounded-[24px] object-cover"
                  />
                )}
                <p className="mt-3 text-sm leading-7 text-stone-600">{currentOption.narrative}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {currentOption.previewImages.map((preview) => (
                    <span key={preview} className="rounded-full bg-white px-3 py-1 text-xs font-medium text-stone-600">
                      {preview}
                    </span>
                  ))}
                </div>
              </div>

              <InfoList
                items={[
                  { label: '预算倾向', value: currentOption.estimatedBudgetBand },
                  { label: '大师模式', value: selectedMasterPreset?.name ?? '未启用' },
                  { label: '交付策略', value: '确认后进入深化版全案包' },
                ]}
              />

              <BulletPanel title="优势" bullets={currentOption.pros} tone="good" />
              <BulletPanel title="需要提前沟通的取舍" bullets={currentOption.tradeoffs} tone="warn" />
            </div>
          ) : (
            <EmptyState title="等待生成售前方案" description="这里会显示当前选中的 style option，包括叙事、预算、预览和大师模式约束。" />
          )}
        </SectionCard>
      </div>
    );
  }

  function renderExecutionPanel(workspace: WorkspaceProject) {
    const tasks = workspace.executionPlan?.tasks ?? [];
    const policyRoutes = workspace.executionPlan?.modelPolicy.routes ?? [];

    return (
      <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard
          title="Execution Workspace"
          eyebrow="多板块联动"
          description="执行阶段把空间规划、室外联动、渲染、视频、预算和风险审阅放到一条生产链上。"
          action={renderStagePrimaryAction()}
        >
          {workspace.executionPlan ? (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                {tasks.map((task) => (
                  <div key={task.id} className="rounded-[26px] border border-stone-200 bg-white p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{task.title}</p>
                        <p className="mt-1 text-xs text-stone-500">{task.owner}</p>
                      </div>
                      <span className={cn(
                        'rounded-full px-3 py-1 text-[11px] font-semibold',
                        task.status === 'done' ? 'bg-[#dbe8d4] text-[#47603f]' :
                        task.status === 'blocked' ? 'bg-stone-100 text-stone-500' :
                        'bg-[#efe2d4] text-[#8c6239]',
                      )}>
                        {taskStatusLabel(task.status)}
                      </span>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-stone-600">{task.summary}</p>
                    <div className="mt-4 rounded-[20px] bg-[#fbf7f1] px-4 py-3">
                      <p className="text-xs uppercase tracking-[0.22em] text-stone-500">最近输入</p>
                      <p className="mt-2 text-sm text-stone-700">{task.latestInputSource}</p>
                    </div>
                    {task.rollbackReason && (
                      <p className="mt-3 text-sm text-rose-700">备注：{task.rollbackReason}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <EmptyState title="执行工作区尚未启动" description="先在 Plan Studio 确认一个风格基线，再进入正式执行。" />
          )}
        </SectionCard>

        <SectionCard
          title="Model Policy"
          eyebrow="质量优先路由"
          description="关键节点优先高质量模型，次级任务用更快更省的模型守住整体效率。"
        >
          <div className="space-y-3">
            {policyRoutes.length > 0 ? policyRoutes.map((route) => (
              <ModelRouteCard key={route.id} route={route} />
            )) : (
              <EmptyState title="等待执行计划" description="启动 Execution Workspace 后，这里会显示统一的模型路由策略。" compact />
            )}
          </div>
        </SectionCard>
      </div>
    );
  }

  function renderReviewPanel(workspace: WorkspaceProject) {
    return (
      <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        <SectionCard
          title="Internal Review"
          eyebrow="人工兜底"
          description="AI 先出片，设计师与交付经理在这里做最后的质量门控，决定是否可对外交付。"
          action={renderStagePrimaryAction()}
        >
          <div className="grid gap-4 md:grid-cols-2">
            {workspace.deliverables.map((deliverable) => (
                <div key={deliverable.id} className="rounded-[26px] border border-stone-200 bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-stone-900">{deliverable.title}</p>
                      <p className="mt-1 text-xs text-stone-500">版本 {deliverable.version}</p>
                  </div>
                  <span className={cn(
                    'rounded-full px-3 py-1 text-[11px] font-semibold',
                    deliverable.reviewStatus === 'client_visible' ? 'bg-[#dbe8d4] text-[#47603f]' :
                    deliverable.reviewStatus === 'internal_review' ? 'bg-[#efe2d4] text-[#8c6239]' :
                    'bg-stone-100 text-stone-500',
                  )}>
                    {deliverableStatusLabel(deliverable.reviewStatus)}
                  </span>
                  </div>
                  {deliverable.previewUrl && deliverable.previewMimeType?.startsWith('image/') && (
                    <img
                      src={deliverable.previewUrl}
                      alt={deliverable.title}
                      className="mt-4 h-48 w-full rounded-[22px] object-cover"
                    />
                  )}
                  {deliverable.previewUrl && deliverable.previewMimeType?.startsWith('video/') && (
                    <video
                      src={deliverable.previewUrl}
                      controls
                      className="mt-4 h-48 w-full rounded-[22px] bg-stone-100 object-cover"
                    />
                  )}
                  <p className="mt-3 text-sm leading-6 text-stone-600">{deliverable.summary}</p>
                </div>
              ))}
          </div>
        </SectionCard>

        <SectionCard
          title="复核结论"
          eyebrow="风险与标准"
          description="复核通过后，才会把资产开放到 Delivery Center；打回则直接进入 Revision。"
        >
          <BulletPanel
            title="通过标准"
            bullets={[
              '风格方向和客户已确认的基线一致',
              '关键空间渲染、视频、预算和风险说明口径统一',
              '不存在明显的预算失控或落地逻辑冲突',
            ]}
            tone="good"
          />
          <div className="mt-4 rounded-[28px] border border-rose-200 bg-rose-50 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-rose-700">打回原则</p>
            <p className="mt-3 text-sm leading-7 text-rose-800">
              如果材质逻辑、视频叙事、客户沟通口径或预算判断出现冲突，系统必须保留当前版本并生成新的 revision plan，不能直接越权交付。
            </p>
          </div>
        </SectionCard>
      </div>
    );
  }

  function renderDeliveryPanel(workspace: WorkspaceProject) {
    return (
      <div className="grid gap-5 xl:grid-cols-[1.08fr_0.92fr]">
        <SectionCard
          title="Delivery Center"
          eyebrow="客户可读版"
          description="客户只看到统一口径的结果，不看到 prompt、模型切换和内部草稿。"
          action={renderStagePrimaryAction()}
        >
          {workspace.deliverables.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2">
              {workspace.deliverables.map((deliverable) => (
                <div key={deliverable.id} className="rounded-[26px] border border-stone-200 bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-stone-900">{deliverable.title}</p>
                      <p className="mt-1 text-xs text-stone-500">{deliverable.kind}</p>
                    </div>
                    <span className={cn(
                      'rounded-full px-3 py-1 text-[11px] font-semibold',
                      deliverable.clientVisible ? 'bg-[#dbe8d4] text-[#47603f]' : 'bg-stone-100 text-stone-500',
                    )}>
                      {deliverable.clientVisible ? '客户可见' : '内部中'}
                    </span>
                  </div>
                  {deliverable.previewUrl && deliverable.previewMimeType?.startsWith('image/') && (
                    <img
                      src={deliverable.previewUrl}
                      alt={deliverable.title}
                      className="mt-4 h-48 w-full rounded-[22px] object-cover"
                    />
                  )}
                  {deliverable.previewUrl && deliverable.previewMimeType?.startsWith('video/') && (
                    <video
                      src={deliverable.previewUrl}
                      controls
                      className="mt-4 h-48 w-full rounded-[22px] bg-stone-100 object-cover"
                    />
                  )}
                  <p className="mt-3 text-sm leading-6 text-stone-600">{deliverable.summary}</p>
                  <div className="mt-4 flex items-center justify-between text-sm text-stone-500">
                    <span>版本 {deliverable.version}</span>
                    <span>{deliverableStatusLabel(deliverable.reviewStatus)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="还没有可交付资产" description="通过复核后，这里会汇总静帧渲染、视频、预算和修改记录。" />
          )}
        </SectionCard>

        <SectionCard
          title="客户体验约束"
          eyebrow="简洁 / 便捷 / 专业"
          description="交付页聚焦于客户是否能快速理解价值、范围与下一步。"
        >
          <BulletPanel
            title="客户端固定展示"
            bullets={[
              '空间方案与风格板',
              '关键空间渲染与视频 preview',
              '预算区间、轻量 BOM、风险提示',
              '本轮修改记录与下一步建议',
            ]}
            tone="good"
          />
          <InfoList
            items={[
              { label: '客户可见资产', value: `${visibleDeliverables}` },
              { label: '默认语言', value: '中文首发' },
              { label: '交付责任', value: '设计师复核后出片' },
            ]}
          />
        </SectionCard>
      </div>
    );
  }

  function renderFeedbackPanel(workspace: WorkspaceProject) {
    return (
      <div className="grid gap-5 xl:grid-cols-[1.08fr_0.92fr]">
        <SectionCard
          title="Feedback Center"
          eyebrow="客户批注"
          description="客户批注先进入结构化反馈池，再由顾问整理成可执行的 revision plan。"
          action={renderStagePrimaryAction()}
        >
          {workspace.feedbackItems.length > 0 ? (
            <div className="space-y-3">
              {workspace.feedbackItems.map((item) => (
                <div key={item.id} className="rounded-[26px] border border-stone-200 bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-stone-900">{item.anchor}</p>
                      <p className="mt-1 text-xs text-stone-500">
                        {item.author} · {item.severity}
                      </p>
                    </div>
                    <span className={cn(
                      'rounded-full px-3 py-1 text-[11px] font-semibold',
                      item.status === 'resolved' ? 'bg-[#dbe8d4] text-[#47603f]' :
                      item.status === 'planned' ? 'bg-[#efe2d4] text-[#8c6239]' :
                      'bg-stone-100 text-stone-500',
                    )}>
                      {feedbackStatusLabel(item.status)}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-7 text-stone-600">{item.comment}</p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="反馈池暂时为空" description="导入客户批注后，这里会按锚点、严重程度和状态组织反馈。" />
          )}
        </SectionCard>

        <SectionCard
          title="顾问整理逻辑"
          eyebrow="结构化回流"
          description="反馈不能直接变成一句一句改稿，而是要变成明确的修改计划。"
        >
          <BulletPanel
            title="整理标准"
            bullets={[
              '相同区域的问题归并到同一修改主题',
              '先区分审美反馈、功能反馈和预算反馈',
              '每条反馈都要标注影响的交付物和优先级',
            ]}
            tone="good"
          />
          <div className="mt-4 rounded-[26px] border border-[#e2d6c7] bg-[#fbf7f1] p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">当前待处理</p>
            <p className="mt-3 text-3xl font-semibold tracking-tight text-stone-900">{pendingFeedback}</p>
            <p className="mt-2 text-sm text-stone-600">系统会在 Revision 阶段标注影响范围、ETA 和预算变化。</p>
          </div>
        </SectionCard>
      </div>
    );
  }

  function renderRevisionPanel(workspace: WorkspaceProject) {
    const latestRevision = workspace.revisionPlans[0];

    return (
      <div className="grid gap-5 xl:grid-cols-[1.08fr_0.92fr]">
        <SectionCard
          title="Revision"
          eyebrow="版本化优化"
          description="所有修改都必须形成版本化计划，明确影响范围、耗时和预算波动，然后再回流执行。"
          action={renderStagePrimaryAction()}
        >
          {latestRevision ? (
            <div className="space-y-4">
              <div className="rounded-[28px] border border-[#e2d6c7] bg-[#fbf7f1] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#8c6239]">最新修订计划</p>
                <h3 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900">{latestRevision.changeSummary}</h3>
                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  <MetricCard label="预计耗时" value={latestRevision.eta} icon={RefreshCw} tone="wood" />
                  <MetricCard label="预算变化" value={formatMoney(latestRevision.budgetDelta)} icon={Ruler} tone={latestRevision.budgetDelta > 0 ? 'rose' : 'green'} />
                  <MetricCard label="状态" value={latestRevision.status} icon={ClipboardCheck} tone="stone" />
                </div>
              </div>

              <BulletPanel title="影响交付物" bullets={latestRevision.affectedDeliverables} tone="warn" />
            </div>
          ) : (
            <EmptyState title="还没有生成修订计划" description="系统会根据 Feedback Center 的结构化意见自动归并并给出 revision plan。" />
          )}
        </SectionCard>

        <SectionCard
          title="版本策略"
          eyebrow="可回溯"
          description="旧版本必须保留，新的修改只能在新版本上推进。"
        >
          <InfoList
            items={[
              { label: '当前版本', value: workspace.version },
              { label: '预算信号', value: getBudgetSignal(workspace) },
              { label: '回流策略', value: '重新进入 Execution Workspace' },
            ]}
          />
          <div className="mt-4 rounded-[26px] border border-stone-200 bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">最近一次回退原因</p>
            <p className="mt-3 text-sm leading-7 text-stone-600">
              {workspace.workflowSteps.find((step) => step.key === 'review')?.rollbackReason ?? '当前没有复核打回记录。'}
            </p>
          </div>
        </SectionCard>
      </div>
    );
  }

  function renderActiveStage(workspace: WorkspaceProject) {
    switch (activeStage) {
      case 'intake':
        return renderIntakePanel(workspace);
      case 'plan':
        return renderPlanPanel(workspace);
      case 'execution':
        return renderExecutionPanel(workspace);
      case 'review':
        return renderReviewPanel(workspace);
      case 'delivery':
        return renderDeliveryPanel(workspace);
      case 'feedback':
        return renderFeedbackPanel(workspace);
      case 'revision':
        return renderRevisionPanel(workspace);
      default:
        return null;
    }
  }

  if (!selectedWorkspace) {
    return null;
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(209,175,136,0.18),transparent_28%),linear-gradient(180deg,#f8f4ec_0%,#efe7dc_100%)] text-[#27211c]">
      <div className="mx-auto flex min-h-screen w-full max-w-[1720px] flex-col gap-5 px-4 py-4 lg:px-6 lg:py-6">
        <header className="rounded-[34px] border border-white/70 bg-[rgba(255,251,245,0.86)] px-5 py-5 shadow-[0_24px_70px_rgba(39,33,28,0.08)] backdrop-blur lg:px-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-4xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#efe2d4] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#8c6239]">
                <FolderKanban className="h-3.5 w-3.5" />
                Infinity Spatial OS 商业化工作区
              </div>
              <h1 className="mt-4 text-3xl font-semibold tracking-tight text-stone-950">从售前风格对齐，到执行交付，再到售后修订的空间设计工作台</h1>
              <p className="mt-3 text-sm leading-7 text-stone-600">
                这版界面以“项目工作区”为核心，服务家装与商业空间。我们先用 Plan Studio 拿下方向，再进入 Execution、Review、Delivery、Feedback 和 Revision 的闭环。
              </p>
            </div>
            <div className="rounded-[28px] border border-[#e4d8c8] bg-[#fbf7f1] px-5 py-4 text-sm text-stone-600 xl:max-w-md">
              <div className="flex items-center gap-2 font-semibold text-stone-800">
                <Bot className="h-4 w-4 text-[#8c6239]" />
                系统状态
              </div>
              <p className="mt-2 leading-6">{banner}</p>
            </div>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-6">
            <MetricCard label="项目类型" value={selectedWorkspace.project.projectType === 'residential' ? '家装' : '商业空间'} icon={selectedWorkspace.project.projectType === 'residential' ? House : Store} tone="wood" />
            <MetricCard label="当前阶段" value={STAGE_LABELS[selectedWorkspace.project.status]} icon={STAGE_ICONS[selectedWorkspace.project.status]} tone="stone" />
            <MetricCard label="已确认风格" value={approvedStyle?.title ?? '待确认'} icon={Sparkles} tone="green" />
            <MetricCard label="预算状态" value={getBudgetSignal(selectedWorkspace)} icon={Ruler} tone={selectedWorkspace.revisionPlans[0]?.budgetDelta ? 'rose' : 'green'} />
            <MetricCard label="当前负责人" value={getCurrentOwner(currentStep)} icon={BriefcaseBusiness} tone="stone" />
            <MetricCard label="待处理反馈" value={`${pendingFeedback}`} icon={MessageSquareQuote} tone={pendingFeedback > 0 ? 'rose' : 'green'} />
          </div>
        </header>

        <div className="grid flex-1 gap-5 xl:grid-cols-[320px_minmax(0,1fr)_360px]">
          <aside className="rounded-[34px] border border-white/70 bg-[rgba(255,251,245,0.85)] p-5 shadow-[0_24px_70px_rgba(39,33,28,0.08)] backdrop-blur">
            <div className="flex items-center justify-between gap-3 border-b border-stone-200/80 pb-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-stone-500">Leads / 项目列表</p>
                <h2 className="mt-2 text-xl font-semibold tracking-tight text-stone-950">一个项目，一条主流程</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  const newWorkspace = createNewWorkspace();
                  startTransition(() => {
                    setWorkspaces((previous) => [newWorkspace, ...previous]);
                    setSelectedProjectId(newWorkspace.project.id);
                    setActiveStage(newWorkspace.project.status);
                    setBanner('已创建新项目，请先补齐 intake 资料。');
                  });
                }}
                className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#8c6239] text-white transition hover:bg-[#744f2f]"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              {FILTERS.map((filter) => (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => setProjectFilter(filter.key)}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                    projectFilter === filter.key
                      ? 'border-[#8c6239]/35 bg-[#efe2d4] text-[#8c6239]'
                      : 'border-stone-200 bg-white text-stone-500 hover:border-[#d7c2a8]',
                  )}
                >
                  {filter.label}
                </button>
              ))}
            </div>

            <div className="mt-5 space-y-3">
              {visibleWorkspaces.map((workspace) => (
                <button
                  key={workspace.project.id}
                  type="button"
                  onClick={() => {
                    setSelectedProjectId(workspace.project.id);
                    setActiveStage(workspace.project.status);
                  }}
                  className={cn(
                    'w-full rounded-[26px] border p-4 text-left transition',
                    workspace.project.id === selectedWorkspace.project.id
                      ? 'border-[#8c6239]/35 bg-white shadow-[0_18px_40px_rgba(39,33,28,0.08)]'
                      : 'border-stone-200/90 bg-white/70 hover:border-[#d3bea3] hover:bg-white',
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-stone-900">{workspace.project.name}</p>
                      <p className="mt-1 text-xs text-stone-500">
                        {workspace.project.clientProfile.name} · {workspace.project.siteInfo.city} {workspace.project.siteInfo.district}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-stone-400" />
                  </div>
                  <div className="mt-4 flex items-center justify-between text-xs text-stone-500">
                    <span>{STAGE_LABELS[workspace.project.status]}</span>
                    <span>{formatBudgetRange(workspace.project)}</span>
                  </div>
                  <div className="mt-3 h-2 rounded-full bg-stone-100">
                    <div
                      className="h-2 rounded-full bg-[#8c6239]"
                      style={{ width: `${(STAGE_ORDER.indexOf(workspace.project.status) + 1) * 14}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </aside>

          <main className="min-h-0 space-y-5">
            <section className="rounded-[34px] border border-white/70 bg-[rgba(255,251,245,0.88)] p-5 shadow-[0_24px_70px_rgba(39,33,28,0.08)] backdrop-blur lg:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full bg-stone-100 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-stone-600">
                    <Building2 className="h-3.5 w-3.5" />
                    当前项目工作区
                  </div>
                  <h2 className="mt-4 text-3xl font-semibold tracking-tight text-stone-950">{selectedWorkspace.project.name}</h2>
                  <p className="mt-2 text-sm leading-7 text-stone-600">
                    {selectedWorkspace.project.clientProfile.name} · {selectedWorkspace.project.siteInfo.city} {selectedWorkspace.project.siteInfo.district} ·{' '}
                    {selectedWorkspace.project.siteInfo.areaLabel} · {selectedWorkspace.project.siteInfo.siteType}
                  </p>
                </div>
                <div className="rounded-[26px] border border-[#e4d8c8] bg-[#fbf7f1] px-5 py-4 text-sm text-stone-600 lg:max-w-lg">
                  <div className="flex items-center gap-2 font-semibold text-stone-800">
                    <MapPinned className="h-4 w-4 text-[#8c6239]" />
                    项目 brief
                  </div>
                  <p className="mt-2 leading-7">{selectedWorkspace.project.brief}</p>
                </div>
              </div>

              <div className="mt-6 grid gap-3 xl:grid-cols-7">
                {STAGE_ORDER.map((stage) => {
                  const Icon = STAGE_ICONS[stage];
                  const step = selectedWorkspace.workflowSteps.find((item) => item.key === stage);
                  const isActive = activeStage === stage;

                  return (
                    <button
                      key={stage}
                      type="button"
                      onClick={() => setActiveStage(stage)}
                      className={cn(
                        'rounded-[24px] border p-4 text-left transition',
                        isActive
                          ? 'border-[#8c6239]/35 bg-[#f9f1e7] shadow-[0_16px_32px_rgba(39,33,28,0.06)]'
                          : 'border-stone-200 bg-white hover:border-[#d6c2a7]',
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className={cn(
                          'flex h-10 w-10 items-center justify-center rounded-2xl',
                          isActive ? 'bg-[#8c6239] text-white' : 'bg-[#f3ede4] text-[#8c6239]',
                        )}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-semibold', step ? stageStatusClass(step.status) : '')}>
                          {step ? stageStatusLabel(step.status) : '待建'}
                        </span>
                      </div>
                      <p className="mt-4 text-sm font-semibold text-stone-900">{STAGE_LABELS[stage]}</p>
                      <p className="mt-1 text-xs text-stone-500">{step?.owner ?? '待分派'}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {renderActiveStage(selectedWorkspace)}
          </main>

          <aside className="min-h-0 space-y-5">
            <SectionCard
              title="运营视图"
              eyebrow="版本 / 审阅 / 责任"
              description="这里固定放项目总控最关心的信息：负责人、最新输入、版本、输出和回退原因。"
            >
              <div className="space-y-3">
                {selectedWorkspace.workflowSteps.map((step) => {
                  const Icon = STAGE_ICONS[step.key];
                  return (
                    <div key={step.key} className="rounded-[26px] border border-stone-200 bg-white p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-[#f3ede4] text-[#8c6239]">
                            <Icon className="h-5 w-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-semibold text-stone-900">{step.title}</p>
                              <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-semibold', stageStatusClass(step.status))}>
                                {stageStatusLabel(step.status)}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-stone-500">{step.owner}</p>
                          </div>
                        </div>
                        <span className={cn('text-xs font-semibold', reviewStatusClass(step.reviewStatus))}>
                          {reviewStatusLabel(step.reviewStatus)}
                        </span>
                      </div>
                      <div className="mt-4 grid gap-3">
                        <InfoRow label="最近输入" value={step.latestInputSource} />
                        <InfoRow label="版本" value={step.version} />
                        <InfoRow label="输出" value={step.outputs.length > 0 ? step.outputs.join(' / ') : '等待上游结果'} />
                        <InfoRow label="复盘" value={step.rollbackReason ?? step.retrospective} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>

            <SectionCard
              title="最近 API 动作"
              eyebrow="Mock API Journal"
              description="前端内存态已经按既定接口面组织，后续接真实后端时可以沿用这套动作切面。"
            >
              <div className="space-y-3">
                {selectedWorkspace.apiJournal.length > 0 ? selectedWorkspace.apiJournal.slice(0, 5).map((item) => (
                  <div key={`${item.endpoint}-${item.version}`} className="rounded-[24px] border border-stone-200 bg-white px-4 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{item.method} {item.endpoint}</p>
                        <p className="mt-1 text-xs text-stone-500">version {item.version} · {STAGE_LABELS[item.projectStatus]}</p>
                      </div>
                      <span className={cn(
                        'rounded-full px-3 py-1 text-[11px] font-semibold',
                        item.requiresHumanReview ? 'bg-[#efe2d4] text-[#8c6239]' : 'bg-stone-100 text-stone-500',
                      )}>
                        {item.requiresHumanReview ? '需人工复核' : '自动推进'}
                      </span>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-stone-600">{item.message}</p>
                  </div>
                )) : (
                  <EmptyState title="还没有动作记录" description="开始推进当前项目后，这里会实时记录 mock API 的返回。" compact />
                )}
              </div>
            </SectionCard>

            <SectionCard
              title="活动流"
              eyebrow="项目动态"
              description="帮助团队快速理解当前项目最近发生了什么。"
            >
              <div className="space-y-3">
                {selectedWorkspace.activityFeed.slice(0, 6).map((item) => (
                  <div key={item.id} className="rounded-[24px] border border-stone-200 bg-white px-4 py-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-stone-900">{item.label}</p>
                      <span className={cn(
                        'text-xs font-semibold',
                        item.tone === 'good' ? 'text-[#47603f]' : item.tone === 'warn' ? 'text-rose-700' : 'text-stone-500',
                      )}>
                        {item.time}
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-stone-600">{item.detail}</p>
                  </div>
                ))}
              </div>
            </SectionCard>
          </aside>
        </div>
      </div>
    </div>
  );
}

function SectionCard({
  title,
  eyebrow,
  description,
  action,
  children,
}: {
  title: string;
  eyebrow: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[34px] border border-white/70 bg-[rgba(255,251,245,0.88)] p-5 shadow-[0_24px_70px_rgba(39,33,28,0.08)] backdrop-blur lg:p-6">
      <div className="flex flex-col gap-4 border-b border-stone-200/80 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-stone-100 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-stone-600">
            {eyebrow}
          </div>
          <h3 className="mt-4 text-2xl font-semibold tracking-tight text-stone-950">{title}</h3>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-stone-600">{description}</p>
        </div>
        {action}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function MetricCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  tone: 'wood' | 'green' | 'rose' | 'stone';
}) {
  const toneClass =
    tone === 'green'
      ? 'bg-[#dbe8d4] text-[#47603f]'
      : tone === 'rose'
      ? 'bg-rose-100 text-rose-700'
      : tone === 'wood'
      ? 'bg-[#efe2d4] text-[#8c6239]'
      : 'bg-stone-100 text-stone-600';

  return (
    <div className="rounded-[26px] border border-stone-200/80 bg-white px-5 py-5 shadow-sm">
      <div className={cn('inline-flex h-10 w-10 items-center justify-center rounded-2xl', toneClass)}>
        <Icon className="h-5 w-5" />
      </div>
      <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.24em] text-stone-500">{label}</p>
      <p className="mt-2 text-lg font-semibold tracking-tight text-stone-900">{value}</p>
    </div>
  );
}

function InputField({
  label,
  value,
  onChange,
}: {
  key?: string;
  label: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <label className="block">
      <span className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">{label}</span>
      <input
        value={value}
        onChange={onChange}
        className="mt-2 h-12 w-full rounded-2xl border border-stone-200 bg-white px-4 text-sm text-stone-700 outline-none transition focus:border-[#8c6239] focus:ring-4 focus:ring-[#8c6239]/10"
      />
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLSelectElement>) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="block">
      <span className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">{label}</span>
      <select
        value={value}
        onChange={onChange}
        className="mt-2 h-12 w-full rounded-2xl border border-stone-200 bg-white px-4 text-sm text-stone-700 outline-none transition focus:border-[#8c6239] focus:ring-4 focus:ring-[#8c6239]/10"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function MasterPresetCard({
  preset,
  selected,
  onSelect,
}: {
  key?: string;
  preset: MasterPreset;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'rounded-[26px] border p-5 text-left transition',
        selected ? 'border-[#8c6239]/35 bg-[#f8f0e6]' : 'border-stone-200 bg-white hover:border-[#d8c2a6]',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-base font-semibold text-stone-900">{preset.name}</p>
          <p className="mt-1 text-xs text-stone-500">{preset.era}</p>
        </div>
        <span className={cn('rounded-full px-3 py-1 text-[11px] font-semibold', selected ? 'bg-[#8c6239] text-white' : 'bg-stone-100 text-stone-500')}>
          {selected ? '已启用' : '可选择'}
        </span>
      </div>
      <p className="mt-3 text-sm leading-6 text-stone-600">适合 {preset.bestFor}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {preset.principles.map((principle) => (
          <span key={principle} className="rounded-full bg-[#fbf7f1] px-3 py-1 text-xs text-stone-600">
            {principle}
          </span>
        ))}
      </div>
      <p className="mt-4 text-sm leading-6 text-stone-500">{preset.copyRestrictions}</p>
    </button>
  );
}

function PlanOptionCard({
  option,
  selected,
  onSelect,
}: {
  key?: string;
  option: PlanOption;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'rounded-[28px] border p-5 text-left transition',
        selected ? 'border-[#8c6239]/35 bg-[#f8f0e6] shadow-[0_18px_40px_rgba(39,33,28,0.06)]' : 'border-stone-200 bg-white hover:border-[#d8c2a6]',
      )}
    >
      {option.previewImageUrl ? (
        <img
          src={option.previewImageUrl}
          alt={option.title}
          className="h-44 w-full rounded-[24px] object-cover"
        />
      ) : (
        <div className="rounded-[24px] bg-[linear-gradient(135deg,#f3ebdd_0%,#d9c1a3_50%,#6e7664_100%)] px-4 py-8 text-white">
          <p className="text-xs uppercase tracking-[0.22em] text-white/80">Style MVP</p>
          <h4 className="mt-2 text-xl font-semibold tracking-tight">{option.title}</h4>
        </div>
      )}
      <p className="mt-4 text-sm leading-6 text-stone-600">{option.narrative}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {option.previewImages.map((preview) => (
          <span key={preview} className="rounded-full bg-[#fbf7f1] px-3 py-1 text-xs text-stone-600">
            {preview}
          </span>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="font-medium text-stone-800">{option.estimatedBudgetBand}</span>
        <span className={cn(
          'rounded-full px-3 py-1 text-[11px] font-semibold',
          selected ? 'bg-[#8c6239] text-white' : 'bg-stone-100 text-stone-500',
        )}>
          {selected ? '已选中' : '点击预览'}
        </span>
      </div>
    </button>
  );
}

function ModelRouteCard({ route }: { key?: string; route: ModelAssignment }) {
  const modalityIcon =
    route.modality === 'text'
      ? Bot
      : route.modality === 'image'
      ? Image
      : Film;
  const Icon = modalityIcon;

  return (
    <div className="rounded-[26px] border border-stone-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#f3ede4] text-[#8c6239]">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-stone-900">{route.title}</p>
            <p className="mt-1 text-xs text-stone-500">{route.primaryModel}</p>
          </div>
        </div>
        <span className={cn(
          'rounded-full px-3 py-1 text-[11px] font-semibold',
          route.qualityTier === 'final' ? 'bg-[#dbe8d4] text-[#47603f]' :
          route.qualityTier === 'review' ? 'bg-[#efe2d4] text-[#8c6239]' :
          'bg-stone-100 text-stone-500',
        )}>
          {route.qualityTier}
        </span>
      </div>
      <div className="mt-4 grid gap-2 text-sm text-stone-600">
        <InfoRow label="Fallback" value={route.fallbackModel ?? '无'} />
        <InfoRow label="输出" value={route.outputFormat} />
        <InfoRow label="审批" value={route.approvalRequired ? '需要人工确认' : '可自动推进'} />
      </div>
    </div>
  );
}

function BulletPanel({
  title,
  bullets,
  tone,
}: {
  title: string;
  bullets: string[];
  tone: 'good' | 'warn';
}) {
  return (
    <div className={cn(
      'rounded-[26px] border p-5',
      tone === 'good' ? 'border-[#d7e4cf] bg-[#f5fbf2]' : 'border-[#ead6bf] bg-[#fbf6ef]',
    )}>
      <p className={cn('text-xs font-semibold uppercase tracking-[0.22em]', tone === 'good' ? 'text-[#47603f]' : 'text-[#8c6239]')}>
        {title}
      </p>
      <div className="mt-4 space-y-3">
        {bullets.map((bullet) => (
          <div key={bullet} className="flex items-start gap-3 text-sm leading-6 text-stone-700">
            <span className={cn('mt-2 h-2 w-2 rounded-full', tone === 'good' ? 'bg-[#47603f]' : 'bg-[#8c6239]')} />
            <span>{bullet}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyState({
  title,
  description,
  compact = false,
}: {
  title: string;
  description: string;
  compact?: boolean;
}) {
  return (
    <div className={cn(
      'rounded-[28px] border border-dashed border-[#d8c2a6] bg-[#fcf8f2] text-center',
      compact ? 'px-4 py-6' : 'px-6 py-10',
    )}>
      <Compass className="mx-auto h-8 w-8 text-[#8c6239]" />
      <p className="mt-3 text-base font-semibold text-stone-800">{title}</p>
      <p className="mt-2 text-sm leading-6 text-stone-600">{description}</p>
    </div>
  );
}

function InfoList({ items }: { items: Array<{ label: string; value: string }> }) {
  return (
    <div className="rounded-[26px] border border-stone-200 bg-white p-5">
      <div className="space-y-3">
        {items.map((item) => (
          <InfoRow key={item.label} label={item.label} value={item.value} />
        ))}
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { key?: string; label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <span className="text-stone-500">{label}</span>
      <span className="text-right font-medium text-stone-800">{value}</span>
    </div>
  );
}

export default App;
