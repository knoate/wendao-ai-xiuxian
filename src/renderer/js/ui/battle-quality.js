// 保留玩家明确选过的画质。原生移动端首次使用时优先流畅。
export function preferLite(saved,native){
  return saved==null ? native : saved==='1';
}
export function liteEffects(){
  return preferLite(localStorage.getItem('wendao:fx-lite'),document.documentElement.classList.contains('native-app'));
}
export function setLiteEffects(lite){
  localStorage.setItem('wendao:fx-lite',lite?'1':'0');
  document.body.classList.toggle('fx-lite',lite);
}
