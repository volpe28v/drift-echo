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
   const samples=[], duration=8, frames=duration*30;
   // Time by distance, accelerating out of each loop towards the crossover.
   const arc=[0], step=Math.PI*2/1440;
   for(let j=1;j<=1440;j++){
     const a=(j-.5)*step;
     const distance=Math.hypot(194*Math.cos(a),190*Math.cos(2*a))*step;
     arc.push(arc[j-1]+distance/(1+.38*Math.cos(a)**4));
   }
   let j=1;
   for(let i=0;i<=frames;i++){
     const target=arc[1440]*i/frames;
     while(j<1440 && arc[j]<target) j++;
     const a=(j-1+(target-arc[j-1])/(arc[j]-arc[j-1]))*step;
     const x=300+194*Math.sin(a),y=200+95*Math.sin(2*a);
     const tangent=Math.atan2(190*Math.cos(2*a),194*Math.cos(a))*180/Math.PI;
     const drift=56*Math.tanh(3.7*Math.sin(a+.08))*(1-.22*Math.cos(a)**4);
     samples.push({x,y,t:i/30,travel:tangent*replayRadians,heading:(tangent-drift)*replayRadians});
     if(i)g.lineTo(x,y);else g.moveTo(x,y);
   }
   g.lineJoin='round';
   for(const [width,color] of [[108,'#cbc4af'],[102,'#34373a']]){
     g.lineWidth=width;g.strokeStyle=color;g.stroke();
   }
   // Analytic samples have no tracking noise. Pad both ends for the driver's gaze and suspension.
   const padded=Array.from({length:frames+121},(_,k)=>{
     const i=k-60, p=samples[(i+frames)%frames];
     return {t:i/30,x:(p.x-300)/40,z:(p.y-200)/40,heading:p.heading,travel:p.travel,stopped:false};
   });
   const points=addReplayChassis(addReplayFollow(addReplayOnboardGaze(padded))).slice(60,61+frames);
   const course={points,path:replayCoursePath(points),origin:{x:300,y:200},carLength:40,projection:null,
     carScale:1,duration,paint:replayPaintPalette(),breadth:.46};
   const oldStart=outputSourceStart, previousCar=readEditEffects();
   document.body.append(panel);
   outputVideo.pause();
   replayClock.pause();
   panel.demoClock={duration, currentTime:0, playbackRate:1, paused:true,
     play(){this.paused=false}, pause(){this.paused=true}};
   outputSourceStart=0;
   driveReplayViewer.setCourse(()=>course,{W:600,H:400,scale:1,p:g.getImageData(0,0,600,400).data}, {amount:1.35,startAngle:21,dust:false});
   const hidden=[...panel.querySelectorAll('[data-place=save]')];
   hidden.push($('replayRealColor').closest('label'));hidden.forEach(e=>e.hidden=true);
   panel.addEventListener('toggle',function restore(){
     if(panel.open)return;
     panel.removeEventListener('toggle',restore);
     panel.demoClock=null;
     outputSourceStart=oldStart;
     hidden.forEach(e=>e.hidden=false);
     driveReplayViewer.setCourse(null);
     panel.restorePaint(previousCar.replayPaintId);
     driveReplayViewer.setCarType(previousCar.replayCarType);
     driveReplayViewer.setRealColor(previousCar.replayRealColor);
     parent.insertBefore(panel,next);
   });
   enterGarage();
 };
 new MutationObserver(()=>$('demoLanding').hidden=!!replayClockUrl).observe(replayClock,{attributes:true,attributeFilter:['src']});
}
const page=html.replace('<body>',()=>'<body>'+landing)
  .replace('const replayUnlocked = (() => {','const replayUnlocked = (() => {return true;')
  .replace('// GARAGE_DEMO',()=>'('+demo+')();');
writeFileSync(process.argv[2] ?? 'outputs/DriftEcho-Garage.html',page);
