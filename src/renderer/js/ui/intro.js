import { el } from '../util/dom.js';
import { paintIntro } from './intro-art.js';

const preference = 'wendao:intro';
export function introEnabled() {
  try { return localStorage.getItem(preference) !== 'off'; }
  catch { return true; }
}

export function introSettings() {
  const toggle=el('input',{type:'checkbox',id:'settings-intro'});
  toggle.checked=introEnabled();
  toggle.onchange=()=>{
    localStorage.setItem(preference,toggle.checked?'on':'off');
  };
  return el('div',{class:'intro-options'},
    el('label',{class:'checkbox-field'},toggle,'启动时播放开场动画'),
    el('button',{type:'button',class:'ghost',onclick:()=>playIntro()},'重播开场')
  );
}

export function skipIntro() {
  const button = document.querySelector('#wendao-intro[open] button');
  button?.click();
  return !!button;
}

// 只在启动和手动重播时创建。游戏照常在背景载入，跳过不会再次触发读档。
export function playIntro({automatic=false,reduceMotion=false}={}) {
  if (automatic && (!introEnabled() || reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  if (document.getElementById('wendao-intro')) return;
  const canvas=el('canvas',{'aria-hidden':'true'});
  const dialog=el('dialog',{id:'wendao-intro','aria-label':'问道 · 大道三千，各自登仙'},
    canvas,el('button',{type:'button','aria-label':'跳过开场动画'},'跳过  》'));
  let draw, frame, start, deadline, fade, last=-100;
  let width, height;
  function close() {
    clearTimeout(deadline);
    clearTimeout(fade);
    cancelAnimationFrame(frame);
    window.removeEventListener('keydown',key,true);
    if (dialog.open) dialog.close();
    dialog.remove();
    draw=null;
    canvas.width=canvas.height=0;
  }
  function key(event) {
    if (event.key==='Tab') return;
    event.stopPropagation();
    if (['Escape','Enter',' '].includes(event.key)) {
      event.preventDefault();
      close();
    }
  }
  function tick(time) {
    try {
      if (time-last>=1000/30-1) {
        const w=dialog.clientWidth, h=dialog.clientHeight;
        if (w && h && (width!==w || height!==h)) {
          width=w;
          height=h;
          draw=paintIntro(canvas,w,h,window.devicePixelRatio||1);
        }
        start ??= time;
        draw?.((time-start)/1000);
        last=time;
      }
      frame=requestAnimationFrame(tick);
    } catch (error) {
      console.warn('开场画卷绘制失败',error);
      close();
    }
  }
  try {
    dialog.onclick=close;
    dialog.oncancel=event=>{event.preventDefault();close();};
    document.body.append(dialog);
    dialog.showModal();
    window.addEventListener('keydown',key,true);
    frame=requestAnimationFrame(tick);
    fade=setTimeout(()=>dialog.classList.add('leaving'),5100);
    deadline=setTimeout(close,5650);
  } catch (error) {
    console.warn('跳过开场画卷',error);
    close();
  }
}
