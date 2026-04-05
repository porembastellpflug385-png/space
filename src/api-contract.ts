import type {
  DeliverableAsset,
  ModelPolicy,
  PlanOption,
  Project,
  ProjectAsset,
  RevisionPlan,
  StyleDirection,
  WorkspaceProject,
} from './types.ts';

export type ApiEnvelope<T> = {
  ok: boolean;
  message: string;
  data: T;
};

export type IntakeAnalyzeRequest = {
  project: Project;
  assets: ProjectAsset[];
};

export type IntakeAnalyzeResponse = {
  summary: string;
  risks: string[];
  nextActions: string[];
  assetSummaries: Array<{
    assetId: string;
    parsedSummary: string;
  }>;
  provider: string;
};

export type PlanGenerateRequest = {
  workspace: WorkspaceProject;
};

export type PlanGenerateResponse = {
  styleDirections: Array<Omit<StyleDirection, 'id' | 'projectId' | 'status'>>;
  planOptions: Array<Omit<PlanOption, 'id' | 'projectId' | 'styleDirectionId'>>;
  provider: string;
};

export type ExecutionStartRequest = {
  workspace: WorkspaceProject;
};

export type ExecutionStartResponse = {
  kickoffSummary: string;
  modelPolicy: ModelPolicy;
  provider: string;
};

export type ExecutionRunRequest = {
  workspace: WorkspaceProject;
  taskId: string;
};

export type ExecutionRunResponse = {
  taskId: string;
  taskSummary: string;
  latestInputSource: string;
  deliverableUpdates: Array<{
    kind: DeliverableAsset['kind'];
    summary?: string;
    previewUrl?: string;
    previewMimeType?: string;
  }>;
  provider: string;
};

export type RevisionGenerateRequest = {
  workspace: WorkspaceProject;
};

export type RevisionGenerateResponse = {
  revision: Omit<RevisionPlan, 'id' | 'projectId' | 'sourceFeedbackIds' | 'status'>;
  provider: string;
};
