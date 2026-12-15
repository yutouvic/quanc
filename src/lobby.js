// 机器人没有客户端，返回大厅时必须和重置单局状态一起完成准备。
export function readyBots(lobby, botIDs = []) {
  lobby.botIDs = [...botIDs];
  for (const id of botIDs) lobby.ready[id] = true;
}
