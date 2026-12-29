// 开场画卷。按 900 高的画布构图，远景和山石只在尺寸改变时绘制。
const H = 900, tau = Math.PI * 2;
function ease(x) {
  const u=Math.max(0,Math.min(x,1));
  return u*u*(3-2*u);
}

function randomSource(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
}
function fill(c, path, color) {
  c.fillStyle = color;
  c.fill(new Path2D(path));
}
function line(c, color, width, ...points) {
  c.beginPath();
  for (let i=0; i<points.length; i+=2) c.lineTo(points[i], points[i+1]);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function wash(c, top, bottom, ...colors) {
  const g = c.createLinearGradient(0, top, 0, bottom);
  colors.forEach((v,i) => g.addColorStop(i/(colors.length-1),v));
  return g;
}
function glow(c, x, y, rx, ry, color) {
  c.save();
  c.translate(x,y);
  c.scale(rx,ry);
  const g = c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,color);
  g.addColorStop(1,'transparent');
  c.fillStyle = g;
  c.fillRect(-1,-1,2,2);
  c.restore();
}

function sky(c, w, rand) {
  c.fillStyle = wash(c,0,790,'#050c19','#102336','#16404b','#578482','#ffdc9f');
  c.fillRect(0,0,w,H);
  glow(c,w/2,650,650,320,'#ffe0ab83');
  for (let i=0; i<w; i++) {
    const x=rand()*w, y=rand()*550, size=rand()**5*1.6+.4;
    if (size>1.75) glow(c,x,y,6,6,'#fdedc457');
    c.fillStyle = 'rgba(255,244,203,'+(.12+.72*rand())+')';
    c.fillRect(x,y,size,size);
  }
  for (let i=0;i<180;i++) {
    const x=rand()*w, y=380+rand()*320;
    glow(c,x,y,40+rand()*230,1+rand()*18,'#ffefd11c');
  }
}

// 飞檐与塔刹
function temple(c, x, y, size) {
  c.save();
  c.translate(x,y);
  c.scale(size,size);
  const ink='#132634';
  line(c,ink,2,0,-125,0,0);
  for (let i=0;i<5;i++) {
    c.save();
    c.translate(0,-i*20);
    c.scale(1-i*.11,1);
    c.fillStyle=ink;
    c.fillRect(-20,-19,40,21);
    fill(c,'M-38 -25 Q-31 -17 -5 -29 L0 -35 L5 -29 Q30 -17 38 -25 Q32 -12 0 -14 Q-32 -12 -38 -25',ink);
    for(let j=-2;j<=2;j++) {
      c.fillStyle=j%2?'#d99758':'#ffe5a1';
      c.fillRect(j*6-1,-12,2,6);
    }
    c.restore();
  }
  c.restore();
}

