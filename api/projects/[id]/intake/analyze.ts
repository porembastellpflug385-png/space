import type { ApiEnvelope, IntakeAnalyzeRequest, IntakeAnalyzeResponse } from '../../../../src/api-contract.ts';
import { generateStructuredJson } from '../../../_lib/ai.ts';
import { allowMethods, readBody, sendJson } from '../../../_lib/http.ts';
import { intakePrompt } from '../../../_lib/prompts.ts';

export default async function handler(req: any, res: any) {
  if (!allowMethods(req, res, ['POST'])) return;

  try {
    const body = readBody(req) as IntakeAnalyzeRequest;
    const prompt = intakePrompt(body.project, body.assets);

    const schema = {
      type: 'object',
      additionalProperties: false,
      properties: {
        summary: { type: 'string' },
        risks: { type: 'array', items: { type: 'string' } },
        nextActions: { type: 'array', items: { type: 'string' } },
        assetSummaries: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              assetId: { type: 'string' },
              parsedSummary: { type: 'string' },
            },
            required: ['assetId', 'parsedSummary'],
          },
        },
      },
      required: ['summary', 'risks', 'nextActions', 'assetSummaries'],
    };

    const result = await generateStructuredJson<{
      summary: string;
      risks: string[];
      nextActions: string[];
      assetSummaries: Array<{ assetId: string; parsedSummary: string }>;
    }>({
      system: '你是空间设计售前 intake 分析引擎，擅长从多模态项目包中提取结构化信息。',
      prompt,
      schemaName: 'intake_analysis',
      schema,
      preferred: ['deepseek', 'openai', 'anthropic'],
    });

    const payload: ApiEnvelope<IntakeAnalyzeResponse> = {
      ok: true,
      message: `项目包解析完成，使用 ${result.provider} 生成结构化摘要。`,
      data: {
        ...result.data,
        provider: result.provider,
      },
    };

    sendJson(res, 200, payload);
  } catch (error) {
    sendJson(res, 500, {
      ok: false,
      message: error instanceof Error ? error.message : 'Failed to analyze intake.',
      data: null,
    });
  }
}
