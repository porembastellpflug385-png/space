import type { ApiEnvelope, ExecutionStartRequest, ExecutionStartResponse } from '../../../../src/api-contract.ts';
import { buildLiveModelPolicy, generateStructuredJson } from '../../../_lib/ai.ts';
import { allowMethods, readBody, sendJson } from '../../../_lib/http.ts';
import { executionKickoffPrompt } from '../../../_lib/prompts.ts';

export default async function handler(req: any, res: any) {
  if (!allowMethods(req, res, ['POST'])) return;

  try {
    const body = readBody(req) as ExecutionStartRequest;
    const prompt = executionKickoffPrompt(body.workspace);

    const schema = {
      type: 'object',
      additionalProperties: false,
      properties: {
        kickoffSummary: { type: 'string' },
      },
      required: ['kickoffSummary'],
    };

    const result = await generateStructuredJson<{ kickoffSummary: string }>({
      system: '你是空间设计项目总控，请生成简洁、专业的中文执行 kickoff 摘要。',
      prompt,
      schemaName: 'execution_kickoff',
      schema,
      preferred: ['openai', 'deepseek', 'anthropic'],
    });

    const payload: ApiEnvelope<ExecutionStartResponse> = {
      ok: true,
      message: `执行工作区已切换到真实模型路由，kickoff 由 ${result.provider} 生成。`,
      data: {
        kickoffSummary: result.data.kickoffSummary,
        modelPolicy: buildLiveModelPolicy(body.workspace.project.id),
        provider: result.provider,
      },
    };

    sendJson(res, 200, payload);
  } catch (error) {
    sendJson(res, 500, {
      ok: false,
      message: error instanceof Error ? error.message : 'Failed to start execution.',
      data: null,
    });
  }
}
