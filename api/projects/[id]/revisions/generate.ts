import type { ApiEnvelope, RevisionGenerateRequest, RevisionGenerateResponse } from '../../../../src/api-contract.ts';
import { generateStructuredJson } from '../../../_lib/ai.ts';
import { allowMethods, readBody, sendJson } from '../../../_lib/http.ts';
import { revisionPrompt } from '../../../_lib/prompts.ts';

export default async function handler(req: any, res: any) {
  if (!allowMethods(req, res, ['POST'])) return;

  try {
    const body = readBody(req) as RevisionGenerateRequest;
    const prompt = revisionPrompt(body.workspace);

    const schema = {
      type: 'object',
      additionalProperties: false,
      properties: {
        revision: {
          type: 'object',
          additionalProperties: false,
          properties: {
            changeSummary: { type: 'string' },
            affectedDeliverables: { type: 'array', items: { type: 'string' } },
            eta: { type: 'string' },
            budgetDelta: { type: 'number' },
          },
          required: ['changeSummary', 'affectedDeliverables', 'eta', 'budgetDelta'],
        },
      },
      required: ['revision'],
    };

    const result = await generateStructuredJson<{
      revision: {
        changeSummary: string;
        affectedDeliverables: string[];
        eta: string;
        budgetDelta: number;
      };
    }>({
      system: '你是空间设计售后修订规划引擎，请把分散反馈归并成可执行的 revision plan。',
      prompt,
      schemaName: 'revision_plan',
      schema,
      preferred: ['openai', 'deepseek', 'anthropic'],
    });

    const payload: ApiEnvelope<RevisionGenerateResponse> = {
      ok: true,
      message: `已根据反馈生成新的修订计划，主规划模型为 ${result.provider}。`,
      data: {
        revision: result.data.revision,
        provider: result.provider,
      },
    };

    sendJson(res, 200, payload);
  } catch (error) {
    sendJson(res, 500, {
      ok: false,
      message: error instanceof Error ? error.message : 'Failed to generate revision plan.',
      data: null,
    });
  }
}
