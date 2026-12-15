import { RACER_BY_ID } from './magical-athlete-data.js';

// 一条战报可以同时触发技能提示和位移动画。先说明原因，再演示结果。
export function playbackSteps(entries, raceIndex) {
  const steps = [];
  for (const entry of entries) {
    if (entry.skill) {
      steps.push({ type: 'skill', ...entry.skill, id: entry.racerId, message: entry.message });
    }
    if (entry.animation) steps.push(entry.animation);
    else if (!entry.skill) {
      // 兼容没有结构化事件的旧版掷骰战报。
      const message = typeof entry === 'string' ? entry : entry.message;
      const match = message?.match(/^(.+)掷出 ([1-6])。$/);
      const card = match && Object.values(RACER_BY_ID).find(card => card.nameCn === match[1]);
      if (card) steps.push({ type: 'roll', id: card.id, value: Number(match[2]), raceIndex });
    }
  }
  return steps;
}

export function skillValue(change) {
  if (!change) return '';
  if (change.value != null) return `变为 ${change.value}`;
  return `${change.delta > 0 ? '+' : ''}${change.delta}`;
}
