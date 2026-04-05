# Infinity Spatial OS

一个基于 React + Vite 的空间设计工作台，现已接入可部署到 Vercel 的服务端 API 层。项目围绕 `Intake -> Plan Studio -> Execution -> Review -> Delivery -> Feedback -> Revision` 的商业化流程组织，可在前端工作区中联动真实模型生成文本、图片和视频预览。

## 项目定位

当前仓库是一个“前端工作区 + Vercel Serverless API”的产品化雏形，重点是把商业空间/家装项目从售前对齐到售后修订的主流程打通。

- 项目列表与单项目工作区
- 多模态 intake 表单与资产仓
- 售前 3 套风格小样生成
- 大师模式与风格迁移约束
- 执行工作区、内部复核、交付中心、反馈中心和修订计划
- 真实 `/api` 接口与模型路由

## 核心流程

页面将空间设计流程拆成 7 个阶段：

1. Intake
2. Plan Studio
3. Execution
4. Internal Review
5. Delivery Center
6. Feedback Center
7. Revision

当前版本支持：

- 家装与商业空间两类项目
- 室内 + 常见室外范围
- 风格小样、大师模板、执行任务、交付物、反馈和 revision plan 的统一状态管理
- 前端内存态保存项目工作区
- 通过 Vercel API 路由调用外部模型服务

## 主要实现

- `src/App.tsx`
  商业化工作区 UI。
- `src/mockApi.ts`
  前端状态机和 fallback 逻辑；优先调用真实 `/api`，失败时退回本地 mock。
- `src/liveApi.ts`
  浏览器端 API client。
- `src/types.ts`
  核心业务对象、交付物、反馈与修订类型。
- `src/api-contract.ts`
  前后端共享的请求/响应 contract。
- `api/`
  Vercel Serverless API 路由。
- `api/_lib/ai.ts`
  模型调用、provider fallback 和统一模型策略。
- `api/_lib/prompts.ts`
  各工作流阶段的服务端 prompt 拼装。

## 技术栈

- React 19
- TypeScript
- Vite 6
- Tailwind CSS 4
- lucide-react
- Vercel Serverless Functions
- Google Gen AI SDK

当前服务端路由主要接这些模型能力：

- `GPT-5.2`
- `Claude Sonnet`
- `DeepSeek`
- `Gemini image preview`
- `xAI video`，以及可选的 Gemini Veo fallback

## 本地运行

前置要求：

- Node.js 18+

启动方式：

```bash
npm install
npm run dev
```

默认开发地址：

- `http://localhost:3000`

说明：

- 本地直接跑 `vite` 时，前端会优先尝试访问 `/api/...`
- 如果本地没有同时提供 Vercel API 路由，前端会自动退回本地 fallback
- 部署到 Vercel 后，配置好环境变量即可走真实模型

## 可用脚本

- `npm run dev`：启动 Vite 开发服务器
- `npm run build`：构建生产包
- `npm run preview`：预览构建结果
- `npm run lint`：执行 TypeScript 类型检查
- `npm run clean`：删除 `dist`

## 环境变量

仓库提供了 `.env.example`，其中包含：

- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`
- `DEEPSEEK_API_KEY`
- `GEMINI_API_KEY`
- `XAI_API_KEY`
- 各 provider 的可选模型覆盖变量
- `APP_URL`

推荐在 Vercel 中配置这些环境变量后再部署。当前实现默认由服务端持有 key，前端不直接暴露 provider key。

## 真实 API 路由

当前已接入的服务端动作：

- `POST /api/projects/:id/intake/analyze`
- `POST /api/projects/:id/plan/generate`
- `POST /api/projects/:id/execution/start`
- `POST /api/projects/:id/execution/:taskId/run`
- `POST /api/projects/:id/revisions/generate`

其中：

- intake 分析优先使用 DeepSeek / OpenAI / Anthropic
- plan 生成使用 OpenAI 或 DeepSeek 产出结构，再用 Anthropic 润色叙事，并用 Gemini 生成风格小样图
- execution 阶段的渲染任务调用 Gemini 图片能力
- execution 阶段的视频任务优先调用 xAI video，缺省时可回退到 Gemini Veo
- revision plan 使用文本模型生成结构化修订计划

## 当前特点与限制

- 当前项目状态仍保存在前端内存中，没有数据库持久化
- 真实模型调用已接入，但项目、反馈、交付物还没有服务端存储
- 客户反馈和 review 决策仍偏工作流演示性质
- 更适合作为商业化 v1 的交互壳、模型编排层和 Vercel 部署基础

## 后续可扩展方向

- 增加数据库与对象存储，持久化项目、媒体和版本
- 为客户反馈增加真实批注输入和鉴权
- 把 review / feedback / delivery 也迁移到服务端状态机
- 对视频生成增加异步任务队列、轮询和媒体缓存
