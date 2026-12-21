export function getApi() {
  if (!window.api) {
    throw new Error('应用接口未就绪：preload 未加载。');
  }
  return window.api;
}
