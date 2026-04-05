import type {
  ActionResponse,
  ActivityItem,
  DeliverableAsset,
  ExecutionPlan,
  ExecutionTask,
  FeedbackItem,
  MasterPreset,
  ModelAssignment,
  ModelPolicy,
  PlanOption,
  Project,
  ProjectAsset,
  ProjectStatus,
  RevisionPlan,
  ReviewDecision,
  ReviewStatus,
  ScopeTag,
  StyleDirection,
  WorkflowStep,
  WorkspaceProject,
} from './types.ts';
import {
  callExecutionRun,
  callExecutionStart,
  callIntakeAnalyze,
  callPlanGenerate,
  callRevisionGenerate,
} from './liveApi.ts';

type WorkspaceMutation = {
  workspace: WorkspaceProject;
  response: ActionResponse;
};

type ProjectSeed = {
  name: string;
  projectType: Project['projectType'];
  scope: ScopeTag;
  status: ProjectStatus;
  budget: [number, number];
  city: string;
  district: string;
  areaSqm: number;
  siteType: string;
  clientName: string;
  audience: string;
  relationship: string;
  priorities: string[];
  brief: string;
  timelineGoal: string;
  assets: Array<{ kind: ProjectAsset['kind']; zoneTag: ProjectAsset['zoneTag']; title: string; source: string }>;
  masterPresetId?: string;
};

const STAGE_SEQUENCE: ProjectStatus[] = ['intake', 'plan', 'execution', 'review', 'delivery', 'feedback', 'revision'];

const STAGE_META: Record<ProjectStatus, Pick<WorkflowStep, 'title' | 'owner' | 'reviewer' | 'summary' | 'retrospective'>> = {
  intake: {
    title: 'Intake',
    owner: '售前顾问台',
    reviewer: '项目总控',
    summary: '采集平面图、照片视频、参考图和需求文本，整理为结构化项目包。',
    retrospective: '缺资料不推进，先补齐关键输入再进入风格对齐。',
  },
  plan: {
    title: 'Plan Studio',
    owner: '风格策展组',
    reviewer: '设计总监',
    summary: '输出 3 套风格小样，锁定空间叙事、材质方向和预算区间。',
    retrospective: '先确认基线，再启动执行，不让客户在生产阶段反复摇摆。',
  },
  execution: {
    title: 'Execution Workspace',
    owner: '多板块执行链路',
    reviewer: '交付经理',
    summary: '围绕已批准风格，联动空间方案、渲染、视频、预算和风险审阅。',
    retrospective: '所有结果都要能进入交付，不做只好看的孤立产物。',
  },
  review: {
    title: 'Internal Review',
    owner: '设计师复核',
    reviewer: '交付委员会',
    summary: '内部确认方案是否可交付，必要时打回修改。',
    retrospective: '质量闸门必须保留，AI 先跑，人再兜底。',
  },
  delivery: {
    title: 'Delivery Center',
    owner: '客户交付台',
    reviewer: '客户成功',
    summary: '汇总客户可读版交付物，并控制哪些资产可对外展示。',
    retrospective: '交付必须统一口径，避免客户看到多套冲突版本。',
  },
  feedback: {
    title: 'Feedback Center',
    owner: '客户门户',
    reviewer: '顾问整理台',
    summary: '接收客户对图纸、渲染、视频的反馈并归并为结构化意见。',
    retrospective: '反馈先归类再执行，避免一句一句追着改。',
  },
  revision: {
    title: 'Revision',
    owner: '优化回流引擎',
    reviewer: '项目总控',
    summary: '把客户反馈转成新的修改计划，评估影响范围、预算变化和版本差异。',
    retrospective: '所有修改必须可回溯，旧版本不能丢。',
  },
};

export const MASTER_PRESETS: MasterPreset[] = [
  {
    id: 'master-ando',
    name: '安藤忠雄',
    era: 'Minimal Concrete',
    principles: ['体块先于装饰', '留白制造秩序', '光线成为材料'],
    materialBias: ['清水混凝土', '浅木皮', '黑钛金属'],
    lightingRules: ['自然光主导', '侧向投光', '阴影层次克制'],
    spatialPatterns: ['回字动线', '强轴线', '界面简洁'],
    copyRestrictions: '只可借鉴秩序感与光影逻辑，不复制具体项目比例与造型。',
    bestFor: '中高端家装、精品商业空间',
  },
  {
    id: 'master-pawson',
    name: 'John Pawson',
    era: 'Quiet Luxury',
    principles: ['少而精', '细节隐形', '色温统一'],
    materialBias: ['白橡木', '洞石', '亚麻涂层'],
    lightingRules: ['低眩光', '线性洗墙', '光源隐藏'],
    spatialPatterns: ['长尺度界面', '干净收口', '功能融入体块'],
    copyRestrictions: '只做灵感转译，不使用可识别的标志性空间复制。',
    bestFor: '改善型住宅、酒店公区、展厅',
  },
  {
    id: 'master-vervoordt',
    name: 'Axel Vervoordt',
    era: 'Wabi Texture',
    principles: ['时间感胜过新鲜感', '材质肌理优先', '空间情绪低饱和'],
    materialBias: ['微水泥', '旧木', '石灰基肌理'],
    lightingRules: ['暖色低照度', '面光柔化', '阴影保留空气感'],
    spatialPatterns: ['稀疏陈设', '呼吸感留白', '层层过渡'],
    copyRestrictions: '只可抽象其侘寂气质，不复刻具体陈设和构图。',
    bestFor: '高净值住宅、会所、艺术零售',
  },
  {
    id: 'master-urquiola',
    name: 'Patricia Urquiola',
    era: 'Soft Social',
    principles: ['社交友好', '材质混搭', '色彩有温度'],
    materialBias: ['织物软包', '曲线木作', '彩色石材'],
    lightingRules: ['漫反射主导', '重点照明点题', '灯光服务社交氛围'],
    spatialPatterns: ['柔性分区', '围合型家具组合', '人群停留点明确'],
    copyRestrictions: '仅转译其社交性与材料搭配思路，不直接复制家具组合。',
    bestFor: '咖啡餐饮、办公接待、商业空间',
  },
];

let idCounter = 0;

