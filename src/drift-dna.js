(()=>{const $=id=>document.getElementById(id),v=$('video'),ov=$('overlay'),o=ov.getContext('2d'),cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true}),pendingVideoFrames=new Set(),nativeVideoFrameCallback=v.requestVideoFrameCallback?.bind(v);if(nativeVideoFrameCallback)v.requestVideoFrameCallback=callback=>{let id=nativeVideoFrameCallback((...args)=>{pendingVideoFrames.delete(id);callback(...args)});pendingVideoFrames.add(id);return id};const clearPendingVideoFrames=()=>{pendingVideoFrames.forEach(id=>v.cancelVideoFrameCallback?.(id));pendingVideoFrames.clear()};let roi=null,color=null,front=null,rear=null,mode=null,data=[],objectURL=null,backgroundFrame=null,backgroundSurface=null,spriteMaskState=null,isAnalyzing=false,introSprite=null,introOverlay=null;
const state=t=>$('setupStatus').textContent=t; const norm=a=>Math.atan2(Math.sin(a),Math.cos(a));
function size(){let r=v.getBoundingClientRect(),box=$('box').getBoundingClientRect();ov.width=Math.round(r.width*devicePixelRatio);ov.height=Math.round(r.height*devicePixelRatio);ov.style.width=r.width+'px';ov.style.height=r.height+'px';ov.style.left=(r.left-box.left)+'px';ov.style.top=(r.top-box.top)+'px';ov.style.right='auto';ov.style.bottom='auto';o.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);draw()}
function pt(e){let r=ov.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*v.videoWidth,y:(e.clientY-r.top)/r.height*v.videoHeight}}
function screen(p){let r=ov.getBoundingClientRect();return{x:p.x/v.videoWidth*r.width,y:p.y/v.videoHeight*r.height}}
function followerAt(time){let target=time-(+$('chaseDist').value/10),best=null;for(let d of data)if(d.sprite&&d.t<=time&&(!best||Math.abs(d.t-target)<Math.abs(best.t-target)))best=d;return target>0?best:null}
function trailLimit(){return Math.hypot(front.x-rear.x,front.y-rear.y)*+$('trailLen').value*.5}
function draw(){if(!v.videoWidth)return;o.clearRect(0,0,ov.width,ov.height);if(!data.length){if(roi&&!isAnalyzing){let a=screen(roi),b=screen({x:roi.x+roi.w,y:roi.y+roi.h});o.strokeStyle='#b7ff3c';o.lineWidth=2;o.setLineDash([7,5]);o.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);o.setLineDash([])}return}let idx=data.reduce((best,d,i)=>Math.abs(d.t-v.currentTime)<Math.abs(data[best].t-v.currentTime)?i:best,0);if($('visualMode').value==='chase'){let d=followerAt(v.currentTime);if(d)ghost(d,.92,true);return}let limit=trailLimit(),covered=0,seen=0,step=6-+$('trailDensity').value;for(let i=idx-1;i>=0;i--){covered+=Math.hypot(data[i+1].x-data[i].x,data[i+1].y-data[i].y);if(covered>limit)break;if(data[i].sprite&&++seen%step===0)ghost(data[i],.72*(1-covered/limit),false)}}
function ghost(d,a,last){if(d.sprite){let p=screen({x:d.sprite.x,y:d.sprite.y}),r=ov.getBoundingClientRect(),w=d.sprite.w/v.videoWidth*r.width,h=d.sprite.h/v.videoHeight*r.height;o.save();o.globalAlpha=last?.92:Math.min(.74,a);o.drawImage(d.sprite.canvas,p.x-w/2,p.y-h/2,w,h);o.restore();return}let p=screen(d),s=Math.max(10,Math.min(22,ov.clientWidth*.035));o.save();o.translate(p.x,p.y);o.rotate(d.heading);o.globalAlpha=last?1:.2;o.strokeStyle=last?'#fff':'#ff5067';o.lineWidth=2;o.strokeRect(-s,-s*.48,s*2,s*.96);o.restore()}
function angleColor(a){let n=Math.min(1,Math.abs(a||0)/65);return `hsl(${190-n*185} 95% 60%)`}
$('file').onchange=e=>{let f=e.target.files[0];if(!f)return;v.pause();v.onended=null;data=[];roi=color=front=rear=null;mode=null;backgroundFrame=backgroundSurface=null;spriteMaskState=null;introSprite=null;preparedMp4=null;$('analyze').disabled=true;$('autoBtn').disabled=true;$('csv').disabled=$('png').disabled=$('webm').disabled=true;if(objectURL)URL.revokeObjectURL(objectURL);objectURL=URL.createObjectURL(f);v.onloadedmetadata=()=>{size();['boxBtn','colorBtn','frontBtn','rearBtn'].forEach(x=>$(x).disabled=false);setMode('tap');if(v.duration>.01)v.currentTime=.01};v.onloadeddata=()=>size();v.src=objectURL;v.load();$('fileName').textContent=f.name+' / '+(f.size/1048576).toFixed(1)+' MB';$('empty').classList.add('hidden');v.classList.remove('hidden');};window.addEventListener('resize',size);new ResizeObserver(size).observe(v);v.addEventListener('timeupdate',draw);
function setMode(m){mode=m;$('box').classList.add('calibrate');['boxBtn','colorBtn','frontBtn','rearBtn'].forEach(x=>$(x).classList.toggle('active',x===m+'Btn'));state(m==='tap'?'車体の中央を1回タップしてください。':m==='box'?'ドラッグして車体全体を囲みます。':m==='color'?'車体の代表色（床や壁ではない色）をクリック。':m==='front'?'車体の前端をクリック。':'車体の後端をクリック。');}
$('boxBtn').onclick=()=>setMode('box');$('colorBtn').onclick=()=>setMode('color');$('frontBtn').onclick=()=>setMode('front');$('rearBtn').onclick=()=>setMode('rear');let start=null;ov.onpointerdown=e=>{if(mode==='box'){start=pt(e);ov.setPointerCapture(e.pointerId)}else if(mode){let p=pt(e);if(mode==='color'){cv.width=v.videoWidth;cv.height=v.videoHeight;cx.drawImage(v,0,0);let z=cx.getImageData(Math.round(p.x),Math.round(p.y),1,1).data;color=[z[0],z[1],z[2]];state('色を採取しました。前端・後端を指定してください。')}else if(mode==='front'){front=p;state('前端を指定しました。次に後端を指定してください。')}else{rear=p;state('解析を開始できます。')}mode=null;$('box').classList.remove('calibrate');['boxBtn','colorBtn','frontBtn','rearBtn'].forEach(x=>$(x).classList.remove('active'));ready();draw()}};ov.onpointermove=e=>{if(start&&mode==='box'){let q=pt(e);roi={x:Math.min(start.x,q.x),y:Math.min(start.y,q.y),w:Math.abs(q.x-start.x),h:Math.abs(q.y-start.y)};draw()}};ov.onpointerup=()=>{if(start){start=null;mode=null;$('box').classList.remove('calibrate');$('boxBtn').classList.remove('active');$('autoBtn').disabled=false;state('車体を自動認識中…');draw();$('autoBtn').click()}};
function ready(){$('analyze').disabled=!(roi&&front&&rear)}$('tol').oninput=e=>$('tolVal').textContent=e.target.value;
ov.addEventListener('pointerup',()=>{if(roi)$('autoBtn').disabled=false});
$('autoBtn').onclick=async()=>{if(!roi)return;let at=v.currentTime,original={...roi},start={x:roi.x+roi.w/2,y:roi.y+roi.h/2},last=null,best=null;v.pause();state('前後フレームから車体を探索中…');for(let n=0;n<=12;n++){v.currentTime=Math.min(v.duration-.001,at+n/12);await new Promise(r=>v.onseeked=r);let frame=grab();if(last){let c=motionCar(last,frame,start);if(c&&(!best||c.n>best.c.n))best={c,frame,time:v.currentTime}}last=frame}v.currentTime=at;if(!best){state('この先のフレームで十分な動きを検出できませんでした。車が動き始める位置でお試しください。');return}roi=original;let sprite=captureSprite(best.frame,best.c),bounds=null;if(sprite){let pixels=sprite.canvas.getContext('2d').getImageData(0,0,sprite.canvas.width,sprite.canvas.height).data,minX=sprite.canvas.width,minY=sprite.canvas.height,maxX=-1,maxY=-1;for(let y=0;y<sprite.canvas.height;y++)for(let x=0;x<sprite.canvas.width;x++)if(pixels[(y*sprite.canvas.width+x)*4+3]){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}if(maxX>minX&&maxY>minY)bounds={x:best.c.x-sprite.w/2+minX/best.frame.scale,y:best.c.y-sprite.h/2+minY/best.frame.scale,w:(maxX-minX+1)/best.frame.scale,h:(maxY-minY+1)/best.frame.scale}}if(bounds){let pad=.12;roi={x:Math.max(0,bounds.x-bounds.w*pad),y:Math.max(0,bounds.y-bounds.h*pad),w:bounds.w*(1+pad*2),h:bounds.h*(1+pad*2)}}let travel=Math.atan2(best.c.y-start.y,best.c.x-start.x),axis=bodyAngle(best.frame,best.c,travel),heading=[axis,axis+Math.PI].reduce((x,y)=>Math.abs(norm(y-travel))<Math.abs(norm(x-travel))?y:x),length=Math.max(roi.w,roi.h)*.88;front={x:best.c.x+Math.cos(heading)*length/2,y:best.c.y+Math.sin(heading)*length/2};rear={x:best.c.x-Math.cos(heading)*length/2,y:best.c.y-Math.sin(heading)*length/2};state('差分が最も明確なフレームから車体を認識しました。前端・後端は必要に応じて微調整できます。');ready();draw()};
$('autoBtn').onclick=async()=>{if(!roi)return;let at=v.currentTime,original={...roi},start={x:roi.x+roi.w/2,y:roi.y+roi.h/2},last=null,best=null;v.pause();state('矩形内の前後フレームから車体を探索中…');for(let n=0;n<=12;n++){v.currentTime=Math.min(v.duration-.001,at+n/12);await new Promise(r=>v.onseeked=r);let frame=grab();if(last){let c=motionCar(last,frame,start),near=c&&Math.abs(c.x-start.x)<original.w*.8&&Math.abs(c.y-start.y)<original.h*.8;if(near&&c.n>18){best={c,frame};break}}last=frame}v.currentTime=at;if(!best){state('矩形内で十分な車体の動きを検出できませんでした。車が動き始める位置でお試しください。');return}roi=original;let travel=Math.atan2(best.c.y-start.y,best.c.x-start.x),axis=bodyAngle(best.frame,best.c,travel),heading=[axis,axis+Math.PI].reduce((x,y)=>Math.abs(norm(y-travel))<Math.abs(norm(x-travel))?y:x),length=Math.max(original.w,original.h)*.88;front={x:start.x+Math.cos(heading)*length/2,y:start.y+Math.sin(heading)*length/2};rear={x:start.x-Math.cos(heading)*length/2,y:start.y-Math.sin(heading)*length/2};state('矩形は固定したまま、内部の差分から車体を認識しました。前端・後端は必要に応じて微調整できます。');ready();draw()};
let recognizeCar=$('autoBtn').onclick;$('autoBtn').onclick=async()=>{await recognizeCar();if(front&&rear){introSprite=captureSprite(grab(),{x:roi.x+roi.w/2,y:roi.y+roi.h/2});spriteMaskState=null}if(roi){setMode('tap');state(front&&rear?'認識しました。必要なら車体をもう一度タップできます。':'もう一度、車体をタップしてください。')}};function tapRoi(p){let side=Math.max(96,Math.min(v.videoWidth,v.videoHeight)*.26);return{x:Math.max(0,Math.min(v.videoWidth-side,p.x-side/2)),y:Math.max(0,Math.min(v.videoHeight-side,p.y-side/2)),w:side,h:side}}ov.onpointerdown=e=>{if(isAnalyzing||mode!=='tap')return;let p=pt(e);roi=tapRoi(p);mode=null;$('box').classList.remove('calibrate');$('autoBtn').disabled=false;state('車体を自動認識中…');draw();$('autoBtn').click()};
function grab(){let W=Math.min(640,v.videoWidth),H=Math.round(v.videoHeight*W/v.videoWidth);cv.width=W;cv.height=H;cx.drawImage(v,0,0,W,H);return{W,H,p:cx.getImageData(0,0,W,H).data,scale:W/v.videoWidth}}
function motionCar(last,now,expect){if(!last)return null;let s=now.scale,rr={x:expect.x*s,y:expect.y*s,w:roi.w*s,h:roi.h*s},rad=Math.max(rr.w,rr.h)*2.6,sx=Math.max(1,Math.floor(rr.x-rad)),ex=Math.min(now.W-1,Math.ceil(rr.x+rad)),sy=Math.max(1,Math.floor(rr.y-rad)),ey=Math.min(now.H-1,Math.ceil(rr.y+rad)),sum=0,mx=0,my=0,n=0;for(let y=sy;y<ey;y+=2)for(let x=sx;x<ex;x+=2){let k=(y*now.W+x)*4,d=Math.abs(now.p[k]-last.p[k])+Math.abs(now.p[k+1]-last.p[k+1])+Math.abs(now.p[k+2]-last.p[k+2]);if(d>74){let near=Math.hypot(x-rr.x,y-rr.y),w=d*Math.max(.08,1-near/rad);sum+=w;mx+=x*w;my+=y*w;n++}}if(n<9||!sum)return null;return{x:mx/sum/s,y:my/sum/s,n}}
function bodyAngle(frame,pos,fallback){let s=frame.scale,cx0=pos.x*s,cy0=pos.y*s,rx=roi.w*s*.72,ry=roi.h*s*.72,outerX=rx*1.45,outerY=ry*1.45,bg=[0,0,0],bn=0;for(let y=Math.max(0,Math.floor(cy0-outerY));y<Math.min(frame.H,Math.ceil(cy0+outerY));y+=4)for(let x=Math.max(0,Math.floor(cx0-outerX));x<Math.min(frame.W,Math.ceil(cx0+outerX));x+=4){if(Math.abs(x-cx0)<rx&&Math.abs(y-cy0)<ry)continue;let k=(y*frame.W+x)*4;bg[0]+=frame.p[k];bg[1]+=frame.p[k+1];bg[2]+=frame.p[k+2];bn++}if(!bn)return fallback;bg=bg.map(x=>x/bn);let pts=[];for(let y=Math.max(0,Math.floor(cy0-ry));y<Math.min(frame.H,Math.ceil(cy0+ry));y+=2)for(let x=Math.max(0,Math.floor(cx0-rx));x<Math.min(frame.W,Math.ceil(cx0+rx));x+=2){let k=(y*frame.W+x)*4,fromFloor=Math.hypot(frame.p[k]-bg[0],frame.p[k+1]-bg[1],frame.p[k+2]-bg[2]),fromColor=color?Math.hypot(frame.p[k]-color[0],frame.p[k+1]-color[1],frame.p[k+2]-color[2]):999;if(fromFloor>48||fromColor<+$('tol').value)pts.push([x,y])}if(pts.length<12)return fallback;let mx=0,my=0;pts.forEach(p=>{mx+=p[0];my+=p[1]});mx/=pts.length;my/=pts.length;let xx=0,xy=0,yy=0;pts.forEach(p=>{let x=p[0]-mx,y=p[1]-my;xx+=x*x;xy+=x*y;yy+=y*y});return .5*Math.atan2(2*xy,xx-yy)}
function captureSprite(frame,pos){let s=frame.scale,w=Math.max(12,Math.round(roi.w*s*1.25)),h=Math.max(12,Math.round(roi.h*s*1.25)),left=Math.round(pos.x*s-w/2),top=Math.round(pos.y*s-h/2),sprite=document.createElement('canvas');sprite.width=w;sprite.height=h;let sc=sprite.getContext('2d'),out=sc.createImageData(w,h),bg=[0,0,0],bn=0;for(let y=top-h*.3;y<top+h*1.3;y+=4)for(let x=left-w*.3;x<left+w*1.3;x+=4){if(x>=left&&x<left+w&&y>=top&&y<top+h)continue;if(x<0||y<0||x>=frame.W||y>=frame.H)continue;let k=(Math.floor(y)*frame.W+Math.floor(x))*4;bg[0]+=frame.p[k];bg[1]+=frame.p[k+1];bg[2]+=frame.p[k+2];bn++}if(!bn)return null;bg=bg.map(x=>x/bn);let reference=backgroundFrame?.W===frame.W&&backgroundFrame?.H===frame.H?backgroundFrame.p:null,noise=backgroundFrame?.noise,prior=spriteMaskState?.w===w&&spriteMaskState?.h===h?spriteMaskState.p:null,raw=new Uint8Array(w*h),mask=new Uint8Array(w*h);for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){let sx=left+x,sy=top+y,k=(sy*frame.W+sx)*4,at=y*w+x,r=frame.p[k],g=frame.p[k+1],b=frame.p[k+2],d=reference?Math.hypot(r-reference[k],g-reference[k+1],b-reference[k+2]):Math.hypot(r-bg[0],g-bg[1],b-bg[2]),cd=color?Math.hypot(r-color[0],g-color[1],b-color[2]):999,threshold=reference?Math.max(38,30+(noise?.[Math.floor(k/4)]||0)*3):58,strong=d>threshold||cd<+$('tol').value*.58,held=prior?.[at]&&d>threshold*.52;if(strong||held)raw[at]=1}for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){let n=0;for(let yy=-1;yy<=1;yy++)for(let xx=-1;xx<=1;xx++)n+=raw[(y+yy)*w+x+xx];if(raw[y*w+x]&&n>=4)mask[y*w+x]=1}let seed=Math.floor(h/2)*w+Math.floor(w/2);if(!mask[seed]){let found=-1;for(let r=1;r<Math.min(w,h)/2&&found<0;r++)for(let y=Math.max(0,Math.floor(h/2)-r);y<=Math.min(h-1,Math.floor(h/2)+r)&&found<0;y++)for(let x=Math.max(0,Math.floor(w/2)-r);x<=Math.min(w-1,Math.floor(w/2)+r);x++)if(mask[y*w+x]){found=y*w+x;break}seed=found}if(seed<0){spriteMaskState=null;return null}let keep=new Uint8Array(w*h),stack=[seed];keep[seed]=1;while(stack.length){let q=stack.pop(),x=q%w,y=Math.floor(q/w);for(let yy=-1;yy<=1;yy++)for(let xx=-1;xx<=1;xx++){let nx=x+xx,ny=y+yy,n=ny*w+nx;if(nx>0&&ny>0&&nx<w-1&&ny<h-1&&mask[n]&&!keep[n]){keep[n]=1;stack.push(n)}}}spriteMaskState={w,h,p:keep};for(let y=0;y<h;y++)for(let x=0;x<w;x++){let at=(y*w+x)*4;if(!keep[y*w+x])continue;let sx=left+x,sy=top+y,k=(sy*frame.W+sx)*4;out.data[at]=frame.p[k];out.data[at+1]=frame.p[k+1];out.data[at+2]=frame.p[k+2];out.data[at+3]=235}sc.putImageData(out,0,0);return{canvas:sprite,x:pos.x,y:pos.y,w:w/s,h:h/s}}
function waitFrame(){return new Promise(r=>v.requestVideoFrameCallback?r(v.requestVideoFrameCallback(()=>r())):setTimeout(r,10))}
$('analyze').onclick=async()=>{let rate=+$('rate').value,dt=1/rate,total=Math.ceil(v.duration*rate),prev=null,lastFrame=null,origin={...roi},head0=Math.atan2(front.y-(roi.y+roi.h/2),front.x-(roi.x+roi.w/2));data=[];$('analyze').disabled=true;v.pause();for(let i=0;i<total;i++){v.currentTime=Math.min(v.duration-.001,i*dt);await new Promise(r=>v.onseeked=r);let frame=grab(),guess=prev?{x:prev.x+(prev.vx||0)*dt,y:prev.y+(prev.vy||0)*dt}:{x:origin.x+origin.w/2,y:origin.y+origin.h/2},c=motionCar(lastFrame,frame,guess);if(c){let raw=bodyAngle(frame,c,prev?.heading??head0),cands=[raw,raw+Math.PI],heading=cands.reduce((a,b)=>Math.abs(norm(b-(prev?.heading??head0)))<Math.abs(norm(a-(prev?.heading??head0)))?b:a),speed=0,travel=prev?.travel??heading,vx=0,vy=0;if(prev){vx=(c.x-prev.x)/dt;vy=(c.y-prev.y)/dt;speed=Math.hypot(vx,vy);if(speed>1.2)travel=Math.atan2(vy,vx)}let delta=prev?norm(heading-travel):0;if(delta>Math.PI/2)delta-=Math.PI;if(delta<-Math.PI/2)delta+=Math.PI;let row={t:i*dt,x:c.x,y:c.y,heading,travel,speed,drift:delta*180/Math.PI,quality:c.n,vx,vy};row.sprite=captureSprite(frame,c);data.push(row);roi={x:c.x-roi.w/2,y:c.y-roi.h/2,w:roi.w,h:roi.h};prev=row}lastFrame=frame;if(i%Math.max(3,Math.round(rate/3))===0){$('progress').textContent=`解析中… ${Math.round((i+1)/total*100)}% / ${data.length} フレーム`;draw();await new Promise(r=>setTimeout(r,0))}}$('progress').textContent=`完了：${data.length}/${total} フレームを追跡（差分方式・${rate} fps）`;$('analyze').disabled=false;$('csv').disabled=$('png').disabled=$('webm').disabled=!data.length;render();draw()};
function render(){}
function scaleKmh(pxPerSecond){if(!front||!rear)return 0;let pxPerMm=Math.hypot(front.x-rear.x,front.y-rear.y)/+$('carLen').value;return pxPerSecond/pxPerMm*28*.0036}
$('csv').onclick=()=>{let s='time_s,x_px,y_px,heading_deg,travel_deg,drift_deg,speed_px_s,scale_speed_kmh,quality\n'+data.map(d=>[d.t,d.x,d.y,d.heading*180/Math.PI,d.travel*180/Math.PI,d.drift,d.speed,scaleKmh(d.speed),d.quality].map(n=>Number(n).toFixed(3)).join(',')).join('\n');download(new Blob([s],{type:'text/csv'}),'drift-dna.csv')};function download(b,n){if(b instanceof Promise){b.then(x=>download(x,n));return}let a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}async function saveVideo(b,n){let file=new File([b],n,{type:b.type||'video/mp4'}),share={files:[file],title:'DRIFT ECHO'};if(navigator.share&&navigator.canShare?.(share))try{await navigator.share(share);return true}catch(error){if(error?.name==='AbortError')return false}download(b,n);return true}
function paintAfterimages(ctx,time,fadeTail=true,opacity=1,extent=1){let endFade=opacity,idx=data.reduce((best,d,i)=>Math.abs(d.t-time)<Math.abs(data[best].t-time)?i:best,0);if($('visualMode').value==='chase'){let d=followerAt(time);if(d?.sprite){ctx.save();ctx.globalAlpha=.92*endFade;ctx.drawImage(d.sprite.canvas,d.sprite.x-d.sprite.w/2,d.sprite.y-d.sprite.h/2,d.sprite.w,d.sprite.h);ctx.restore()}return}let limit=trailLimit()*extent;if(limit<=0)return;let covered=0,seen=0,step=6-+$('trailDensity').value;for(let i=idx-1;i>=0;i--){covered+=Math.hypot(data[i+1].x-data[i].x,data[i+1].y-data[i].y);if(covered>limit)break;let d=data[i];if(!d.sprite||++seen%step)continue;ctx.save();ctx.globalAlpha=.72*(1-covered/limit)*endFade;ctx.drawImage(d.sprite.canvas,d.sprite.x-d.sprite.w/2,d.sprite.y-d.sprite.h/2,d.sprite.w,d.sprite.h);ctx.restore()}}
let paintAfterimagesBase=paintAfterimages;paintAfterimages=(ctx,time,fadeTail=true,opacity=1,extent=1)=>{paintAfterimagesBase(ctx,time,fadeTail,opacity,extent);if(!introOverlay)return;let alpha=Math.max(0,1-(performance.now()-introOverlay.start)/introOverlay.duration);if(!alpha){introOverlay=null;return}ctx.save();ctx.globalAlpha=alpha;ctx.drawImage(introOverlay.card,0,0);ctx.restore()};
$('trailLen').oninput=e=>{$('trailLenVal').textContent=`車体 ${e.target.value} 台分`;draw()};$('trailDensity').oninput=e=>{let labels=['極薄','かなり薄い','薄い','標準','濃い','連続写真'];$('trailDensityVal').textContent=labels[e.target.value];draw()};$('chaseDist').oninput=e=>{$('chaseDistVal').textContent=`${(+e.target.value/10).toFixed(1)} 秒前の走り`;draw()};function selectVisualMode(mode){$('visualMode').value=mode;['trail','chase'].forEach(x=>{$(x+'Tab').classList.toggle('active',x===mode);$(x+'Tab').setAttribute('aria-selected',x===mode)});$('trailSettings').classList.toggle('hidden',mode!=='trail');$('chaseSettings').classList.toggle('hidden',mode!=='chase');draw()}$('trailTab').onclick=()=>selectVisualMode('trail');$('chaseTab').onclick=()=>selectVisualMode('chase');$('visualMode').onchange=e=>selectVisualMode(e.target.value);
$('png').onclick=()=>{let c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;let z=c.getContext('2d');z.drawImage(v,0,0);paintAfterimages(z,v.currentTime,false);download(new Promise(r=>c.toBlob(r,'image/png')),'drift-afterimage.png')};
$('webm').onclick=async()=>{let mp4Types=['video/mp4;codecs=avc1.42E01E','video/mp4'],type=mp4Types.find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t));if(!type){state('このブラウザはMP4書き出しに未対応です。Safariまたは最新版Chromeで開いてください。');return}let rate=+$('rate').value,c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;let z=c.getContext('2d'),stream=c.captureStream(rate),rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:16000000}),chunks=[],oldRate=v.playbackRate;rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);let done=new Promise(r=>rec.onstop=r),frame=(_,meta)=>{z.drawImage(v,0,0);paintAfterimages(z,meta?.mediaTime??v.currentTime);if(!v.paused&&!v.ended)v.requestVideoFrameCallback? v.requestVideoFrameCallback(frame):requestAnimationFrame(frame)};rec.start();$('webm').disabled=true;state(`${rate}fps・等速MP4を書き出し中…`);v.currentTime=0;v.playbackRate=1;await new Promise(r=>v.onseeked=r);v.onended=()=>{z.drawImage(v,0,0);paintAfterimages(z,v.duration);rec.stop()};await v.play();if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(frame);else frame();await done;v.playbackRate=oldRate;download(new Blob(chunks,{type}),'drift-afterimage.mp4');$('webm').disabled=false;state('残像MP4を保存しました。')};
let preparedMp4=null;$('webm').onclick=async()=>{if(!preparedMp4){state('先に解析を開始して、MP4を準備してください。');return}state('共有シートで「ビデオを保存」を選ぶと、写真に保存できます。');let saved=await saveVideo(preparedMp4,'drift-afterimage.mp4');if(saved)state('動画の保存を完了しました。')};
async function analyzeAndExport(originalFile) {
  const rate = Number($('rate').value);
  const interval = 1 / rate;
  const origin = { ...roi };
  const initialHeading = Math.atan2(front.y - (roi.y + roi.h / 2), front.x - (roi.x + roi.w / 2));
  const type = ['video/mp4;codecs=avc1.42E01E', 'video/mp4'].find(
    mimeType => window.MediaRecorder?.isTypeSupported(mimeType)
  );

  v.pause();
  if (v.currentTime !== 0 || v.seeking) {
    const seeked = new Promise(resolve => v.addEventListener('seeked', resolve, { once: true }));
    v.currentTime = 0;
    await seeked;
  }
  v.playbackRate = 1;

  let exporter;
  let recordStart;
  let driveStart;
  let previous = null;
  let lastFrame = null;
  let lastSample = -Infinity;
  let animationFrame;
  let removeListeners = () => {};
  try {
    if (type) {
      const canvas = document.createElement('canvas');
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      const ctx = canvas.getContext('2d');
      const card = introCard(canvas);
      const stream = canvas.captureStream(rate);
      exporter = { canvas, ctx, stream };
      const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16000000 });
      exporter.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      exporter.done = new Promise(resolve => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/mp4' }));
        recorder.onerror = () => resolve(null);
      });
      recordStart = performance.now();
      recorder.start();
      await appendIntro(canvas, card);
      introOverlay = { card, start: null, duration: 1000 };
    }

    state('等速解析とMP4準備中…');
    await new Promise((resolve, reject) => {
      const onError = () => reject(v.error || new Error('Video playback failed'));
      v.addEventListener('ended', resolve, { once: true });
      v.addEventListener('error', onError, { once: true });
      removeListeners = () => {
        v.removeEventListener('ended', resolve);
        v.removeEventListener('error', onError);
      };

      function nextFrame() {
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick);
        else animationFrame = requestAnimationFrame(tick);
      }

      function tick(_, metadata) {
        if (v.ended || v.paused) return;
        try {
          const time = metadata?.mediaTime ?? v.currentTime;
          const shouldTrack = time - lastSample >= interval * .85;
          if (shouldTrack) {
            const frame = grab();
            const guess = previous
              ? { x: previous.x + (previous.vx || 0) * interval, y: previous.y + (previous.vy || 0) * interval }
              : { x: origin.x + origin.w / 2, y: origin.y + origin.h / 2 };
            const car = motionCar(lastFrame, frame, guess);
            if (car) {
              const priorHeading = previous?.heading ?? initialHeading;
              const axis = bodyAngle(frame, car, priorHeading);
              const heading = Math.abs(norm(axis - priorHeading)) <= Math.PI / 2 ? axis : axis + Math.PI;
              const vx = previous ? (car.x - previous.x) / interval : 0;
              const vy = previous ? (car.y - previous.y) / interval : 0;
              const speed = Math.hypot(vx, vy);
              const travel = speed > 1.2 ? Math.atan2(vy, vx) : previous?.travel ?? heading;
              let drift = previous ? norm(heading - travel) : 0;
              if (drift > Math.PI / 2) drift -= Math.PI;
              if (drift < -Math.PI / 2) drift += Math.PI;
              previous = { t: time, x: car.x, y: car.y, heading, travel, speed, drift: drift * 180 / Math.PI,
                quality: car.n, vx, vy, sprite: captureSprite(frame, car) };
              data.push(previous);
              roi = { ...roi, x: car.x - roi.w / 2, y: car.y - roi.h / 2 };
            }
            lastFrame = frame;
            lastSample = time;
            $('progress').textContent = `等速解析中… ${Math.round(time / v.duration * 100)}% / ${data.length} フレーム`;
          }
          if (exporter) {
            const now = performance.now();
            if (driveStart === undefined) {
              // Map source time zero onto the recorded canvas timeline.
              driveStart = Math.max(0, (now - recordStart) / 1000 - time);
              introOverlay.start = now;
            }
            exporter.ctx.drawImage(v, 0, 0);
            paintAfterimages(exporter.ctx, time);
          }
          if (shouldTrack) draw();
          nextFrame();
        } catch (error) {
          reject(error);
        }
      }
      v.play().then(nextFrame, reject);
    });

    let message = 'このブラウザではMP4を書き出せません。';
    if (exporter) {
      introOverlay = null;
      await fadeTrailOut(exporter.canvas, rate);
      await new Promise(resolve => appendEndCard(exporter.canvas, resolve));
      if (exporter.recorder.state !== 'inactive') exporter.recorder.stop();
      preparedMp4 = await exporter.done;
      if (!preparedMp4?.size || driveStart === undefined) {
        preparedMp4 = null;
        throw new Error('No recording of the source video');
      }
      // Keep the video available even if the source audio format is unsupported.
      $('progress').textContent = '元の音声を合成中…';
      try {
        const withAudio = await DriftAudio.addOriginalAudio(preparedMp4, originalFile, driveStart, v.duration);
        if (withAudio) preparedMp4 = withAudio;
        message = withAudio ? '音声付きの動画を保存できます。' : '元動画に音声トラックがありません。動画を保存できます。';
      } catch (error) {
        console.warn('Audio could not be added:', error);
        message = '元動画の音声を合成できませんでした。無音の動画を保存できます。';
      }
    }
    $('progress').textContent = message;
    $('csv').disabled = $('png').disabled = !data.length;
    render();
    draw();
  } finally {
    removeListeners();
    cancelAnimationFrame(animationFrame);
    clearPendingVideoFrames();
    v.pause();
    if (exporter?.recorder && exporter.recorder.state !== 'inactive') exporter.recorder.stop();
    exporter?.stream.getTracks().forEach(track => track.stop());
  }
}
async function buildBackground(){let origin=v.currentTime,frames=[],count=15;for(let i=0;i<count;i++){v.currentTime=Math.min(v.duration-.001,v.duration*(i+.5)/count);await new Promise(r=>v.onseeked=r);frames.push(grab());$('progress').textContent=`背景を生成中… ${i+1}/${count}`;await new Promise(r=>setTimeout(r,0))}let first=frames[0],out=new Uint8ClampedArray(first.p.length),noise=new Uint8Array(first.p.length/4),values=new Uint8Array(count),deviation=new Uint8Array(count);for(let k=0;k<out.length;k+=4){for(let c=0;c<3;c++){for(let i=0;i<count;i++)values[i]=frames[i].p[k+c];values.sort();out[k+c]=values[Math.floor(count/2)]}for(let i=0;i<count;i++)deviation[i]=Math.min(255,Math.abs(frames[i].p[k]-out[k])+Math.abs(frames[i].p[k+1]-out[k+1])+Math.abs(frames[i].p[k+2]-out[k+2]));deviation.sort();noise[k/4]=deviation[Math.floor(count/2)];out[k+3]=255}v.currentTime=origin;await new Promise(r=>v.onseeked=r);return{W:first.W,H:first.H,p:out,noise,scale:first.scale}}
function drawCleanBackground(ctx,width,height){if(!backgroundFrame)return false;if(!backgroundSurface){backgroundSurface=document.createElement('canvas');backgroundSurface.width=backgroundFrame.W;backgroundSurface.height=backgroundFrame.H;let image=backgroundSurface.getContext('2d').createImageData(backgroundFrame.W,backgroundFrame.H);image.data.set(backgroundFrame.p);backgroundSurface.getContext('2d').putImageData(image,0,0)}ctx.drawImage(backgroundSurface,0,0,width,height);return true}
function fadeTrailOut(canvas,rate){let z=canvas.getContext('2d'),lead=document.createElement('canvas');lead.width=canvas.width;lead.height=canvas.height;lead.getContext('2d').drawImage(v,0,0);return new Promise(resolve=>{let start=performance.now(),duration=900,hold=420,tick=()=>{let elapsed=performance.now()-start,progress=Math.min(1,elapsed/duration);z.clearRect(0,0,canvas.width,canvas.height);z.drawImage(lead,0,0);paintAfterimages(z,v.duration,false,1,1-progress);if(elapsed<duration+hold)setTimeout(tick,1000/rate);else resolve()};tick()})}
async function resetVideoForAnalysis(){if(!objectURL)return;v.pause();v.onended=null;v.removeAttribute('src');v.load();let loaded=new Promise(r=>v.addEventListener('loadedmetadata',r,{once:true}));v.src=objectURL;v.load();await loaded;v.currentTime=.01;await new Promise(r=>v.onseeked=r)}
function handTitle(x,W,y){x.save();x.translate(W/2,y);x.rotate(-.028);x.textAlign='center';x.fillStyle='#112f39';x.font=`italic 700 ${Math.max(28,W*.034)}px "Bradley Hand", "Comic Sans MS", cursive`;x.fillText('DRIFT ECHO',0,0);x.globalAlpha=.16;x.fillText('DRIFT ECHO',1.4,-.8);x.restore()}
function endCard(canvas){let W=canvas.width,H=canvas.height,card=document.createElement('canvas');card.width=W;card.height=H;let x=card.getContext('2d');x.fillStyle='#fdfcf8';x.fillRect(0,0,W,H);let glow=x.createRadialGradient(W*.5,H*.45,0,W*.5,H*.45,Math.max(W,H)*.72);glow.addColorStop(0,'#fff');glow.addColorStop(1,'#f3f0e7');x.fillStyle=glow;x.fillRect(0,0,W,H);for(let i=0;i<data.length;i+=3){let d=data[i];if(!d.sprite)continue;x.save();x.globalAlpha=.15+.24*i/Math.max(1,data.length);x.globalCompositeOperation='multiply';x.drawImage(d.sprite.canvas,d.sprite.x-d.sprite.w/2,d.sprite.y-d.sprite.h/2,d.sprite.w,d.sprite.h);x.restore()}handTitle(x,W,H*.92);return card}
function appendEndCard(canvas,finish){let card=endCard(canvas),last=document.createElement('canvas');last.width=canvas.width;last.height=canvas.height;last.getContext('2d').drawImage(canvas,0,0);let x=canvas.getContext('2d'),start=performance.now(),tick=()=>{let t=Math.min(1,(performance.now()-start)/500);x.clearRect(0,0,canvas.width,canvas.height);x.drawImage(last,0,0);x.globalAlpha=t;x.drawImage(card,0,0);x.globalAlpha=1;if(performance.now()-start<2000)setTimeout(tick,1000/30);else finish()};tick()}
function introCard(canvas){let W=canvas.width,H=canvas.height,card=document.createElement('canvas');card.width=W;card.height=H;let x=card.getContext('2d'),sprite=introSprite,heading=Math.atan2(front.y-rear.y,front.x-rear.x),w=Math.min(W*.42,(sprite?.w||roi.w)*2.3),h=(sprite?.h||roi.h)*w/(sprite?.w||roi.w),cx=W/2,cy=H*.47;x.fillStyle='#fdfcf8';x.fillRect(0,0,W,H);let glow=x.createRadialGradient(cx,cy,0,cx,cy,Math.max(W,H)*.6);glow.addColorStop(0,'#fff');glow.addColorStop(1,'#f0eee5');x.fillStyle=glow;x.fillRect(0,0,W,H);if(sprite){for(let i=3;i>0;i--){x.save();x.globalAlpha=.1*i;x.globalCompositeOperation='multiply';x.drawImage(sprite.canvas,cx-w/2-Math.cos(heading)*w*.13*i,cy-h/2-Math.sin(heading)*h*.13*i,w,h);x.restore()}x.drawImage(sprite.canvas,cx-w/2,cy-h/2,w,h)}handTitle(x,W,H*.84);return card}
function appendIntro(canvas,card){return new Promise(resolve=>{let x=canvas.getContext('2d'),start=performance.now(),tick=()=>{x.clearRect(0,0,canvas.width,canvas.height);x.drawImage(card,0,0);if(performance.now()-start<900)setTimeout(tick,1000/30);else resolve(card)};tick()})}
$('analyze').onclick = async () => {
  if (isAnalyzing) return;
  const fileInput = $('file');
  const originalFile = fileInput.files[0];
  if (!originalFile || !roi || !front || !rear) return;

  $('analyze').disabled = $('webm').disabled = fileInput.disabled = true;
  preparedMp4 = null;
  spriteMaskState = null;
  introOverlay = null;
  data = [];
  isAnalyzing = true;
  $('box').classList.remove('calibrate');
  clearPendingVideoFrames();
  try {
    state('動画を初期状態へ戻しています…');
    await resetVideoForAnalysis();
    state('動画から背景を生成中…');
    backgroundFrame = await buildBackground();
    await analyzeAndExport(originalFile);
    if (preparedMp4) state('完了しました。');
  } catch (error) {
    console.error(error);
    state('書き出しに失敗しました。もう一度お試しください。');
    $('progress').textContent = '';
  } finally {
    introOverlay = null;
    isAnalyzing = false;
    if (mode === 'tap') $('box').classList.add('calibrate');
    fileInput.disabled = false;
    $('webm').disabled = !preparedMp4;
    ready();
  }
};
})();
