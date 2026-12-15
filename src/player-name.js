export const PLAYER_NAME_ERROR = '昵称限1至4个字符，可用汉字、英文字母和数字';

export function isValidPlayerName(name) {
  return typeof name === 'string' && /^[A-Za-z0-9\p{Script=Han}]{1,4}$/u.test(name);
}

export function nicknameConflict(name, players) {
  return Object.values(players).some(player => player?.name === name)
    ? '昵称已被使用，请更换昵称' : null;
}

export function randomPlayerName() {
  const letters = new Uint8Array(4);
  globalThis.crypto.getRandomValues(letters);
  return Array.from(letters, value => String.fromCharCode(97 + value % 26)).join('');
}