// 叠嶂。多尺度起伏决定山脊，沿坡向落笔。
function ridge(c,w,rand,level) {
  const base=[680,735,815,945][level], height=[275,330,360,410][level];
  const colors=['#36515b','#223e4b','#142e3a','#091a27'];
  const field=Array.from({length:2048},rand);
  function noise(t) {
    const n=Math.floor(t), d=t-n;
    return field[n%2048]*(1-d)+field[(n+1)%2048]*d;
  }
  const silhouette=[];
  for (let x=0;x<=w+2;x+=2) {
    const d=Math.abs(2*x/w-1);
    const profile=.22 + .82*noise(x/144) + .36*noise(x/49) + .16*noise(x/17) + .07*noise(x/5);
    const y=base-height*(.1+Math.pow(d,1.35)) * profile * Math.min(1,.52+w/1700);
    silhouette.push(y);
  }
  c.beginPath();
  c.moveTo(0,H);
  silhouette.forEach((y,i)=>c.lineTo(2*i,y));
  c.lineTo(w,H);
  c.closePath();
  c.save();
  c.clip();
  c.fillStyle=wash(c,base-height*.6,base,colors[level],['#b5baa4','#8caaa4','#598187','#0b1b25'][level]);
  c.fillRect(0,0,w,H);
  for (let i=0;i<silhouette.length;i++) {
    const x=2*i,y=silhouette[i];
    const side=x<w/2?1:-1;
    const lit=(silhouette[i+side*4]-y)>3;
    const len=(.1+rand()*.64)*height, drift=rand()*14;
    line(c,lit?'#ffeac30e':'#0713220e',1+rand()*6,x,y,x-side*len*.09+drift,y+len*.33,x-side*len*.24,y+len);
    for (let k=0;k<6;k++) {
      const dy=rand()*110;
      line(c,lit?'#ffeac312':'#05111d24',rand()*3+.5,x,y+dy,x+rand()*8-4,y+dy+rand()*18);
    }
  }
  c.restore();
  if(level===2) {
    const a=Math.floor(w*.39), b=Math.floor(w*.422);
    const y=Math.min(...silhouette.slice(a,b));
    const x=2*silhouette.indexOf(y,a);
    const size=Math.min(.95,w/850);
    c.save();
    c.translate(x,y+7);
    c.scale(size,size);
    fill(c,'M-44 69 L-32 29 L-24 -2 L23 -2 L36 26 L49 64 L0 113Z',wash(c,0,72,'#132634','#13263400'));
    c.restore();
    temple(c,x,y+7,size);
  }
  if(level<3) for(let i=0;i<72;i++) {
    glow(c,rand()*w,base-rand()*90,rand()*270+55,4+rand()*35,'#ffecc64a');
  }
}

function pine(c,x,y,size,rand) {
  c.save();
  c.translate(x,y);
  c.scale(size,size);
  const ink='#050e18';
  fill(c,'M-17 10 Q20 -35 29 -97 Q41 -135 92 -159 L126 -235 L105 -155 Q44 -100 44 -90 Q40 -13 12 4Z',ink);
  for (const [bx,by,ex,ey,r] of [[36,-88,143,-96,45],[58,-124,7,-157,46],[91,-151,184,-168,43],[108,-188,76,-213,48],[122,-223,160,-236,54]]) {
    line(c,ink,6,bx,by,(bx+ex)/2,ey+13,ex,ey);
    for(let i=0;i<22;i++) {
      const dx=(rand()-.5)*2*r, dy=rand()*14+Math.abs(dx)*.26;
      line(c,ink,2,ex,ey+5,ex+dx,ey+dy-20);
      c.fillStyle=ink;
      c.beginPath();
      c.ellipse(ex+dx,ey+dy-24,6+rand()*16,rand()*10+3,0,0,tau);
      c.fill();
      for(let j=0;j<11;j++) line(c,ink,1,ex+dx,ey+dy-22,ex+dx+rand()*32-16,ey+dy-rand()*22-21);
    }
  }
  c.restore();
}

function ledge(c,w,rand) {
  const x=w/2, start=x-Math.min(363,w*.48);
  pine(c,start,889,Math.min(1.16,w/985),rand);
  c.save();
  c.translate(start,853);
  fill(c,'M-200 85 L-64 4 L-18 -10 L37 -8 L82 12 L147 33 L174 94Z','#050e18');
  c.restore();
  const ink='#040e17';
  for(let i=0;i<72;i++) {
    const dx=(rand()-.46)*Math.min(345,w*.71), top=799+Math.abs(dx)*.4+rand()*42;
    c.save();
    c.translate(x+dx,top);
    c.rotate((rand()-.5)*.4);
    fill(c,'M-32 194 L-24 13 L-5 1 L27 0 L21 14 L17 189Z',ink);
    fill(c,'M-24 13 L-5 1 L27 0 L5 4Z','#766751');
    line(c,'#12212a',2,-23,14,-16,68);
    c.restore();
  }
  c.save();
  c.translate(x,793);
  fill(c,'M-45 54 L-32 6 L-10 0 L29 0 L52 12 L29 69Z',ink);
  fill(c,'M-32 6 L-10 0 L29 0 L4 3Z','#87735b');
  c.restore();
  c.fillStyle=wash(c,830,900,'#060c1200','#040a10');
  c.fillRect(0,830,w,70);
}

