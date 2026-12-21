import {readFileSync,writeFileSync} from 'node:fs';
const html=readFileSync('outputs/drift-dna.html','utf8');
const landing=readFileSync('src/garage-landing.html','utf8').trim();
function demo(){
 const btn=$('launchDemo');btn.disabled=false;btn.textContent='▶　デモ走行を始める';
 const panel=$('driveReplay'), parent=panel.parentNode, next=panel.nextSibling;
 btn.onclick=()=>{
   const c=document.createElement('canvas');c.width=600;c.height=400;
   const g=c.getContext('2d');
   g.fillStyle='#4a4947';g.fillRect(0,0,600,400);
   const samples=[];
   for(let i=0;i<=360;i++){
     const a=i*Math.PI/180,x=300+194*Math.sin(a),y=200+95*Math.sin(2*a);
     samples.push({x,y,t:i/30,trackingValid:true,replayHeading:Math.atan2(190*Math.cos(2*a),194*Math.cos(a))*180/Math.PI-32*Math.sin(a)});
     if(i)g.lineTo(x,y);else g.moveTo(x,y);
   }
   g.lineJoin='round';
   for(const [width,color] of [[108,'#cbc4af'],[102,'#34373a']]){
     g.lineWidth=width;g.strokeStyle=color;g.stroke();
   }
   const course=createReplayCourse(samples,null,{box:{x:280,y:190,w:40,h:20},shape:{length:40,breadth:20},heading:0},600,400,12);
   const wav=new Uint8Array(44+12*8000);wav.fill(128,44);
   const header=new DataView(wav.buffer);
   wav.set(new TextEncoder().encode('RIFF    WAVEfmt '));wav.set(new TextEncoder().encode('data'),36);
   for(const [k,v] of [[4,wav.length-8],[16,16],[20,65537],[24,8000],[28,8000],[32,524289],[40,wav.length-44]])header.setUint32(k,v,true);
   const src=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
   const old=[replayClock.getAttribute('src'),outputSourceStart];
   document.body.append(panel);
   replayClock.src=src;replayClock.loop=true;outputSourceStart=0;
   driveReplayViewer.setCourse(()=>course,{W:600,H:400,scale:1,p:g.getImageData(0,0,600,400).data});
   const hidden=[...panel.querySelectorAll('[data-place=save]')];
   hidden.push($('replayRealColor').closest('label'));hidden.forEach(e=>e.hidden=true);
   panel.addEventListener('toggle',function restore(){
     if(panel.open)return;
     panel.removeEventListener('toggle',restore);
     replayClock.pause();replayClock.loop=false;replayClock.removeAttribute('src');replayClock.load();URL.revokeObjectURL(src);
     outputSourceStart=old[1];if(old[0])replayClock.src=old[0];
     hidden.forEach(e=>e.hidden=false);
     driveReplayViewer.setCourse(null);parent.insertBefore(panel,next);
   });
   enterGarage();
 };
 new MutationObserver(()=>$('demoLanding').hidden=!!replayClockUrl).observe(replayClock,{attributes:true,attributeFilter:['src']});
}
const page=html.replace('<body>',()=>'<body>'+landing)
  .replace('const replayUnlocked = (() => {','const replayUnlocked = (() => {return true;')
  .replace('// GARAGE_DEMO',()=>'('+demo+')();');
writeFileSync(process.argv[2] ?? 'outputs/DriftEcho-Garage.html',page);
