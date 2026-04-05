import { GoogleGenAI } from '@google/genai';
import type { ModelPolicy } from '../../src/types.ts';

type JsonSchema = Record<string, unknown>;

type ChatJsonInput = {
  system: string;
  prompt: string;
  schemaName: string;
  schema: JsonSchema;
  preferred: Array<'openai' | 'deepseek' | 'anthropic'>;
};

type TextResult<T> = {
  data: T;
  provider: string;
};

function readEnv(name: string) {
  return process.env[name]?.trim();
}

function toJsonString(schemaName: string, schema: JsonSchema) {
  return JSON.stringify({
    name: schemaName,
    schema,
    strict: true,
  });
}

function extractJsonObject(raw: string) {
  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first < 0 || last < 0 || last <= first) {
    throw new Error('No JSON object found in model response.');
  }
  return JSON.parse(raw.slice(first, last + 1));
}

async function fetchJson(url: string, init: RequestInit) {
  const response = await fetch(url, init);
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${text}`);
  }

  return text ? JSON.parse(text) : {};
}

async function callOpenAIJson<T>(input: Omit<ChatJsonInput, 'preferred'>): Promise<TextResult<T>> {
  const apiKey = readEnv('OPENAI_API_KEY');
  if (!apiKey) throw new Error('OPENAI_API_KEY is missing.');

  const model = readEnv('OPENAI_TEXT_MODEL') || 'gpt-5.2';
  const payload = {
    model,
    messages: [
      { role: 'system', content: input.system },
      { role: 'user', content: input.prompt },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: JSON.parse(toJsonString(input.schemaName, input.schema)),
    },
  };

  const json = await fetchJson('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error('OpenAI returned no message content.');

  return {
    data: JSON.parse(content) as T,
    provider: `OpenAI/${model}`,
  };
}

async function callDeepSeekJson<T>(input: Omit<ChatJsonInput, 'preferred'>): Promise<TextResult<T>> {
  const apiKey = readEnv('DEEPSEEK_API_KEY');
  if (!apiKey) throw new Error('DEEPSEEK_API_KEY is missing.');

  const model = readEnv('DEEPSEEK_TEXT_MODEL') || 'deepseek-chat';
  const payload = {
    model,
    messages: [
      { role: 'system', content: `${input.system}\n只返回 JSON 对象，不要输出任何解释。` },
      { role: 'user', content: `${input.prompt}\n\n输出必须满足这个 JSON Schema：${JSON.stringify(input.schema)}` },
    ],
    response_format: { type: 'json_object' },
  };

  const json = await fetchJson('https://api.deepseek.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error('DeepSeek returned no message content.');

  return {
    data: JSON.parse(content) as T,
    provider: `DeepSeek/${model}`,
  };
}

async function callAnthropicJson<T>(input: Omit<ChatJsonInput, 'preferred'>): Promise<TextResult<T>> {
  const apiKey = readEnv('ANTHROPIC_API_KEY');
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is missing.');

  const model = readEnv('ANTHROPIC_TEXT_MODEL') || 'claude-sonnet-4-20250514';
  const payload = {
    model,
    max_tokens: 1600,
    system: `${input.system}\n你必须只输出一个 JSON 对象，不能带 markdown。`,
    messages: [
      {
        role: 'user',
        content: `${input.prompt}\n\n输出必须满足这个 JSON Schema：${JSON.stringify(input.schema)}`,
      },
    ],
  };

  const json = await fetchJson('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(payload),
  });

  const content = json.content?.[0]?.text;
  if (!content) throw new Error('Anthropic returned no text content.');

  return {
    data: extractJsonObject(content) as T,
    provider: `Anthropic/${model}`,
  };
}

export async function generateStructuredJson<T>(input: ChatJsonInput): Promise<TextResult<T>> {
  const attempts = input.preferred;
  let lastError: Error | undefined;

  for (const provider of attempts) {
    try {
      if (provider === 'openai') return await callOpenAIJson<T>(input);
      if (provider === 'deepseek') return await callDeepSeekJson<T>(input);
      return await callAnthropicJson<T>(input);
    } catch (error) {
      lastError = error as Error;
    }
  }

  throw lastError ?? new Error('No text model provider available.');
}

export async function refineNarrative(input: { title: string; projectBrief: string; seed: string; masterName?: string }) {
  const apiKey = readEnv('ANTHROPIC_API_KEY');
  if (!apiKey) {
    return {
      text: input.seed,
      provider: 'fallback/local',
    };
  }

  const model = readEnv('ANTHROPIC_TEXT_MODEL') || 'claude-sonnet-4-20250514';
  const payload = {
    model,
    max_tokens: 220,
    system: '你是高端空间设计售前文案顾问。输出一小段专业、克制、客户可读的中文方案描述，不要使用列表。',
    messages: [
      {
        role: 'user',
        content: `方案名：${input.title}\n项目 brief：${input.projectBrief}\n大师模式：${input.masterName ?? '未启用'}\n基础说明：${input.seed}\n\n请润色成 80-120 字的客户说明。`,
      },
    ],
  };

  const json = await fetchJson('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(payload),
  });

  return {
    text: json.content?.[0]?.text?.trim() || input.seed,
    provider: `Anthropic/${model}`,
  };
}

function getGeminiClient() {
  const apiKey = readEnv('GEMINI_API_KEY');
  if (!apiKey) throw new Error('GEMINI_API_KEY is missing.');
  return new GoogleGenAI({ apiKey });
}

export async function generateGeminiImage(prompt: string, finalQuality = false) {
  const ai = getGeminiClient();
  const model = finalQuality
    ? readEnv('GEMINI_FINAL_IMAGE_MODEL') || 'gemini-3-pro-image-preview'
    : readEnv('GEMINI_DRAFT_IMAGE_MODEL') || 'gemini-3.1-flash-image-preview';

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    response_modalities: ['image'],
  } as any);

  const imageOutput = interaction.outputs?.find((item: any) => item.type === 'image') as any;
  if (!imageOutput?.data) {
    throw new Error('Gemini image response did not include image data.');
  }

  return {
    dataUrl: `data:${imageOutput.mime_type || 'image/png'};base64,${imageOutput.data}`,
    provider: `Gemini/${model}`,
  };
}

async function pollGoogleVideoOperation(ai: GoogleGenAI, operation: any) {
  let current = operation;

  while (!current.done) {
    await new Promise((resolve) => setTimeout(resolve, 10000));
    current = await ai.operations.getVideosOperation({ operation: current });
  }

  return current;
}

export async function generateVideoPreview(prompt: string) {
  const xaiKey = readEnv('XAI_API_KEY');

  if (xaiKey) {
    const model = readEnv('XAI_VIDEO_MODEL') || 'grok-imagine-video';
    const payload = {
      model,
      prompt,
      seconds: 10,
      aspect_ratio: '16:9',
    };

    const json = await fetchJson('https://api.x.ai/v1/videos/generations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${xaiKey}`,
      },
      body: JSON.stringify(payload),
    });

    const url = json.url || json.data?.[0]?.url || json.video?.url;
    if (!url) {
      throw new Error('xAI video response did not include a video URL.');
    }

    return {
      previewUrl: url as string,
      previewMimeType: 'video/mp4',
      provider: `xAI/${model}`,
    };
  }

  const ai = getGeminiClient();
  const model = readEnv('GEMINI_VIDEO_FAST_MODEL') || 'veo-3.1-fast-generate-preview';
  const operation = await ai.models.generateVideos({
    model,
    source: { prompt },
    config: {
      numberOfVideos: 1,
      durationSeconds: 8,
      aspectRatio: '16:9',
      resolution: '720p',
      generateAudio: true,
    },
  });

  const completed = await pollGoogleVideoOperation(ai, operation);
  const generatedVideo = completed.response?.generatedVideos?.[0]?.video;
  if (!generatedVideo?.videoBytes) {
    throw new Error('Gemini video response did not include inline video bytes.');
  }

  return {
    previewUrl: `data:${generatedVideo.mimeType || 'video/mp4'};base64,${generatedVideo.videoBytes}`,
    previewMimeType: generatedVideo.mimeType || 'video/mp4',
    provider: `Gemini/${model}`,
  };
}

export function buildLiveModelPolicy(projectId: string): ModelPolicy {
  return {
    id: `policy-live-${projectId}`,
    projectId,
    qualityTier: 'final',
    costTier: 'balanced',
    routes: [
      {
        id: `route-${projectId}-1`,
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
        id: `route-${projectId}-2`,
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
        id: `route-${projectId}-3`,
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
        id: `route-${projectId}-4`,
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
        id: `route-${projectId}-5`,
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
        id: `route-${projectId}-6`,
        title: '视频化预览',
        modality: 'video',
        primaryModel: readEnv('XAI_VIDEO_MODEL') ? 'grok-video-3-10s' : 'veo_3_1-fast-4K',
        fallbackModel: readEnv('XAI_VIDEO_MODEL') ? 'veo_3_1-fast-4K' : 'grok-video-3-10s',
        qualityTier: 'final',
        costTier: 'premium',
        timeoutMs: 60000,
        outputFormat: '客户交付版视频 preview',
        approvalRequired: true,
      },
    ],
  };
}
