export type ProjectType = 'residential' | 'commercial';
export type ScopeTag = 'indoor' | 'outdoor' | 'mixed';
export type ProjectStatus =
  | 'intake'
  | 'plan'
  | 'execution'
  | 'review'
  | 'delivery'
  | 'feedback'
  | 'revision';
export type WorkflowStageStatus = 'locked' | 'ready' | 'active' | 'done' | 'changes_requested';
export type ReviewStatus = 'not_started' | 'in_review' | 'approved' | 'changes_requested';
export type AssetKind = 'floorplan' | 'siteplan' | 'photo' | 'video' | 'reference' | 'doc';
export type StyleDirectionStatus = 'draft' | 'approved' | 'archived';
export type FeedbackSeverity = 'minor' | 'major' | 'critical';
export type FeedbackStatus = 'open' | 'triaged' | 'planned' | 'resolved';
export type DeliverableKind = 'layout' | 'moodboard' | 'render' | 'video' | 'budget' | 'report';
export type DeliverableReviewStatus = 'draft' | 'internal_review' | 'approved' | 'client_visible';
export type TaskStatus = 'pending' | 'running' | 'done' | 'blocked';
export type ModelQualityTier = 'draft' | 'review' | 'final';
export type ModelCostTier = 'cost_guarded' | 'balanced' | 'premium';
export type ModelModality = 'text' | 'image' | 'video';
export type TextModel = 'DeepSeek-V3.2' | 'Claude-Sonnet-4.6' | 'GPT-5.2';
export type ImageModel = 'gemini-3.1-flash-image-preview' | 'gemini-3-pro-image-preview';
export type VideoModel = 'veo_3_1-fast-4K' | 'veo3.1-4k' | 'grok-video-3-10s';
export type ModelName = TextModel | ImageModel | VideoModel;
export type ProjectFilter = 'all' | ProjectStatus;
export type AssetZone = 'indoor' | 'outdoor' | 'mixed';
export type ReviewDecisionState = 'approved' | 'changes_requested' | 'rejected';

export type BudgetRange = {
  min: number;
  max: number;
  currency: 'CNY';
};

export type SiteInfo = {
  city: string;
  district: string;
  areaSqm: number;
  areaLabel: string;
  siteType: string;
  timelineGoal: string;
};

export type ClientProfile = {
  name: string;
  audience: string;
  priorities: string[];
  relationship: string;
};

export type Project = {
  id: string;
  name: string;
  projectType: ProjectType;
  scope: ScopeTag;
  status: ProjectStatus;
  budgetRange: BudgetRange;
  siteInfo: SiteInfo;
  clientProfile: ClientProfile;
  brief: string;
};

export type ProjectAsset = {
  id: string;
  projectId: string;
  kind: AssetKind;
  zoneTag: AssetZone;
  title: string;
  fileMeta: {
    name: string;
    sizeLabel: string;
    source: string;
  };
  parsedSummary: string;
};

export type StyleDirection = {
  id: string;
  projectId: string;
  title: string;
  keywords: string[];
  palette: string[];
  materials: string[];
  spatialRules: string[];
  budgetFit: string;
  masterPresetId?: string;
  status: StyleDirectionStatus;
};

export type MasterPreset = {
  id: string;
  name: string;
  era: string;
  principles: string[];
  materialBias: string[];
  lightingRules: string[];
  spatialPatterns: string[];
  copyRestrictions: string;
  bestFor: string;
};

export type PlanOption = {
  id: string;
  projectId: string;
  styleDirectionId: string;
  title: string;
  previewImages: string[];
  previewImageUrl?: string;
  previewVideo?: string;
  previewVideoUrl?: string;
  narrative: string;
  pros: string[];
  tradeoffs: string[];
  estimatedBudgetBand: string;
};

export type ModelAssignment = {
  id: string;
  title: string;
  modality: ModelModality;
  primaryModel: ModelName;
  fallbackModel?: ModelName;
  qualityTier: ModelQualityTier;
  costTier: ModelCostTier;
  timeoutMs: number;
  outputFormat: string;
  approvalRequired: boolean;
};

export type ModelPolicy = {
  id: string;
  projectId: string;
  qualityTier: ModelQualityTier;
  costTier: ModelCostTier;
  routes: ModelAssignment[];
};

export type ExecutionTask = {
  id: string;
  key: 'layout' | 'outdoor' | 'render' | 'video' | 'budget' | 'compliance';
  title: string;
  owner: string;
  latestInputSource: string;
  status: TaskStatus;
  reviewStatus: ReviewStatus;
  summary: string;
  outputAssetIds: string[];
  rollbackReason?: string;
};

export type ExecutionPlan = {
  id: string;
  projectId: string;
  approvedStyleDirectionId: string;
  tasks: ExecutionTask[];
  zones: string[];
  deliverables: string[];
  modelPolicy: ModelPolicy;
  reviewState: ReviewStatus;
};

export type DeliverableAsset = {
  id: string;
  projectId: string;
  kind: DeliverableKind;
  title: string;
  summary: string;
  version: string;
  reviewStatus: DeliverableReviewStatus;
  clientVisible: boolean;
  previewUrl?: string;
  previewMimeType?: string;
};

export type FeedbackItem = {
  id: string;
  projectId: string;
  deliverableId: string;
  author: 'client' | 'consultant' | 'designer';
  anchor: string;
  comment: string;
  severity: FeedbackSeverity;
  status: FeedbackStatus;
};

export type RevisionPlan = {
  id: string;
  projectId: string;
  sourceFeedbackIds: string[];
  changeSummary: string;
  affectedDeliverables: string[];
  eta: string;
  budgetDelta: number;
  status: 'draft' | 'approved' | 'applied';
};

export type ReviewDecision = {
  id: string;
  targetType: 'plan' | 'deliverable' | 'revision';
  targetId: string;
  reviewer: string;
  decision: ReviewDecisionState;
  notes: string;
};

export type WorkflowStep = {
  key: ProjectStatus;
  title: string;
  owner: string;
  reviewer: string;
  latestInputSource: string;
  version: string;
  reviewStatus: ReviewStatus;
  outputs: string[];
  rollbackReason?: string;
  retrospective: string;
  status: WorkflowStageStatus;
  summary: string;
};

export type ActionResponse = {
  method: 'POST' | 'GET';
  endpoint: string;
  projectStatus: ProjectStatus;
  version: string;
  nextActions: string[];
  requiresHumanReview: boolean;
  message: string;
};

export type ActivityItem = {
  id: string;
  label: string;
  detail: string;
  time: string;
  tone: 'neutral' | 'good' | 'warn';
};

export type MasterModeState = {
  enabled: boolean;
  selectedPresetId?: string;
};

export type WorkspaceProject = {
  project: Project;
  version: string;
  masterMode: MasterModeState;
  assets: ProjectAsset[];
  styleDirections: StyleDirection[];
  planOptions: PlanOption[];
  approvedStyleDirectionId?: string;
  executionPlan?: ExecutionPlan;
  deliverables: DeliverableAsset[];
  feedbackItems: FeedbackItem[];
  revisionPlans: RevisionPlan[];
  reviewDecisions: ReviewDecision[];
  workflowSteps: WorkflowStep[];
  apiJournal: ActionResponse[];
  activityFeed: ActivityItem[];
};
