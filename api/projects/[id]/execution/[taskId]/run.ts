import type { ApiEnvelope, ExecutionRunRequest, ExecutionRunResponse } from '../../../../../src/api-contract.ts';
import { generateGeminiImage, generateStructuredJson, generateVideoPreview } from '../../../../_lib/ai.ts';
import { allowMethods, readBody, sendJson } from '../../../../_lib/http.ts';
import { renderImagePrompt, taskPrompt, videoPrompt } from '../../../../_lib/prompts.ts';

export default async function handler(req: any, res: any) {
  if (!allowMethods(req, res, ['POST'])) return;

  try {
    const body = readBody(req) as ExecutionRunRequest;
    const task = body.workspace.executionPlan?.tasks.find((item) => item.id === body.taskId);
    if (!task) {
      sendJson(res, 404, {
        ok: false,
        message: 'Task not found.',
        data: null,
      });
      return;
    }

    const baseSchema = {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskSummary: { type: 'string' },
        latestInputSource: { type: 'string' },
      },
      required: ['taskSummary', 'latestInputSource'],
    };

    const textResult = await generateStructuredJson<{ taskSummary: string; latestInputSource: string }>({
      system: '你是空间设计执行引擎，请输出专业、简洁、面向交付的中文任务结果摘要。',
      prompt: taskPrompt(body.workspace, task),
      schemaName: `execution_${task.key}`,
      schema: baseSchema,
      preferred: ['openai', 'deepseek', 'anthropic'],
    });

    const deliverableUpdates: ExecutionRunResponse['deliverableUpdates'] = [];
    let provider = textResult.provider;

    if (task.key === 'layout' || task.key === 'outdoor') {
      deliverableUpdates.push({
        kind: 'layout',
        summary: textResult.data.taskSummary,
      });
    }

    if (task.key === 'budget') {
      deliverableUpdates.push({
        kind: 'budget',
        summary: textResult.data.taskSummary,
      });
    }

    if (task.key === 'compliance') {
      deliverableUpdates.push({
        kind: 'report',
        summary: textResult.data.taskSummary,
      });
    }

    if (task.key === 'render') {
      const image = await generateGeminiImage(renderImagePrompt(body.workspace, task), true);
      provider = `${provider} + ${image.provider}`;
      deliverableUpdates.push({
        kind: 'render',
        summary: textResult.data.taskSummary,
        previewUrl: image.dataUrl,
        previewMimeType: 'image/png',
      });
      deliverableUpdates.push({
        kind: 'moodboard',
        summary: `本轮渲染已围绕 ${body.workspace.styleDirections.find((item) => item.id === body.workspace.approvedStyleDirectionId)?.title ?? '已批准风格'} 同步更新材质与灯光语言。`,
      });
    }

    if (task.key === 'video') {
      const video = await generateVideoPreview(videoPrompt(body.workspace));
      provider = `${provider} + ${video.provider}`;
      deliverableUpdates.push({
        kind: 'video',
        summary: textResult.data.taskSummary,
        previewUrl: video.previewUrl,
        previewMimeType: video.previewMimeType,
      });
    }

    const payload: ApiEnvelope<ExecutionRunResponse> = {
      ok: true,
      message: `${task.title} 已通过真实模型链路生成结果。`,
      data: {
        taskId: task.id,
        taskSummary: textResult.data.taskSummary,
        latestInputSource: textResult.data.latestInputSource,
        deliverableUpdates,
        provider,
      },
    };

    sendJson(res, 200, payload);
  } catch (error) {
    sendJson(res, 500, {
      ok: false,
      message: error instanceof Error ? error.message : 'Failed to run execution task.',
      data: null,
    });
  }
}