function traveller(c,x,t) {
  c.save();
  c.translate(x,791);
  const dark='#08131e', light='#f6d29a';
  // 发髻、侧逆光、负剑与随风而动的束带
  fill(c,'M-5 -101 Q-10 -112 0 -113 Q10 -110 4 -102 M-7 -84 Q-15 -104 0 -104 Q14 -104 7 -84 L15 -60 L-14 -59Z',dark);
  line(c,light,1,-14,-99,11,-104);
  for(let i=0;i<2;i++) {
    c.beginPath();
    c.moveTo(-2,-96);
    c.bezierCurveTo(-34,-101+Math.cos(t*3+i)*14,-40,-75,-75,-91+Math.sin(t*4+i)*12);
    c.bezierCurveTo(-37,-69,-35,-95+Math.cos(t*3+i)*14,-2,-93);
    c.fillStyle=i?'#a34029':'#451e21';
    c.fill();
  }
  line(c,dark,4,23,-94,-21,-7);
  line(c,light,1,25,-95,15,-74);
  line(c,dark,3,7,-83,23,-75);
  const hem=-43+Math.sin(t*3)*5;
  fill(c,'M-6 -88 Q-18 -87 -21 -77 L-33 -39 L-21 -34 L-14 -46 Q-21 -21 '+hem+' -12 L-21 -10 L-27 -3 L-12 -5 L-10 3 L-3 3 L-2 -7 L8 -4 L9 3 L14 3 L15 -7 L25 -6 L15 -40 L27 -41 L18 -78 Q15 -86 6 -86Z',dark);
  fill(c,'M-10 -83 L-17 -49 L-29 -42 L-21 -77Z M5 -80 L12 -70 L10 -44 L18 -14 L6 -22Z M-8 -51 L-22 -14 L-7 -24Z','#233340');
  line(c,light,1.5,7,-86,17,-80,25,-48);
  line(c,'#ba8551',2,-13,-55,12,-54);
  c.restore();
}

// 手绘笔势，字形不依赖设备是否安装中文书法字体。
const strokes = [
  'M17 15 Q28 11 43 22 Q51 30 43 39 L36 41 Q32 30 17 15Z',
  'M13 48 L23 44 L33 55 Q26 75 25 107 Q23 139 14 149 L8 138 Q16 89 13 48Z',
  'M55 33 Q94 23 128 11 L146 22 L141 37 Q142 97 148 138 Q150 153 135 165 L105 132 L130 140 L129 27 Q108 30 75 42 L63 44Z',
  'M39 70 L50 70 Q80 63 91 56 L106 65 L98 77 L90 100 L97 106 L58 113 L55 121 L47 116Z M54 79 L58 103 L80 97 L86 71Z',
  'M226 15 Q263 20 254 40 L246 43Z M298 0 L309 8 Q293 32 267 41 L285 17Z',
  'M207 55 Q242 49 303 35 Q317 32 326 44 Q295 46 265 53 L251 69 L292 56 L307 65 Q301 80 299 107 L291 124 L283 116 L242 124 L234 134 L228 120 L226 75 L235 76 L248 56 L221 64Z M240 82 L241 91 L274 80 L278 87 L241 99 L241 106 L274 96 L278 102 L242 114 L285 106 L290 69Z',
  'M169 39 Q203 43 200 61 L190 67Z M163 91 L193 74 L207 83 L190 101 L205 105 L185 139 L175 141 L189 111 L176 105 L185 91 L169 100Z',
  'M148 161 Q180 125 213 132 C267 139 296 148 362 137 Q341 154 308 161 C272 169 200 123 164 161 L150 170Z'
];

