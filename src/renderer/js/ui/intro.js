import { el } from '../util/dom.js';


const preference = 'wendao:intro';
export function introEnabled() {
  try { return !['0','off'].includes(localStorage.getItem(preference)); }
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
    el('button',{type:'button',class:'ghost',onclick:()=>{
      if(!document.getElementById('dao-replay')) showIntro(null,null,null,false,true);
    }},'重播开场')
  );
}


export function skipIntro() {
  const root=document.querySelector('#dao-replay, #dao-intro:not(.show)');
  if(!root?.onclick) return false;
  root.click();
  return true;
}

// Invisible guides follow the calligraphy. Only the moving light is painted.
const strokes = [
  'M149 46 Q194 73 181 67 M153 89 Q159 107 148 158 M202 68 Q259 28 265 59 L262 144 Q263 151 199 161 M189 104 L196 128 L233 99 L204 125',
  'M294 136 Q305 169 355 116 L296 177 Q343 147 367 151 M335 163 L313 228 L357 178 L354 236 M268 180 L281 187 L261 208 L285 205 L273 222 L288 230 L235 259 C292 213 356 306 461 230'
].map(d => {
  const path = document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d',d);
  return {path, length:path.getTotalLength()};
});
const verses = ['一念入山海，万里问长生','心随明月远，道在此身求','星河千万里，独向此中行'];
const clamp = x => Math.max(0, Math.min(1,x));

function light(c,x,y,r) {
  const glow = c.createRadialGradient(x,y,0,x,y,r);
  glow.addColorStop(0,'#fffde6');
  glow.addColorStop(.15,'#ffd874cc');
  glow.addColorStop(1,'#ff920000');
  c.fillStyle=glow;
  c.fillRect(x-r,y-r,2*r,2*r);
}

function paint(c,art,p,t) {
  c.clearRect(0,0,512,512);
  c.save();
  c.translate(256,335);
  c.scale(.93+.07*p,.93+.07*p);
  c.translate(-256,-335);
  c.globalAlpha=clamp((p-.04)*3);
  c.drawImage(art,0,0,512,512);
  c.globalCompositeOperation='lighter';
  for (const [i,{path,length}] of strokes.entries()) {
    const progress=(p-.22-i*.34)/.34;
    if(progress<=0 || progress>=1) continue;
    c.globalAlpha=.85*Math.sin(Math.PI*progress);
    const {x,y}=path.getPointAtLength(length*progress);
    light(c,x,y,36);
    light(c,x,y,12);
  }
  c.globalAlpha=clamp((p-.13)*5)*.76;
  for (const [x,y,a,b,speed] of [[256,159,188,151,1.2],[256,159,217,168,-.71],[232,355,150,31,2],[258,443,194,15,-1.5]]) {
    const angle=t*speed;
    for(let k=0;k<26;k++){
      const h=angle-k*.013*Math.sign(speed);
      const u=x+a*Math.cos(h), v=y+b*Math.sin(h);
      if(y===355 && v<355 && Math.abs(u-256)<40) continue;
      light(c,u,v,k===0?10:3-k*.1);
    }
  }
  light(c,257,444,21+8*Math.sin(t*2));
  c.restore();
}

export function showIntro(start,saves,settings,reduceMotion=false,replay=false) {
  const root=replay ? document.createElement('section') : document.getElementById('dao-intro');
  if(replay){
    root.id='dao-replay';
    document.body.append(root);
  }
  root.innerHTML='<canvas class="scene"></canvas><canvas class="sky"></canvas><button class="skip">轻触跳过</button><nav><div class="verse"></div><button class="enter">踏入仙途</button><div class="links"><button>新游戏</button><button>存档</button><button>设置</button></div></nav>';
  const app=document.querySelector('#app');
  if(!replay) app.inert=true;
  root.querySelector('.verse').textContent=verses[Math.floor(Math.random()*verses.length)];
  const [,enter,fresh,load,config]=root.querySelectorAll('button');
  const [scene,sky]=root.querySelectorAll('canvas');
  const c=scene.getContext('2d'), stars=sky.getContext('2d');
  const lite=navigator.hardwareConcurrency<=4;
  scene.width=scene.height=lite?512:768;
  c.scale(scene.width/512,scene.height/512);
  const art=new Image();
  art.src=new URL('../../assets/intro.png',import.meta.url).href;
  const dust=Array.from({length:lite?52:128},()=>[Math.random(),Math.random(),Math.random()]);
  const reduced=!replay && (reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches);
  let duration=5000;
  try {
    if(localStorage.getItem('wendao:intro-seen')) duration=2500;
    if(!introEnabled()) duration=0;
  } catch {}
  if(replay) duration=5000;
  if(reduced) duration=0;
  let elapsed=0,last=null,frame,ready=false,done=!duration;
  function reveal(){
    if(done && replay) return controller.close();
    if(!done || !ready) return;
    root.classList.add('show');
    root.onclick=null;
    try {localStorage.setItem('wendao:intro-seen','1');} catch {}
  }
  function draw(){
    const p=done?1:clamp(elapsed/duration), t=elapsed/1000;
    if(art.naturalWidth) paint(c,art,p,t);
    const {width:w,height:h}=sky;
    stars.clearRect(0,0,w,h);
    for(const [x,y,z] of dust){
      stars.globalAlpha=clamp(p*8)*(.48+.39*Math.sin(t*(1+z)+x*100));
      stars.fillStyle=z>.6?'#ffd890':'#cde5ff';
      stars.fillRect(x*w,(y*h-t*(2+z*6)%h+h)%h,1+z,1+z);
    }
  }
  function tick(now){
    if(last===null || now-last>=(lite?49:done?40:30)){
      elapsed+=last===null?0:now-last;
      last=now;
      if(!done && elapsed>=duration){done=true;reveal();if(replay) return;}
      draw();
    }
    frame=requestAnimationFrame(tick);
  }
  function visibility(){
    cancelAnimationFrame(frame);
    last=null;
    if(!document.hidden && !reduced) frame=requestAnimationFrame(tick);
  }
  function resize(){
    sky.width=root.clientWidth;
    sky.height=root.clientHeight;
    draw();
  }
  root.onclick=()=>{done=true;draw();reveal();};
  art.onload=draw;
  resize();
  visibility();
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('resize',resize);
  const controller={
    ready(resume){
      if(resume) enter.textContent='续写前尘';
      if(!resume) fresh.remove();
      enter.onclick=resume||start;
      fresh.onclick=start;
      load.onclick=saves;
      config.onclick=settings;
      ready=true;
      reveal();
    },
    close(){
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('resize',resize);
      art.onload=null;
      root.remove();
      if(!replay) app.inert=false;
    }
  };
  return controller;
}
