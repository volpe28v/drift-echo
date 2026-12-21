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
   const oldStart=outputSourceStart;
   document.body.append(panel);
   outputVideo.pause();
   replayClock.pause();
   panel.demoClock={duration:12, currentTime:0, playbackRate:1, paused:true,
     play(){this.paused=false}, pause(){this.paused=true}};
   outputSourceStart=0;
   driveReplayViewer.setCourse(()=>course,{W:600,H:400,scale:1,p:g.getImageData(0,0,600,400).data});
   const hidden=[...panel.querySelectorAll('[data-place=save]')];
   hidden.push($('replayRealColor').closest('label'));hidden.forEach(e=>e.hidden=true);
   panel.addEventListener('toggle',function restore(){
     if(panel.open)return;
     panel.removeEventListener('toggle',restore);
     panel.demoClock=null;
     outputSourceStart=oldStart;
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