function lettering(c,scale,rand) {
  c.scale(scale,scale);
  c.translate(6,5);
  c.fillStyle=wash(c,0,170,'#c89248','#ffedb7','#fff7d3','#de9d47','#fff0bc');
  for (const d of strokes) {
    const path=new Path2D(d);
    c.fill(path,'evenodd');
    c.strokeStyle='#fff0bfab';
    c.lineWidth=.8;
    c.stroke(path);
  }
  c.globalCompositeOperation='destination-out';
  for(let i=0;i<2800;i++) {
    c.fillStyle='rgba(0,0,0,'+rand()*.65+')';
    c.fillRect(rand()*360,rand()*165,.25+rand()*.9,.2+rand()**6*6);
  }
  c.globalCompositeOperation='source-over';
  for(let i=0;i<90;i++) {
    c.fillStyle='#ffda8b88';
    c.fillRect(rand()*355,rand()*166,rand()*1.7,rand()*1.5);
  }
}

function stars(c, radius, t) {
  const gold='#ffcf7f';
  const end=tau*ease((t-.15)/2.4);
  c.save();
  c.rotate(.32+t*.023-Math.PI/2);
  for(const [r,alpha,width] of [[1,.54,1],[.976,.24,1],[1.12,.19,1],[1.127,.14,1]]) {
    c.beginPath();
    c.arc(0,0,radius*r,0,end);
    c.strokeStyle=gold;
    c.globalAlpha=alpha;
    c.lineWidth=width;
    c.stroke();
  }
  c.rotate(Math.PI/2);
  for(let i=0;i<144 && tau*i/144<end;i++) {
    const big=i%12===0;
    c.globalAlpha=big ? .92 : .38;
    line(c,gold,1,0,-radius,0,-radius+(big?14:4));
    if(big){
      glow(c,0,-radius,14,14,'#ffc26aa8');
      c.fillStyle='#fff4d4';
      c.fillRect(-1.6,-radius-1.6,3.2,3.2);
    }
    c.rotate(tau/144);
  }
  c.restore();
}

function flock(c,w,t) {
  const k=Math.min(1,w/920);
  c.save();
  c.translate(w*(.16+.11*t),638-10*t);
  c.scale(k,k);
  for (let i=0;i<7;i++) {
    const x=-i*32, y=Math.sin(i*2.7)*18+3*i;
    const flap=Math.cos(4*t+i)*11;
    c.beginPath();
    c.moveTo(x-15,y-flap);
    c.quadraticCurveTo(x-6,y-flap*.75,x,y);
    c.quadraticCurveTo(x+6,y-flap*.9,x+14,y-flap*.8);
    c.quadraticCurveTo(x+5,y-flap*.4,x,y+3);
    c.fillStyle='#182937';
    c.fill();
  }
  c.restore();
}

function comet(c,w,t) {
  const p=(t-1.05)/1.55;
  if(p<=0 || p>1.52) return;
  c.save();
  c.globalCompositeOperation='lighter';
  c.globalAlpha=1-ease((p-1)*2);
  for (let i=0;i<3;i++) {
    const point=u=>[w*(.5+(u-.5)*1.34),455+95*Math.sin(4.5*u)-u*125+i*11*Math.sin(8*u)];
    let prev=point(p);
    for (let j=1;j<=68;j++) {
      const next=point(p-j*.009);
      c.globalAlpha=(1-j/68)*(1-ease((p-1)*2));
      line(c,i?'#b57d37':'#ffe095',i?1:3,...prev,...next);
      prev=next;
    }
  }
  const x=w*(.5+(p-.5)*1.34), y=455+95*Math.sin(4.5*p)-p*125;
  c.globalAlpha=1;
  glow(c,x,y,90,65,'#fa972d');
  glow(c,x,y,180,3,'#fff1ac');
  glow(c,x,y,3,50,'#fff1ac');
  c.restore();
}

function layer(width,height,draw) {
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(width);
  canvas.height=Math.ceil(height);
  const context=canvas.getContext('2d');
  draw(context);
  return canvas;
}

