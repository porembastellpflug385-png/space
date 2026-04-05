import type { ApiEnvelope, PlanGenerateRequest, PlanGenerateResponse } from '../../../../src/api-contract.ts';
import { generateGeminiImage, generateStructuredJson, refineNarrative } from '../../../_lib/ai.ts';
import { allowMethods, readBody, sendJson } from '../../../_lib/http.ts';
import { planPrompt } from '../../../_lib/prompts.ts';

export default async function handler(req: any, res: any) {
  if (!allowMethods(req, res, ['POST'])) return;

  try {
    const body = readBody(req) as PlanGenerateRequest;
    const prompt = planPrompt(body.workspace);

    const schema = {
      type: 'object',
      additionalProperties: false,
      properties: {
        options: {
          type: 'array',
          minItems: 3,
          maxItems: 3,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              title: { type: 'string' },
              keywords: { type: 'array', items: { type: 'string' } },
              palette: { type: 'array', items: { type: 'string' } },
              materials: { type: 'array', items: { type: 'string' } },
              spatialRules: { type: 'array', items: { type: 'string' } },
              budgetFit: { type: 'string' },
              narrativeSeed: { type: 'string' },
              pros: { type: 'array', items: { type: 'string' } },
              tradeoffs: { type: 'array', items: { type: 'string' } },
              previewLabels: { type: 'array', items: { type: 'string' } },
              imagePrompt: { type: 'string' },
            },
            required: ['title', 'keywords', 'palette', 'materials', 'spatialRules', 'budgetFit', 'narrativeSeed', 'pros', 'tradeoffs', 'previewLabels', 'imagePrompt'],
          },
        },
      },
      required: ['options'],
    };

    const structured = await generateStructuredJson<{
      options: Array<{
        title: string;
        keywords: string[];
        palette: string[];
        materials: string[];
        spatialRules: string[];
        budgetFit: string;
        narrativeSeed: string;
        pros: string[];
        tradeoffs: string[];
        previewLabels: string[];
        imagePrompt: string;
      }>;
    }>({
      system: '你是高端空间设计的售前方案策展引擎。请输出三套有明显差异、但都可商业沟通的风格方向。',
      prompt,
      schemaName: 'plan_options',
      schema,
      preferred: ['openai', 'deepseek', 'anthropic'],
    });

    const masterName = body.workspace.masterMode.enabled ? body.workspace.masterMode.selectedPresetId : undefined;
    const options = await Promise.all(structured.data.options.slice(0, 3).map(async (option, index) => {
      const narrative = await refineNarrative({
        title: option.title,
        projectBrief: body.workspace.project.brief,
        seed: option.narrativeSeed,
        masterName,
      });

      let previewImageUrl: string | undefined;
      try {
        const image = await generateGeminiImage(option.imagePrompt, false);
        previewImageUrl = image.dataUrl;
      } catch {
        previewImageUrl = undefined;
      }

      return {
        styleDirection: {
          title: option.title,
          keywords: option.keywords,
          palette: option.palette,
          materials: option.materials,
          spatialRules: option.spatialRules,
          budgetFit: option.budgetFit,
          masterPresetId: body.workspace.masterMode.enabled ? body.workspace.masterMode.selectedPresetId : undefined,
        },
        planOption: {
          title: option.title,
          previewImages: option.previewLabels.length > 0 ? option.previewLabels : [`风格小样 ${index + 1}`],
          previewImageUrl,
          previewVideo: index === 0 ? '10s 动线 teaser' : undefined,
          narrative: narrative.text,
          pros: option.pros,
          tradeoffs: option.tradeoffs,
          estimatedBudgetBand: `${body.workspace.project.budgetRange.min} - ${body.workspace.project.budgetRange.max} CNY`,
        },
      };
    }));

    const payload: ApiEnvelope<PlanGenerateResponse> = {
      ok: true,
      message: `已生成 3 套风格小样，主结构来自 ${structured.provider}。`,
      data: {
        styleDirections: options.map((item) => item.styleDirection),
        planOptions: options.map((item) => item.planOption),
        provider: structured.provider,
      },
    };

    sendJson(res, 200, payload);
  } catch (error) {
    sendJson(res, 500, {
      ok: false,
      message: error instanceof Error ? error.message : 'Failed to generate plan options.',
      data: null,
    });
  }
}
