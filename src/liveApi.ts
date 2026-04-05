import type {
  ApiEnvelope,
  ExecutionRunRequest,
  ExecutionRunResponse,
  ExecutionStartRequest,
  ExecutionStartResponse,
  IntakeAnalyzeRequest,
  IntakeAnalyzeResponse,
  PlanGenerateRequest,
  PlanGenerateResponse,
  RevisionGenerateRequest,
  RevisionGenerateResponse,
} from './api-contract.ts';

async function readEnvelope<T>(response: Response): Promise<ApiEnvelope<T>> {
  const json = await response.json() as ApiEnvelope<T>;
  if (!response.ok || !json.ok) {
    throw new Error(json.message || `HTTP ${response.status}`);
  }
  return json;
}

async function postJson<TRequest, TResponse>(url: string, body: TRequest) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  return readEnvelope<TResponse>(response);
}

export function callIntakeAnalyze(projectId: string, body: IntakeAnalyzeRequest) {
  return postJson<IntakeAnalyzeRequest, IntakeAnalyzeResponse>(`/api/projects/${projectId}/intake/analyze`, body);
}

export function callPlanGenerate(projectId: string, body: PlanGenerateRequest) {
  return postJson<PlanGenerateRequest, PlanGenerateResponse>(`/api/projects/${projectId}/plan/generate`, body);
}

export function callExecutionStart(projectId: string, body: ExecutionStartRequest) {
  return postJson<ExecutionStartRequest, ExecutionStartResponse>(`/api/projects/${projectId}/execution/start`, body);
}

export function callExecutionRun(projectId: string, taskId: string, body: ExecutionRunRequest) {
  return postJson<ExecutionRunRequest, ExecutionRunResponse>(`/api/projects/${projectId}/execution/${taskId}/run`, body);
}

export function callRevisionGenerate(projectId: string, body: RevisionGenerateRequest) {
  return postJson<RevisionGenerateRequest, RevisionGenerateResponse>(`/api/projects/${projectId}/revisions/generate`, body);
}