export function paintIntro(canvas,width,height,dpr) {
  // 限制大屏和高像素密度手机的离屏缓存。
  const ratio=Math.min(dpr,2,Math.sqrt(1600000/(width*height)));
  const w=H*width/height, mid=w/2, res=ratio*height/H;
  canvas.width=Math.round(width*ratio);
  canvas.height=Math.round(height*ratio);
  const c=canvas.getContext('2d',{alpha:false});
  c.scale(res,res);
  const rand=randomSource(319);
  const plane = draw => layer(canvas.width,canvas.height,ctx=>{
    ctx.scale(res,res);
    draw(ctx);
  });
  const background=plane(ctx=>sky(ctx,w,rand));
  const peaks=plane(ctx=>{for(let i=0;i<4;i++) ridge(ctx,w,rand,i);});
  const cliff=plane(ctx=>ledge(ctx,w,rand));
  const size=Math.min(1.24,w/505), radius=Math.min(291,w*.485);
  const logo=layer(376*size*res,184*size*res,ctx=>lettering(ctx,res*size,rand));
  const vignette=c.createRadialGradient(mid,H*.5,Math.min(w,H)*.31,mid,H*.5,Math.hypot(mid,H*.5));
  vignette.addColorStop(0,'#02071200');
  vignette.addColorStop(1,'#02071288');
  const dust=Array.from({length:125},()=>[w*rand(),H*rand(),rand(),rand()]);
  const drawLayer=(image,z)=>c.drawImage(image,mid*(1-z),H*(1-z)*.66,w*z,H*z);
  return t=>{
    const zoom=1-(1-Math.min(t/6,1))**3;
    drawLayer(background,1+.025*zoom);
    c.save();
    c.translate(mid,343);
    stars(c,radius,t);
    c.restore();
    drawLayer(peaks,1+.074*zoom);
    glow(c,mid,679,w*.43,121,'#ffdc92b3');
    glow(c,mid,680,165,94,'#fff2b9');
    glow(c,mid,687,Math.min(w,590),4,'#fff5bd');
    flock(c,w,t);
    c.save();
    c.translate(mid,H);
    const z=1+.16*zoom;
    c.scale(z,z);
    c.translate(-mid,-H);
    drawLayer(cliff,1);
    traveller(c,mid,t);
    c.restore();
    c.fillStyle=vignette;
    c.fillRect(0,0,w,H);
    c.save();
    c.globalCompositeOperation='lighter';
    for(const [x,y,v,f] of dust) {
      const px=x+Math.sin(f*22+t)*13, py=(y+H-t*(8+v*47))%H;
      c.globalAlpha=.55+.42*Math.sin(t*2+f*59);
      if(v>.66) glow(c,px,py,5,5,'#ec892757');
      c.fillStyle='#ffce7d';
      c.fillRect(px,py,1+v*1.5,1+v*2);
    }
    c.restore();
    const reveal=ease((t-1.38)/.82);
    if(reveal) {
      c.save();
      c.translate(mid,325);
      c.scale(size,size);
      c.shadowColor='#020810';
      c.shadowBlur=9*res;
      c.shadowOffsetY=5*res;
      const second=ease((t-1.76)/.84);
      const cut=Math.round(logo.width*154/376);
      c.globalAlpha=reveal;
      c.drawImage(logo,0,0,cut,logo.height,-188-(1-reveal)*22,-92,154,184);
      c.globalAlpha=second;
      c.drawImage(logo,cut,0,logo.width-cut,logo.height,-34+(1-second)*24,-92,222,184);
      c.restore();
    }
    comet(c,w,t);
    c.save();
    c.translate(mid,334+size*133+9*(1-ease((t-2.4)/.8)));
    c.scale(size,size);
    c.globalAlpha=ease((t-2.35)/.92);
    c.fillStyle='#ffebbf';
    c.font='21px "KaiTi", "Noto Serif SC", serif';
    c.textAlign='center';
    c.shadowColor='#071628';
    c.shadowBlur=6*res;
    Array.from('大道三千各自登仙').forEach((word,i)=>c.fillText(word,(i-3.5)*31+(i<4?-13:13),6));
    line(c,'#e6b975',1,-174,0,-142,0);
    line(c,'#e6b975',1,142,0,174,0);
    fill(c,'M0 -5 L4 0 L0 5 L-4 0Z','#ecc17c');
    c.restore();
  };
}