function createId(prefix: string) {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

function nowLabel() {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

function cloneWorkspace(workspace: WorkspaceProject) {
  return structuredClone(workspace);
}

function withLatency(result: WorkspaceMutation) {
  return new Promise<WorkspaceMutation>((resolve) => {
    window.setTimeout(() => resolve(result), 180);
  });
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatBudgetBand(project: Project) {
  return `${formatMoney(project.budgetRange.min)} - ${formatMoney(project.budgetRange.max)}`;
}

function nextActionsForStatus(status: ProjectStatus) {
  return {
    intake: ['POST /projects/:id/intake/analyze'],
    plan: ['POST /projects/:id/plan/generate', 'POST /projects/:id/plan/:optionId/select'],
    execution: ['POST /projects/:id/execution/start', 'POST /projects/:id/execution/:taskId/run'],
    review: ['POST /projects/:id/review/submit', 'POST /projects/:id/review/:reviewId/decide'],
    delivery: ['GET /projects/:id/deliverables', 'POST /projects/:id/feedback'],
    feedback: ['POST /projects/:id/feedback', 'POST /projects/:id/revisions/generate'],
    revision: ['POST /projects/:id/revisions/generate', 'POST /projects/:id/revisions/:revisionId/apply'],
  }[status];
}

function buildWorkflowSteps(project: Project, version: string): WorkflowStep[] {
  const currentIndex = STAGE_SEQUENCE.indexOf(project.status);
  return STAGE_SEQUENCE.map((key, index) => {
    const meta = STAGE_META[key];
    const status =
      index < currentIndex ? 'done' :
      index === currentIndex ? 'active' :
      index === currentIndex + 1 ? 'ready' :
      'locked';

    return {
      key,
      title: meta.title,
      owner: meta.owner,
      reviewer: meta.reviewer,
      latestInputSource: key === 'intake' ? '客户多模态项目包' : '等待上游产物',
      version,
      reviewStatus: index < currentIndex ? 'approved' : key === project.status ? 'in_review' : 'not_started',
      outputs: [],
      retrospective: meta.retrospective,
      status,
      summary: meta.summary,
    };
  });
}

function updateStep(workspace: WorkspaceProject, key: ProjectStatus, patch: Partial<WorkflowStep>) {
  workspace.workflowSteps = workspace.workflowSteps.map((step) => (
    step.key === key ? { ...step, ...patch } : step
  ));
}

function activateStage(workspace: WorkspaceProject, nextStatus: ProjectStatus) {
  workspace.project.status = nextStatus;
  const nextIndex = STAGE_SEQUENCE.indexOf(nextStatus);
  workspace.workflowSteps = workspace.workflowSteps.map((step) => {
    const index = STAGE_SEQUENCE.indexOf(step.key);
    const status =
      index < nextIndex ? (step.reviewStatus === 'changes_requested' ? 'changes_requested' : 'done') :
      index === nextIndex ? 'active' :
      index === nextIndex + 1 ? 'ready' :
      'locked';

    return {
      ...step,
      status,
      reviewStatus:
        index < nextIndex ? (step.reviewStatus === 'changes_requested' ? 'changes_requested' : 'approved') :
        index === nextIndex ? (step.reviewStatus === 'approved' ? 'approved' : 'in_review') :
        step.reviewStatus,
      version: workspace.version,
    };
  });
}

function appendActivity(workspace: WorkspaceProject, item: Omit<ActivityItem, 'id' | 'time'>) {
  workspace.activityFeed.unshift({
    id: createId('activity'),
    time: nowLabel(),
    ...item,
  });
}

function appendJournal(workspace: WorkspaceProject, response: ActionResponse) {
  workspace.apiJournal.unshift(response);
}

function createResponse(workspace: WorkspaceProject, endpoint: string, method: 'POST' | 'GET', message: string, requiresHumanReview = false): ActionResponse {
  return {
    endpoint,
    method,
    projectStatus: workspace.project.status,
    version: workspace.version,
    nextActions: nextActionsForStatus(workspace.project.status),
    requiresHumanReview,
    message,
  };
}

function buildPlanArtifacts(project: Project, masterPresetId?: string) {
  const preset = masterPresetId ? MASTER_PRESETS.find((item) => item.id === masterPresetId) : undefined;
  const baseKeywords =
    project.projectType === 'commercial'
      ? ['品牌记忆点', '停留动线', '客群转化']
      : ['家庭动线', '强收纳', '情绪氛围'];

  const titles = project.projectType === 'commercial'
    ? ['旗舰感门店', '社交停留型', '高效转化型']
    : ['克制原木型', '侘寂肌理型', '轻奢社交型'];

  const palettes = [
    ['#EAE1D3', '#C8AD8D', '#5D5A53'],
    ['#E9E4DB', '#AFA18F', '#4A4640'],
    ['#F2ECE1', '#B8916C', '#30403C'],
  ];

  const narratives = [
    '用更稳的秩序感建立第一印象，适合做签单和品牌表达。',
    '强调材质层次与停留体验，适合需要情绪价值的客户沟通。',
    '把预算、功能和辨识度放在同一条线上，适合快速进入执行。',
  ];

  const prosLibrary = [
    ['客户易理解', '首轮签单效率高', '预算表现稳定'],
    ['空间记忆点强', '材质故事完整', '更适合视频预览'],
    ['落地风险低', '执行速度快', '适合多空间联动'],
  ];

  const tradeoffLibrary = [
    ['视觉惊喜度偏克制', '更依赖细节质感'],
    ['对材质施工要求更高', '预算浮动更敏感'],
    ['表达较理性', '需要优秀叙事来放大价值感'],
  ];

  const styleDirections: StyleDirection[] = titles.map((title, index) => ({
    id: createId('style'),
    projectId: project.id,
    title: preset ? `${preset.name} 启发 · ${title}` : title,
    keywords: [...baseKeywords, ...(preset?.principles.slice(0, 2) ?? [])],
    palette: palettes[index],
    materials: preset?.materialBias ?? ['白橡木', '洞石', '肌理涂料'],
    spatialRules: preset?.spatialPatterns ?? ['界面简洁', '动线清晰', '收口克制'],
    budgetFit: index === 1 ? '偏高但表现力强' : index === 2 ? '预算友好，执行稳' : '预算与气质平衡',
    masterPresetId,
    status: 'draft',
  }));

  const planOptions: PlanOption[] = styleDirections.map((direction, index) => ({
    id: createId('plan-option'),
    projectId: project.id,
    styleDirectionId: direction.id,
    title: direction.title,
    previewImages: [
      `主空间气质板 ${index + 1}`,
      `${project.scope === 'mixed' ? '室外联动' : '重点空间'} 预览`,
      '材质与灯光小样',
    ],
    previewImageUrl: undefined,
    previewVideo: index === 0 ? '10s 动线 teaser' : undefined,
    previewVideoUrl: undefined,
    narrative: `${narratives[index]} ${preset ? `系统已注入 ${preset.name} 的理念约束。` : '当前未启用大师模式。'}`,
    pros: prosLibrary[index],
    tradeoffs: tradeoffLibrary[index],
    estimatedBudgetBand: formatBudgetBand(project),
  }));

  return { styleDirections, planOptions };
}

function buildModelPolicy(projectId: string): ModelPolicy {
  const routes: ModelAssignment[] = [
    {
      id: createId('route'),
      title: '项目总控与风险推理',
      modality: 'text',
      primaryModel: 'GPT-5.2',
      fallbackModel: 'DeepSeek-V3.2',
      qualityTier: 'final',
      costTier: 'premium',
      timeoutMs: 32000,
      outputFormat: '结构化任务卡 + 风险摘要',
      approvalRequired: true,
    },
    {
      id: createId('route'),
      title: '客户方案叙事',
      modality: 'text',
      primaryModel: 'Claude-Sonnet-4.6',
      fallbackModel: 'GPT-5.2',
      qualityTier: 'review',
      costTier: 'balanced',
      timeoutMs: 24000,
      outputFormat: '客户可读长文 + 话术摘要',
      approvalRequired: true,
    },
    {
      id: createId('route'),
      title: '结构化抽取与反馈归类',
      modality: 'text',
      primaryModel: 'DeepSeek-V3.2',
      fallbackModel: 'GPT-5.2',
      qualityTier: 'draft',
      costTier: 'cost_guarded',
      timeoutMs: 12000,
      outputFormat: '标签 + 要点列表',
      approvalRequired: false,
    },
    {
      id: createId('route'),
      title: '风格小样与快稿',
      modality: 'image',
      primaryModel: 'gemini-3.1-flash-image-preview',
      fallbackModel: 'gemini-3-pro-image-preview',
      qualityTier: 'draft',
      costTier: 'balanced',
      timeoutMs: 30000,
      outputFormat: '三宫格风格草案',
      approvalRequired: false,
    },
    {
      id: createId('route'),
      title: '客户交付级渲染',
      modality: 'image',
      primaryModel: 'gemini-3-pro-image-preview',
      fallbackModel: 'gemini-3.1-flash-image-preview',
      qualityTier: 'final',
      costTier: 'premium',
      timeoutMs: 45000,
      outputFormat: '高质关键空间渲染',
      approvalRequired: true,
    },
    {
      id: createId('route'),
      title: '视频化预览',
      modality: 'video',
      primaryModel: 'veo3.1-4k',
      fallbackModel: 'veo_3_1-fast-4K',
      qualityTier: 'final',
      costTier: 'premium',
      timeoutMs: 60000,
      outputFormat: '客户交付版视频 preview',
      approvalRequired: true,
    },
  ];

  return {
    id: createId('policy'),
    projectId,
    qualityTier: 'final',
    costTier: 'balanced',
    routes,
  };
}

function buildDeliverables(project: Project, version: string, styleTitle: string): DeliverableAsset[] {
  return [
    {
      id: createId('deliverable'),
      projectId: project.id,
      kind: 'layout',
      title: '空间方案总览',
      summary: `围绕「${styleTitle}」输出室内${project.scope !== 'indoor' ? '与常见室外' : ''}空间关系和重点节点。`,
      version,
      reviewStatus: 'draft',
      clientVisible: false,
      previewUrl: undefined,
      previewMimeType: undefined,
    },
    {
      id: createId('deliverable'),
      projectId: project.id,
      kind: 'moodboard',
      title: '材质与风格板',
      summary: '用于客户确认气质、材质比例和色彩倾向。',
      version,
      reviewStatus: 'draft',
      clientVisible: false,
      previewUrl: undefined,
      previewMimeType: undefined,
    },
    {
      id: createId('deliverable'),
      projectId: project.id,
      kind: 'render',
      title: '关键空间渲染',
      summary: '包含主空间和高关注节点的交付级静帧渲染。',
      version,
      reviewStatus: 'draft',
      clientVisible: false,
      previewUrl: undefined,
      previewMimeType: undefined,
    },
    {
      id: createId('deliverable'),
      projectId: project.id,
      kind: 'video',
      title: '视频化预览',
      summary: '用镜头动线讲清空间节奏和品牌/居住体验。',
      version,
      reviewStatus: 'draft',
      clientVisible: false,
      previewUrl: undefined,
      previewMimeType: undefined,
    },
    {
      id: createId('deliverable'),
      projectId: project.id,
      kind: 'budget',
      title: '预算与轻量 BOM',
      summary: '覆盖预算区间、重点材料和可能的成本波动来源。',
      version,
      reviewStatus: 'draft',
      clientVisible: false,
      previewUrl: undefined,
      previewMimeType: undefined,
    },
    {
      id: createId('deliverable'),
      projectId: project.id,
      kind: 'report',
      title: '风险与修改记录',
      summary: '说明合规关注点、版本差异和下一步建议。',
      version,
      reviewStatus: 'draft',
      clientVisible: false,
      previewUrl: undefined,
      previewMimeType: undefined,
    },
  ];
}

function buildExecutionPlan(project: Project, approvedStyleDirectionId: string): ExecutionPlan {
  const tasks: ExecutionTask[] = [
    {
      id: createId('task'),
      key: 'layout',
      title: '空间规划',
      owner: '空间规划负责人',
      latestInputSource: '已确认风格方向 + 平面图',
      status: 'pending',
      reviewStatus: 'not_started',
      summary: '梳理主空间、次空间、动线和强收纳策略。',
      outputAssetIds: [],
    },
    {
      id: createId('task'),
      key: 'outdoor',
      title: '室外联动方案',
      owner: '场景联动负责人',
      latestInputSource: '户外照片/视频 + 入口动线',
      status: project.scope === 'indoor' ? 'blocked' : 'pending',
      reviewStatus: 'not_started',
      summary: '处理庭院、露台、阳台、门头等常见室外场景。',
      outputAssetIds: [],
      rollbackReason: project.scope === 'indoor' ? '当前项目仅室内，不启用室外板块。' : undefined,
    },
    {
      id: createId('task'),
      key: 'render',
      title: '交付级渲染',
      owner: '材质渲染负责人',
      latestInputSource: '批准的 style direction',
      status: 'pending',
      reviewStatus: 'not_started',
      summary: '输出用于签单和客户交付的关键静帧。',
      outputAssetIds: [],
    },
    {
      id: createId('task'),
      key: 'video',
      title: '视频化预览',
      owner: '动态叙事负责人',
      latestInputSource: '渲染草案 + 空间动线',
      status: 'pending',
      reviewStatus: 'not_started',
      summary: '用短视频讲清空间体验与视觉重心。',
      outputAssetIds: [],
    },
    {
      id: createId('task'),
      key: 'budget',
      title: '预算与 BOM',
      owner: '供应链造价负责人',
      latestInputSource: '材料清单 + 预算红线',
      status: 'pending',
      reviewStatus: 'not_started',
      summary: '给出预算区间、替代策略和交付风险提示。',
      outputAssetIds: [],
    },
    {
      id: createId('task'),
      key: 'compliance',
      title: '风险与合规审阅',
      owner: '工程合规负责人',
      latestInputSource: '空间方案 + 材料方向',
      status: 'pending',
      reviewStatus: 'not_started',
      summary: '检查入口、尺度、消防、材料和现场可实施性。',
      outputAssetIds: [],
    },
  ];

  return {
    id: createId('execution'),
    projectId: project.id,
    approvedStyleDirectionId,
    tasks,
    zones: project.scope === 'mixed' ? ['indoor', 'outdoor'] : [project.scope],
    deliverables: [],
    modelPolicy: buildModelPolicy(project.id),
    reviewState: 'not_started',
  };
}

function enrichAsset(seed: ProjectSeed['assets'][number], projectId: string): ProjectAsset {
  return {
    id: createId('asset'),
    projectId,
    kind: seed.kind,
    zoneTag: seed.zoneTag,
    title: seed.title,
    fileMeta: {
      name: `${seed.title}.mock`,
      sizeLabel: seed.kind === 'video' ? '118 MB' : seed.kind === 'photo' ? '9 MB' : '4 MB',
      source: seed.source,
    },
    parsedSummary:
      seed.kind === 'floorplan' || seed.kind === 'siteplan'
        ? '已识别主要空间边界、功能区和动线入口。'
        : seed.kind === 'reference'
        ? '已提取风格关键词、材质倾向和色温偏好。'
        : seed.kind === 'video'
        ? '已抽取镜头中的光线、尺度和现场状态信息。'
        : '已抽取视角、材质和高风险点线索。',
  };
}

function buildSeedWorkspace(seed: ProjectSeed): WorkspaceProject {
  const project: Project = {
    id: createId('project'),
    name: seed.name,
    projectType: seed.projectType,
    scope: seed.scope,
    status: seed.status,
    budgetRange: {
      min: seed.budget[0],
      max: seed.budget[1],
      currency: 'CNY',
    },
    siteInfo: {
      city: seed.city,
      district: seed.district,
      areaSqm: seed.areaSqm,
      areaLabel: `${seed.areaSqm}m²`,
      siteType: seed.siteType,
      timelineGoal: seed.timelineGoal,
    },
    clientProfile: {
      name: seed.clientName,
      audience: seed.audience,
      priorities: seed.priorities,
      relationship: seed.relationship,
    },
    brief: seed.brief,
  };

  const workspace: WorkspaceProject = {
    project,
    version: 'v1.0',
    masterMode: {
      enabled: Boolean(seed.masterPresetId),
      selectedPresetId: seed.masterPresetId,
    },
    assets: seed.assets.map((item) => enrichAsset(item, project.id)),
    styleDirections: [],
    planOptions: [],
    deliverables: [],
    feedbackItems: [],
    revisionPlans: [],
    reviewDecisions: [],
    workflowSteps: buildWorkflowSteps(project, 'v1.0'),
    apiJournal: [],
    activityFeed: [
      {
        id: createId('activity'),
        label: '项目已入库',
        detail: `客户 ${project.clientProfile.name} 的项目已创建，当前阶段 ${STAGE_META[project.status].title}。`,
        time: nowLabel(),
        tone: 'neutral',
      },
    ],
  };

  updateStep(workspace, 'intake', {
    outputs: workspace.assets.slice(0, 3).map((asset) => asset.title),
    latestInputSource: '客户上传的多模态项目包',
    reviewStatus: project.status === 'intake' ? 'in_review' : 'approved',
  });

  if (seed.status !== 'intake') {
    const planArtifacts = buildPlanArtifacts(project, seed.masterPresetId);
    workspace.styleDirections = planArtifacts.styleDirections;
    workspace.planOptions = planArtifacts.planOptions;
    updateStep(workspace, 'plan', {
      outputs: workspace.planOptions.map((item) => item.title),
      latestInputSource: 'Intake Analyzer + 风格策展引擎',
      reviewStatus: seed.status === 'plan' ? 'in_review' : 'approved',
    });
  }

  if (seed.status === 'execution' || seed.status === 'review' || seed.status === 'delivery' || seed.status === 'feedback' || seed.status === 'revision') {
    const approved = workspace.styleDirections[0];
    if (approved) {
      workspace.approvedStyleDirectionId = approved.id;
      workspace.styleDirections = workspace.styleDirections.map((item, index) => ({
        ...item,
        status: index === 0 ? 'approved' : 'archived',
      }));
      workspace.executionPlan = buildExecutionPlan(project, approved.id);
      workspace.deliverables = buildDeliverables(project, workspace.version, approved.title);
      updateStep(workspace, 'execution', {
        latestInputSource: approved.title,
        outputs: ['空间方案总览', '材质与风格板'],
        reviewStatus: seed.status === 'execution' ? 'in_review' : seed.status === 'review' ? 'in_review' : 'approved',
      });
    }
  }

  if (workspace.executionPlan && (seed.status === 'review' || seed.status === 'delivery' || seed.status === 'feedback' || seed.status === 'revision')) {
    workspace.executionPlan.tasks = workspace.executionPlan.tasks.map((task) => (
      task.status === 'blocked'
        ? task
        : {
            ...task,
            status: 'done',
            reviewStatus: 'approved',
          }
    ));
    workspace.executionPlan.reviewState = seed.status === 'review' ? 'in_review' : 'approved';
    workspace.deliverables = workspace.deliverables.map((item) => ({
      ...item,
      reviewStatus: seed.status === 'review' ? 'internal_review' : 'client_visible',
      clientVisible: seed.status !== 'review',
    }));
    updateStep(workspace, 'review', {
      latestInputSource: '执行工作区已完成',
      outputs: workspace.deliverables.map((item) => item.title),
      reviewStatus: seed.status === 'review' ? 'in_review' : 'approved',
    });
  }

  if (seed.status === 'delivery' || seed.status === 'feedback' || seed.status === 'revision') {
    updateStep(workspace, 'delivery', {
      latestInputSource: '内部复核通过',
      outputs: workspace.deliverables.filter((item) => item.clientVisible).map((item) => item.title),
      reviewStatus: seed.status === 'delivery' ? 'in_review' : 'approved',
    });
  }

  if (seed.status === 'feedback' || seed.status === 'revision') {
    workspace.feedbackItems = [
      {
        id: createId('feedback'),
        projectId: project.id,
        deliverableId: workspace.deliverables[2]?.id ?? createId('fallback'),
        author: 'client',
        anchor: '主客厅渲染图右侧背景墙',
        comment: '希望把石材压低存在感，回到更自然的木质氛围。',
        severity: 'major',
        status: seed.status === 'feedback' ? 'open' : 'planned',
      },
      {
        id: createId('feedback'),
        projectId: project.id,
        deliverableId: workspace.deliverables[3]?.id ?? createId('fallback'),
        author: 'consultant',
        anchor: '视频 preview 第 6 秒',
        comment: '入口镜头建议更早给到主视觉焦点，减少空镜。',
        severity: 'minor',
        status: seed.status === 'feedback' ? 'triaged' : 'planned',
      },
    ];

    updateStep(workspace, 'feedback', {
      latestInputSource: '客户门户批注',
      outputs: workspace.feedbackItems.map((item) => item.anchor),
      reviewStatus: seed.status === 'feedback' ? 'in_review' : 'approved',
    });
  }

  if (seed.status === 'revision') {
    workspace.revisionPlans = [
      {
        id: createId('revision'),
        projectId: project.id,
        sourceFeedbackIds: workspace.feedbackItems.map((item) => item.id),
        changeSummary: '压低石材存在感，增强木质温度，并优化视频开场镜头节奏。',
        affectedDeliverables: ['关键空间渲染', '视频化预览', '材质与风格板'],
        eta: '2 个工作日',
        budgetDelta: 12000,
        status: 'draft',
      },
    ];

    updateStep(workspace, 'revision', {
      latestInputSource: '顾问整理后的修改需求',
      outputs: workspace.revisionPlans.map((item) => item.changeSummary),
      reviewStatus: 'in_review',
    });
  }

  return workspace;
}

export function createInitialWorkspaces() {
  return [
    buildSeedWorkspace({
      name: '林女士改善宅全案',
      projectType: 'residential',
      scope: 'mixed',
      status: 'intake',
      budget: [450000, 520000],
      city: '广州',
      district: '天河',
      areaSqm: 128,
      siteType: '旧改住宅',
      clientName: '林女士',
      audience: '三口之家',
      relationship: '售前沟通中',
      priorities: ['原木质感', '预算可控', '强收纳'],
      brief: '客户提供平面图、现场视频和参考图，希望室内与露台一起升级，先做 3 套风格小样，再进入深化执行。',
      timelineGoal: '14 天内完成售前方案确认',
      assets: [
        { kind: 'floorplan', zoneTag: 'indoor', title: '室内平面图', source: '客户微信群' },
        { kind: 'photo', zoneTag: 'indoor', title: '现场照片组', source: '设计顾问拍摄' },
        { kind: 'video', zoneTag: 'mixed', title: '现场走查视频', source: '客户手机拍摄' },
        { kind: 'reference', zoneTag: 'mixed', title: '风格参考图', source: '小红书收藏夹' },
        { kind: 'siteplan', zoneTag: 'outdoor', title: '露台尺寸草图', source: '物业 CAD 导出' },
      ],
    }),
    buildSeedWorkspace({
      name: 'Mofang 品牌体验店',
      projectType: 'commercial',
      scope: 'mixed',
      status: 'review',
      budget: [780000, 920000],
      city: '上海',
      district: '静安',
      areaSqm: 180,
      siteType: '品牌零售',
      clientName: 'Mofang 团队',
      audience: '新消费品牌门店',
      relationship: '内部复核中',
      priorities: ['品牌记忆点', '动线转化', '门头识别'],
      brief: '门店首店需要室内展示区和入口门头一体化表达，已确认社交停留型方向，当前进入内部复核。',
      timelineGoal: '本周内完成交付版确认',
      masterPresetId: 'master-urquiola',
      assets: [
        { kind: 'floorplan', zoneTag: 'indoor', title: '门店平面图', source: '品牌施工底图' },
        { kind: 'photo', zoneTag: 'outdoor', title: '门头现场照片', source: '市场团队' },
        { kind: 'video', zoneTag: 'mixed', title: '商场动线视频', source: '选址团队' },
        { kind: 'reference', zoneTag: 'mixed', title: '品牌气质参考', source: '品牌手册' },
      ],
    }),
    buildSeedWorkspace({
      name: '观山会客厅优化版',
      projectType: 'commercial',
      scope: 'indoor',
      status: 'feedback',
      budget: [320000, 380000],
      city: '杭州',
      district: '西湖',
      areaSqm: 92,
      siteType: '会客厅',
      clientName: '观山资产',
      audience: '高净值会客接待',
      relationship: '客户已给出修改意见',
      priorities: ['高级感', '安静气质', '接待动线'],
      brief: '第一轮交付已完成，客户对主背景墙材质和视频开场提出调整意见，需要形成 revision plan。',
      timelineGoal: '48 小时内回提修订计划',
      masterPresetId: 'master-pawson',
      assets: [
        { kind: 'floorplan', zoneTag: 'indoor', title: '会客厅 CAD', source: '甲方工程部' },
        { kind: 'photo', zoneTag: 'indoor', title: '软装现场照片', source: '设计师复尺' },
        { kind: 'reference', zoneTag: 'indoor', title: '客户审美参考', source: '客户邮件' },
      ],
    }),
  ];
}

export function createNewWorkspace() {
  return buildSeedWorkspace({
    name: '新建项目',
    projectType: 'residential',
    scope: 'mixed',
    status: 'intake',
    budget: [300000, 360000],
    city: '深圳',
    district: '南山',
    areaSqm: 96,
    siteType: '住宅项目',
    clientName: '待录入客户',
    audience: '待确认',
    relationship: '新线索',
    priorities: ['先补齐需求'],
    brief: '请上传平面图、现场照片/视频和风格参考，系统将自动整理成项目包。',
    timelineGoal: '待确认',
    assets: [
      { kind: 'floorplan', zoneTag: 'indoor', title: '待上传平面图', source: '系统占位' },
      { kind: 'reference', zoneTag: 'mixed', title: '待上传风格参考', source: '系统占位' },
    ],
  });
}

export function patchWorkspaceProject(workspace: WorkspaceProject, patch: Partial<Project>) {
  const next = cloneWorkspace(workspace);
  next.project = { ...next.project, ...patch };
  updateStep(next, 'intake', {
    latestInputSource: '顾问手动更新 intake 信息',
  });
  return next;
}

export function patchWorkspaceBudget(workspace: WorkspaceProject, min: number, max: number) {
  const next = cloneWorkspace(workspace);
  next.project.budgetRange.min = min;
  next.project.budgetRange.max = max;
  return next;
}

export function patchWorkspaceSiteLabel(workspace: WorkspaceProject, areaSqm: number) {
  const next = cloneWorkspace(workspace);
  next.project.siteInfo.areaSqm = areaSqm;
  next.project.siteInfo.areaLabel = `${areaSqm}m²`;
  return next;
}

export function patchMasterMode(workspace: WorkspaceProject, enabled: boolean, presetId?: string) {
  const next = cloneWorkspace(workspace);
  next.masterMode.enabled = enabled;
  next.masterMode.selectedPresetId = enabled ? presetId : undefined;
  return next;
}

export function appendAsset(workspace: WorkspaceProject, kind: ProjectAsset['kind'], zoneTag: ProjectAsset['zoneTag']) {
  const next = cloneWorkspace(workspace);
  next.assets.push({
    id: createId('asset'),
    projectId: next.project.id,
    kind,
    zoneTag,
    title:
      kind === 'floorplan' ? '新增平面图' :
      kind === 'siteplan' ? '新增室外图纸' :
      kind === 'photo' ? '新增现场照片' :
      kind === 'video' ? '新增现场视频' :
      kind === 'reference' ? '新增风格参考' :
      '新增补充文档',
    fileMeta: {
      name: `${kind}-${next.assets.length + 1}.mock`,
      sizeLabel: kind === 'video' ? '126 MB' : '8 MB',
      source: '前端 mock 上传',
    },
    parsedSummary:
      kind === 'reference'
        ? '待解析风格关键词与材质偏好。'
        : kind === 'video'
        ? '待抽取镜头和空间状态信息。'
        : '待系统自动解析。',
  });
  updateStep(next, 'intake', {
    outputs: next.assets.slice(-4).map((asset) => asset.title),
    latestInputSource: '顾问追加上传资料',
  });
  return next;
}

export async function analyzeIntake(workspace: WorkspaceProject) {
  const next = cloneWorkspace(workspace);
  const hasPlan = next.assets.some((asset) => asset.kind === 'floorplan' || asset.kind === 'siteplan');
  const hasScene = next.assets.some((asset) => asset.kind === 'photo' || asset.kind === 'video');
  const hasReference = next.assets.some((asset) => asset.kind === 'reference');

  if (!hasPlan || !hasScene || !hasReference) {
    const response = createResponse(next, `POST /projects/${next.project.id}/intake/analyze`, 'POST', '项目包未达标，至少需要图纸、现场资料和风格参考各一类。');
    appendJournal(next, response);
    appendActivity(next, {
      label: 'Intake 校验未通过',
      detail: '缺少关键输入，系统保留在 Intake 阶段。',
      tone: 'warn',
    });
    return withLatency({ workspace: next, response });
  }

  try {
    const live = await callIntakeAnalyze(next.project.id, {
      project: next.project,
      assets: next.assets,
    });
    next.assets = next.assets.map((asset) => {
      const summary = live.data.assetSummaries.find((item) => item.assetId === asset.id);
      return summary ? { ...asset, parsedSummary: summary.parsedSummary } : asset;
    });
    next.project.brief = `${next.project.brief}\n\nIntake 摘要：${live.data.summary}`;
    updateStep(next, 'plan', {
      summary: `${live.data.summary} 风险重点：${live.data.risks.slice(0, 2).join('；')}`,
    });
    appendActivity(next, {
      label: '真实 Intake 分析完成',
      detail: `已通过 ${live.data.provider} 更新项目摘要与资产解析。`,
      tone: 'good',
    });
  } catch {
    appendActivity(next, {
      label: 'Intake 使用本地 fallback',
      detail: '未连通真实模型接口，当前继续使用本地规则推进阶段流转。',
      tone: 'warn',
    });
  }

  activateStage(next, 'plan');
  updateStep(next, 'intake', {
    latestInputSource: '客户多模态项目包解析完成',
    outputs: next.assets.map((asset) => asset.title),
    reviewStatus: 'approved',
  });
  updateStep(next, 'plan', {
    latestInputSource: 'Intake Analyzer 输出摘要',
    reviewStatus: 'in_review',
    summary: '系统已抽取预算、空间类型、审美偏好和高风险点，等待生成风格小样。',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/intake/analyze`, 'POST', '项目包解析完成，已进入 Plan Studio。');
  appendJournal(next, response);
  appendActivity(next, {
    label: 'Intake 已完成',
    detail: '结构化摘要已生成，项目进入售前风格对齐阶段。',
    tone: 'good',
  });
  return withLatency({ workspace: next, response });
}

export async function generatePlan(workspace: WorkspaceProject) {
  const next = cloneWorkspace(workspace);
  const presetId = next.masterMode.enabled ? next.masterMode.selectedPresetId : undefined;
  try {
    const live = await callPlanGenerate(next.project.id, { workspace: next });
    next.styleDirections = live.data.styleDirections.map((item) => ({
      id: createId('style'),
      projectId: next.project.id,
      status: 'draft',
      ...item,
    }));
    next.planOptions = live.data.planOptions.map((item, index) => ({
      id: createId('plan-option'),
      projectId: next.project.id,
      styleDirectionId: next.styleDirections[index]?.id ?? createId('style-link'),
      ...item,
    }));
    appendActivity(next, {
      label: '真实 Plan 生成完成',
      detail: `风格小样已通过 ${live.data.provider} 生成。`,
      tone: 'good',
    });
  } catch {
    const artifacts = buildPlanArtifacts(next.project, presetId);
    next.styleDirections = artifacts.styleDirections;
    next.planOptions = artifacts.planOptions;
    appendActivity(next, {
      label: 'Plan 使用本地 fallback',
      detail: '真实接口未返回结果，当前使用本地风格小样作为兜底。',
      tone: 'warn',
    });
  }

  activateStage(next, 'plan');
  updateStep(next, 'plan', {
    latestInputSource: presetId ? `MasterPreset ${presetId}` : '标准风格策展引擎',
    outputs: next.planOptions.map((item) => item.title),
    reviewStatus: 'in_review',
    summary: '已生成 3 套可沟通的售前风格小样，等待确认方案基线。',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/plan/generate`, 'POST', '已生成 3 套风格小样，可进入客户确认。');
  appendJournal(next, response);
  appendActivity(next, {
    label: 'Plan 小样生成',
    detail: `当前输出 ${next.planOptions.length} 套候选方向${presetId ? '，并已注入大师理念约束。' : '。'}`,
    tone: 'good',
  });
  return withLatency({ workspace: next, response });
}

export async function selectPlanOption(workspace: WorkspaceProject, optionId: string) {
  const next = cloneWorkspace(workspace);
  const option = next.planOptions.find((item) => item.id === optionId);

  if (!option) {
    const response = createResponse(next, `POST /projects/${next.project.id}/plan/${optionId}/select`, 'POST', '未找到待确认的风格方案。');
    appendJournal(next, response);
    return withLatency({ workspace: next, response });
  }

  next.approvedStyleDirectionId = option.styleDirectionId;
  next.styleDirections = next.styleDirections.map((item) => ({
    ...item,
    status: item.id === option.styleDirectionId ? 'approved' : 'archived',
  }));
  activateStage(next, 'execution');
  updateStep(next, 'plan', {
    latestInputSource: '客户确认 + 顾问归档',
    outputs: [option.title, ...option.previewImages],
    reviewStatus: 'approved',
  });
  updateStep(next, 'execution', {
    latestInputSource: option.title,
    reviewStatus: 'in_review',
    summary: '已锁定批准的 style direction，可正式启动多板块执行。',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/plan/${optionId}/select`, 'POST', `已确认「${option.title}」，执行工作区已解锁。`);
  appendJournal(next, response);
  appendActivity(next, {
    label: '风格基线已确认',
    detail: `客户确认 ${option.title}，后续所有执行都将围绕该方向展开。`,
    tone: 'good',
  });
  return withLatency({ workspace: next, response });
}

export async function startExecution(workspace: WorkspaceProject) {
  const next = cloneWorkspace(workspace);
  const approvedStyle = next.styleDirections.find((item) => item.id === next.approvedStyleDirectionId);

  if (!approvedStyle) {
    const response = createResponse(next, `POST /projects/${next.project.id}/execution/start`, 'POST', '请先在 Plan Studio 确认一个风格方向。');
    appendJournal(next, response);
    appendActivity(next, {
      label: '执行启动失败',
      detail: '还没有已批准的 style direction。',
      tone: 'warn',
    });
    return withLatency({ workspace: next, response });
  }

  next.executionPlan = buildExecutionPlan(next.project, approvedStyle.id);
  next.deliverables = buildDeliverables(next.project, next.version, approvedStyle.title);
  try {
    const live = await callExecutionStart(next.project.id, { workspace: next });
    next.executionPlan.modelPolicy = live.data.modelPolicy;
    updateStep(next, 'execution', {
      summary: live.data.kickoffSummary,
    });
    appendActivity(next, {
      label: '真实 Execution kickoff 完成',
      detail: `执行摘要和模型路由已通过 ${live.data.provider} 刷新。`,
      tone: 'good',
    });
  } catch {
    appendActivity(next, {
      label: 'Execution kickoff 使用本地 fallback',
      detail: '真实执行初始化接口不可用，当前保留本地模型路由策略。',
      tone: 'warn',
    });
  }
  activateStage(next, 'execution');
  updateStep(next, 'execution', {
    latestInputSource: approvedStyle.title,
    outputs: next.deliverables.slice(0, 2).map((item) => item.title),
    reviewStatus: 'in_review',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/execution/start`, 'POST', '执行工作区已启动，系统准备按质量优先路由推进各板块。');
  appendJournal(next, response);
  appendActivity(next, {
    label: 'Execution 已启动',
    detail: '空间规划、渲染、视频、预算与风险审阅已并入同一工作区。',
    tone: 'good',
  });
  return withLatency({ workspace: next, response });
}

export async function runNextExecutionTask(workspace: WorkspaceProject) {
  const next = cloneWorkspace(workspace);

  if (!next.executionPlan) {
    const response = createResponse(next, `POST /projects/${next.project.id}/execution/start`, 'POST', '执行工作区尚未启动。');
    appendJournal(next, response);
    return withLatency({ workspace: next, response });
  }

  const candidate = next.executionPlan.tasks.find((task) => task.status === 'pending');

  if (!candidate) {
    activateStage(next, 'review');
    next.executionPlan.reviewState = 'in_review';
    updateStep(next, 'execution', {
      reviewStatus: 'approved',
      outputs: next.deliverables.map((item) => item.title),
      latestInputSource: '所有执行任务已完成',
    });
    updateStep(next, 'review', {
      latestInputSource: 'Execution Workspace 完整交付包',
      outputs: next.deliverables.map((item) => item.title),
      reviewStatus: 'in_review',
    });

    const response = createResponse(next, `POST /projects/${next.project.id}/review/submit`, 'POST', '全部执行任务已完成，项目已进入内部复核。', true);
    appendJournal(next, response);
    appendActivity(next, {
      label: '执行已完成',
      detail: '关键空间渲染、视频 preview 和预算摘要已准备好复核。',
      tone: 'good',
    });
    return withLatency({ workspace: next, response });
  }

  try {
    const live = await callExecutionRun(next.project.id, candidate.id, {
      workspace: next,
      taskId: candidate.id,
    });
    candidate.summary = live.data.taskSummary;
    candidate.latestInputSource = live.data.latestInputSource;
    next.deliverables = next.deliverables.map((item) => {
      const update = live.data.deliverableUpdates.find((patch) => patch.kind === item.kind);
      return update ? {
        ...item,
        summary: update.summary ?? item.summary,
        previewUrl: update.previewUrl ?? item.previewUrl,
        previewMimeType: update.previewMimeType ?? item.previewMimeType,
      } : item;
    });
    appendActivity(next, {
      label: '真实任务执行完成',
      detail: `${candidate.title} 已通过 ${live.data.provider} 生成结果。`,
      tone: 'good',
    });
  } catch {
    appendActivity(next, {
      label: '任务执行使用本地 fallback',
      detail: `${candidate.title} 未连通真实接口，当前以本地状态推进兜底。`,
      tone: 'warn',
    });
  }

  next.executionPlan.tasks = next.executionPlan.tasks.map((task) => (
    task.id === candidate.id
      ? {
          ...task,
          status: 'done',
          reviewStatus: 'approved',
        }
      : task
  ));

  next.deliverables = next.deliverables.map((item) => ({
    ...item,
    reviewStatus:
      candidate.key === 'layout' && item.kind === 'layout'
        ? 'internal_review'
        : candidate.key === 'render' && item.kind === 'render'
        ? 'internal_review'
        : candidate.key === 'video' && item.kind === 'video'
        ? 'internal_review'
        : candidate.key === 'budget' && item.kind === 'budget'
        ? 'internal_review'
        : candidate.key === 'compliance' && item.kind === 'report'
        ? 'internal_review'
        : item.reviewStatus,
  }));

  updateStep(next, 'execution', {
    latestInputSource: `${candidate.title} 已推进`,
    outputs: next.executionPlan.tasks.filter((task) => task.status === 'done').map((task) => task.title),
    reviewStatus: 'in_review',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/execution/${candidate.id}/run`, 'POST', `${candidate.title} 已完成，系统已更新交付物状态。`);
  appendJournal(next, response);
  appendActivity(next, {
    label: `${candidate.title} 已完成`,
    detail: candidate.summary,
    tone: 'neutral',
  });
  return withLatency({ workspace: next, response });
}

export async function submitReview(workspace: WorkspaceProject) {
  const next = cloneWorkspace(workspace);
  activateStage(next, 'review');

  if (next.executionPlan) {
    next.executionPlan.reviewState = 'in_review';
  }

  updateStep(next, 'review', {
    latestInputSource: '设计师提交复核',
    outputs: next.deliverables.map((item) => item.title),
    reviewStatus: 'in_review',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/review/submit`, 'POST', '已提交内部复核，等待设计师最终决策。', true);
  appendJournal(next, response);
  appendActivity(next, {
    label: '内部复核中',
    detail: '交付经理与设计师正在对结果做最终把关。',
    tone: 'neutral',
  });
  return withLatency({ workspace: next, response });
}

export async function approveReview(workspace: WorkspaceProject) {
  const next = cloneWorkspace(workspace);
  activateStage(next, 'delivery');

  if (next.executionPlan) {
    next.executionPlan.reviewState = 'approved';
  }

  next.deliverables = next.deliverables.map((item) => ({
    ...item,
    reviewStatus: 'client_visible',
    clientVisible: true,
  }));

  next.reviewDecisions.unshift({
    id: createId('decision'),
    targetType: 'deliverable',
    targetId: next.project.id,
    reviewer: '设计师复核',
    decision: 'approved',
    notes: '质量和交付口径均满足对外发布标准。',
  });

  updateStep(next, 'review', {
    latestInputSource: '设计师复核通过',
    outputs: next.deliverables.map((item) => item.title),
    reviewStatus: 'approved',
  });
  updateStep(next, 'delivery', {
    latestInputSource: '交付包已解锁',
    outputs: next.deliverables.map((item) => item.title),
    reviewStatus: 'in_review',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/review/${next.project.id}/decide`, 'POST', '内部复核已通过，客户交付包已解锁。', true);
  appendJournal(next, response);
  appendActivity(next, {
    label: '复核通过',
    detail: '项目进入 Delivery Center，可对外展示统一交付包。',
    tone: 'good',
  });
  return withLatency({ workspace: next, response });
}

export async function requestReviewChanges(workspace: WorkspaceProject) {
  const next = cloneWorkspace(workspace);
  activateStage(next, 'revision');

  if (next.executionPlan) {
    next.executionPlan.reviewState = 'changes_requested';
  }

  next.reviewDecisions.unshift({
    id: createId('decision'),
    targetType: 'deliverable',
    targetId: next.project.id,
    reviewer: '设计师复核',
    decision: 'changes_requested',
    notes: '主视觉材质与视频叙事需要进一步统一，暂不对外交付。',
  });

  updateStep(next, 'review', {
    latestInputSource: '复核打回',
    outputs: ['材质统一性不足', '视频开场叙事需要重排'],
    rollbackReason: '需要在美学一致性与视频叙事上进一步打磨。',
    reviewStatus: 'changes_requested',
    status: 'changes_requested',
  });
  updateStep(next, 'revision', {
    latestInputSource: '内部复核意见',
    outputs: ['等待生成 revision plan'],
    reviewStatus: 'in_review',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/review/${next.project.id}/decide`, 'POST', '复核已打回，项目进入 Revision 阶段。', true);
  appendJournal(next, response);
  appendActivity(next, {
    label: '复核打回',
    detail: '系统保留当前版本，并要求生成新的 revision plan。',
    tone: 'warn',
  });
  return withLatency({ workspace: next, response });
}

export async function fetchDeliverables(workspace: WorkspaceProject) {
  const next = cloneWorkspace(workspace);
  activateStage(next, 'delivery');
  updateStep(next, 'delivery', {
    latestInputSource: '客户交付包刷新',
    outputs: next.deliverables.filter((item) => item.clientVisible).map((item) => item.title),
    reviewStatus: 'in_review',
  });

  const response = createResponse(next, `GET /projects/${next.project.id}/deliverables`, 'GET', '客户交付包已刷新，可继续收集反馈。');
  appendJournal(next, response);
  appendActivity(next, {
    label: '交付包已刷新',
    detail: '当前客户可见版本已经同步到 Delivery Center。',
    tone: 'neutral',
  });
  return withLatency({ workspace: next, response });
}

export async function addFeedback(workspace: WorkspaceProject) {
  const next = cloneWorkspace(workspace);
  activateStage(next, 'feedback');

  const visibleDeliverables = next.deliverables.filter((item) => item.clientVisible);
  const renderAsset = visibleDeliverables.find((item) => item.kind === 'render') ?? visibleDeliverables[0];
  const videoAsset = visibleDeliverables.find((item) => item.kind === 'video') ?? visibleDeliverables[0];

  const existing = next.feedbackItems.length;
  const newItems: FeedbackItem[] = [
    {
      id: createId('feedback'),
      projectId: next.project.id,
      deliverableId: renderAsset?.id ?? createId('fallback'),
      author: 'client',
      anchor: '主视觉渲染图',
      comment: existing === 0 ? '希望客厅主背景更温润，减少石材压迫感。' : '希望入口界面更有欢迎感，品牌记忆点再强一点。',
      severity: 'major',
      status: 'open',
    },
    {
      id: createId('feedback'),
      projectId: next.project.id,
      deliverableId: videoAsset?.id ?? createId('fallback'),
      author: 'consultant',
      anchor: '视频第 3-6 秒',
      comment: '镜头顺序建议先给主场景，再补过渡细节，客户更容易理解价值。',
      severity: 'minor',
      status: 'triaged',
    },
  ];

  next.feedbackItems = [...newItems, ...next.feedbackItems];
  updateStep(next, 'feedback', {
    latestInputSource: '客户门户 + 顾问整理',
    outputs: newItems.map((item) => item.anchor),
    reviewStatus: 'in_review',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/feedback`, 'POST', '已导入客户反馈，可生成新的 revision plan。');
  appendJournal(next, response);
  appendActivity(next, {
    label: '客户反馈已入库',
    detail: `本轮新增 ${newItems.length} 条结构化反馈。`,
    tone: 'good',
  });
  return withLatency({ workspace: next, response });
}

export async function generateRevisionPlan(workspace: WorkspaceProject) {
  const next = cloneWorkspace(workspace);
  const openFeedback = next.feedbackItems.filter((item) => item.status === 'open' || item.status === 'triaged');

  if (openFeedback.length === 0) {
    const response = createResponse(next, `POST /projects/${next.project.id}/revisions/generate`, 'POST', '当前没有待处理反馈，暂不生成修订计划。');
    appendJournal(next, response);
    return withLatency({ workspace: next, response });
  }

  activateStage(next, 'revision');
  let revision: RevisionPlan = {
    id: createId('revision'),
    projectId: next.project.id,
    sourceFeedbackIds: openFeedback.map((item) => item.id),
    changeSummary: '围绕客户反馈重排材质轻重、补强入口表达，并优化视频镜头节奏。',
    affectedDeliverables: ['关键空间渲染', '视频化预览', '材质与风格板'],
    eta: next.project.projectType === 'commercial' ? '3 个工作日' : '2 个工作日',
    budgetDelta: next.project.projectType === 'commercial' ? 18000 : 12000,
    status: 'draft',
  };
  try {
    const live = await callRevisionGenerate(next.project.id, { workspace: next });
    revision = {
      id: createId('revision'),
      projectId: next.project.id,
      sourceFeedbackIds: openFeedback.map((item) => item.id),
      status: 'draft',
      ...live.data.revision,
    };
    appendActivity(next, {
      label: '真实 Revision 规划完成',
      detail: `修订计划已通过 ${live.data.provider} 归并生成。`,
      tone: 'good',
    });
  } catch {
    appendActivity(next, {
      label: 'Revision 使用本地 fallback',
      detail: '真实修订规划接口不可用，当前使用本地 revision plan 兜底。',
      tone: 'warn',
    });
  }
  next.revisionPlans.unshift(revision);
  next.feedbackItems = next.feedbackItems.map((item) => (
    openFeedback.some((feedback) => feedback.id === item.id)
      ? { ...item, status: 'planned' }
      : item
  ));

  updateStep(next, 'revision', {
    latestInputSource: 'Feedback Center 归并后的结构化意见',
    outputs: [revision.changeSummary, ...revision.affectedDeliverables],
    reviewStatus: 'in_review',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/revisions/generate`, 'POST', '已生成 revision plan，可回流执行工作区。');
  appendJournal(next, response);
  appendActivity(next, {
    label: 'Revision Plan 已生成',
    detail: `预计 ${revision.eta} 完成，本轮预算波动 ${formatMoney(revision.budgetDelta)}。`,
    tone: 'good',
  });
  return withLatency({ workspace: next, response });
}

export async function applyRevisionPlan(workspace: WorkspaceProject, revisionId: string) {
  const next = cloneWorkspace(workspace);
  const target = next.revisionPlans.find((item) => item.id === revisionId);

  if (!target) {
    const response = createResponse(next, `POST /projects/${next.project.id}/revisions/${revisionId}/apply`, 'POST', '未找到可应用的 revision plan。');
    appendJournal(next, response);
    return withLatency({ workspace: next, response });
  }

  const currentMinor = Number(next.version.replace('v', '').split('.')[1] ?? '0');
  next.version = `v1.${currentMinor + 1}`;
  target.status = 'applied';
  next.feedbackItems = next.feedbackItems.map((item) => ({ ...item, status: 'resolved' }));

  if (next.executionPlan) {
    next.executionPlan.tasks = next.executionPlan.tasks.map((task) => (
      task.status === 'blocked'
        ? task
        : {
            ...task,
            status: task.key === 'layout' || task.key === 'render' || task.key === 'video' ? 'pending' : 'done',
            reviewStatus: task.key === 'layout' || task.key === 'render' || task.key === 'video' ? 'not_started' : 'approved',
            rollbackReason:
              task.key === 'layout' || task.key === 'render' || task.key === 'video'
                ? '修订计划要求重新生成关键表达。'
                : task.rollbackReason,
          }
    ));
    next.executionPlan.reviewState = 'not_started';
  }

  next.deliverables = next.deliverables.map((item) => ({
    ...item,
    version: next.version,
    reviewStatus: item.kind === 'budget' || item.kind === 'report' ? 'approved' : 'draft',
    clientVisible: false,
  }));

  activateStage(next, 'execution');
  updateStep(next, 'revision', {
    latestInputSource: 'Revision Plan 已回流执行',
    outputs: [target.changeSummary],
    reviewStatus: 'approved',
  });
  updateStep(next, 'execution', {
    latestInputSource: `Revision ${target.id}`,
    outputs: ['等待重新生成布局/渲染/视频'],
    reviewStatus: 'in_review',
    summary: '修订任务已回流执行，系统保留旧版本并开始生成新版本资产。',
  });

  const response = createResponse(next, `POST /projects/${next.project.id}/revisions/${revisionId}/apply`, 'POST', '修订计划已应用，项目回到 Execution Workspace。');
  appendJournal(next, response);
  appendActivity(next, {
    label: 'Revision 已应用',
    detail: `项目版本升级到 ${next.version}，旧版本仍然保留可追溯。`,
    tone: 'good',
  });
  return withLatency({ workspace: next, response });
}
