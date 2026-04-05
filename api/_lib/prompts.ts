import type { ExecutionTask, MasterModeState, Project, ProjectAsset, WorkspaceProject } from '../../src/types.ts';

export function stringifyProject(project: Project) {
  return [
    `项目名称：${project.name}`,
    `项目类型：${project.projectType}`,
    `范围：${project.scope}`,
    `城市：${project.siteInfo.city} ${project.siteInfo.district}`,
    `面积：${project.siteInfo.areaLabel}`,
    `预算：${project.budgetRange.min}-${project.budgetRange.max} ${project.budgetRange.currency}`,
    `客户：${project.clientProfile.name}`,
    `客户偏好：${project.clientProfile.priorities.join('、')}`,
    `brief：${project.brief}`,
  ].join('\n');
}

export function stringifyAssets(assets: ProjectAsset[]) {
  return assets.map((asset) => (
    `- ${asset.title} | kind=${asset.kind} | zone=${asset.zoneTag} | source=${asset.fileMeta.source}`
  )).join('\n');
}

export function masterModeLine(workspace: WorkspaceProject) {
  if (!workspace.masterMode.enabled || !workspace.masterMode.selectedPresetId) {
    return '大师模式：未启用';
  }
  return `大师模式：启用，preset=${workspace.masterMode.selectedPresetId}`;
}

export function intakePrompt(project: Project, assets: ProjectAsset[]) {
  return `${stringifyProject(project)}\n\n资产列表：\n${stringifyAssets(assets)}\n\n请抽取项目摘要、主要风险、下一步建议，并为每个资产写一条专业但简洁的中文解析。`;
}

export function planPrompt(workspace: WorkspaceProject) {
  return `${stringifyProject(workspace.project)}\n${masterModeLine(workspace)}\n\n资产列表：\n${stringifyAssets(workspace.assets)}\n\n请生成 3 套可商业售前沟通的风格方向。每套都要有标题、关键词、调色板、材料、空间规则、预算适配、简述、优势、取舍，以及可以直接交给图像模型的 imagePrompt。`;
}

export function executionKickoffPrompt(workspace: WorkspaceProject) {
  return `${stringifyProject(workspace.project)}\n${masterModeLine(workspace)}\n\n已批准风格：${workspace.styleDirections.find((item) => item.id === workspace.approvedStyleDirectionId)?.title ?? '待确认'}\n请用中文生成一段 80-120 字的执行 kickoff 摘要，强调这轮执行的关键目标、预算边界和交付重点。`;
}

export function taskPrompt(workspace: WorkspaceProject, task: ExecutionTask) {
  const approved = workspace.styleDirections.find((item) => item.id === workspace.approvedStyleDirectionId);
  return `${stringifyProject(workspace.project)}\n${masterModeLine(workspace)}\n当前任务：${task.title}\n任务摘要：${task.summary}\n最近输入：${task.latestInputSource}\n已批准风格：${approved?.title ?? '待确认'}\n风格规则：${approved?.spatialRules.join('、') ?? '暂无'}\n材料方向：${approved?.materials.join('、') ?? '暂无'}\n\n请给出适合这个任务的专业中文输出。`;
}

export function renderImagePrompt(workspace: WorkspaceProject, task: ExecutionTask) {
  const approved = workspace.styleDirections.find((item) => item.id === workspace.approvedStyleDirectionId);
  return [
    `为一个${workspace.project.projectType === 'residential' ? '中高端住宅' : '商业空间'}项目生成交付级空间渲染图。`,
    `项目 brief：${workspace.project.brief}`,
    `风格方向：${approved?.title ?? '待确认'}`,
    `材料：${approved?.materials.join('、') ?? '白橡木、洞石、肌理涂料'}`,
    `空间规则：${approved?.spatialRules.join('、') ?? '界面简洁、动线清晰'}`,
    `任务：${task.title}`,
    `要求：真实可落地、光影高级、避免廉价感、保留预算可实现性。`,
  ].join('\n');
}

export function videoPrompt(workspace: WorkspaceProject) {
  const approved = workspace.styleDirections.find((item) => item.id === workspace.approvedStyleDirectionId);
  return [
    `生成一支 8-10 秒的空间设计预览视频。`,
    `项目类型：${workspace.project.projectType}`,
    `项目 brief：${workspace.project.brief}`,
    `风格方向：${approved?.title ?? '待确认'}`,
    `镜头要求：先给主空间价值，再展示材料与动线，镜头平稳，适合给客户汇报。`,
    `视觉要求：高端、克制、可落地、真实材质、真实空间尺度。`,
  ].join('\n');
}

export function revisionPrompt(workspace: WorkspaceProject) {
  const feedbackLines = workspace.feedbackItems.map((item) => (
    `- anchor=${item.anchor} | severity=${item.severity} | status=${item.status} | comment=${item.comment}`
  )).join('\n');

  return `${stringifyProject(workspace.project)}\n当前版本：${workspace.version}\n\n反馈列表：\n${feedbackLines}\n\n请归并成一份新的修订计划，给出变更摘要、受影响交付物、预计耗时和预算变化。`;
}
