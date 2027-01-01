import {Input,BlobSource,MP4,WEBM,QTFF,MATROSKA,EncodedPacketSink,CanvasSink} from 'mediabunny'
import {GIFEncoder,quantize,applyPalette} from 'gifenc'
import {clamp,clock,indices,layout} from './core.js'

const $=id=>document.getElementById(id),screen=$('screen'),ctx=screen.getContext('2d')
const modes=[...document.querySelectorAll('[data-mode]')]
let clip, pos=0, lo=0, hi=0, mode='clean', pinned=null, busy=false, playing=false
let job=0, notice, drawing=false, pending=false, lastDraw=-1
const monitor=$('monitor')
$('full').hidden=!document.fullscreenEnabled
async function fullscreen(){
  if(!document.fullscreenEnabled)return
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await monitor.requestFullscreen()
  }catch{tell('Fullscreen is unavailable here.')}
}
$('full').onclick=fullscreen
document.addEventListener('fullscreenchange',()=>$('full').setAttribute('aria-pressed',String(!!document.fullscreenElement)))
let zoom=1, dx=0, dy=0, drag
function position(scale=zoom){
  zoom=clamp(scale,1,8)
  const w=screen.clientWidth,h=screen.clientHeight
  const fit=Math.min(w/screen.width,h/screen.height)
  const mx=Math.max(0,(fit*screen.width*zoom-w)/2), my=Math.max(0,(fit*screen.height*zoom-h)/2)
  dx=clamp(dx,-mx,mx);dy=clamp(dy,-my,my)
  screen.style.transform='translate('+dx+'px,'+dy+'px) scale('+zoom+')'
  screen.classList.toggle('pan',zoom>1)
  $('fit').textContent=zoom===1?'Fit':zoom+'×'
}
$('less').onclick=()=>position(zoom/2)
$('more').onclick=()=>position(zoom*2)
$('fit').onclick=()=>position(1)
screen.onpointerdown=e=>{
  if(zoom===1)return
  screen.setPointerCapture(e.pointerId)
  drag=[e.clientX-dx,e.clientY-dy]
}
screen.onpointermove=e=>{
  if(!drag||!screen.hasPointerCapture(e.pointerId))return
  dx=e.clientX-drag[0];dy=e.clientY-drag[1];position()
}
screen.onlostpointercapture=()=>drag=null
new ResizeObserver(()=>position()).observe(screen)
function tell(message,ms=4300){
  clearTimeout(notice)
  $('toast').textContent=message
  $('toast').hidden=false
  if(ms)notice=setTimeout(()=>$('toast').hidden=true,ms)
}
function lock(flag){
  busy=flag
  document.querySelectorAll('main button,main input,main select,#sample,#open').forEach(el=>el.disabled=flag)
}
function error(e){console.error(e);tell(e.message||'Unable to read video. Try another clip.')}
function make(w,h){
  const c=document.createElement('canvas')
  c.width=w;c.height=h;return c
}
function endTime(i){return clip.times[i+1]??clip.end}
function refresh(){
  $('clock').textContent=clock(clip.times[pos]-clip.times[0])
  $('number').value=pos+1
  $('seek').value=pos
}
function spec(){
  if(!clip || $('stride').hidden)return
  try{
    const list=indices(lo,hi,Number($('step').value)), sheet=$('format').value==='sheet'
    const {cols,rows,w,h}=layout(list.length,screen.width,screen.height,sheet)
    $('spec').textContent=list.length+' images · '+(cols*w)+' × '+(rows*h)+(sheet?' · '+cols+' columns':' · loop')
  }catch(e){$('spec').textContent=e.message}
}
$('step').oninput=spec
function selection(){
  spec()
  $('in').querySelector('strong').textContent=lo+1
  $('out').querySelector('strong').textContent=hi+1
  $('region').style.left=100*lo/clip.times.length+'%'
  $('region').style.width=100*(hi-lo+1)/clip.times.length+'%'
  $('rangeText').textContent=(hi-lo+1)+' frames · '+(endTime(hi)-clip.times[lo]).toFixed(3)+' s loop'
}
function pin(){
  if(!clip||busy)return
  pause()
  pinned=pos
  $('pin').querySelector('span').textContent='Pinned #'+(pos+1)+' · Replace'
  tell('Frame '+(pos+1)+' pinned. Step to another frame to compare.')
  switchMode('split')
}
function switchMode(name){
  if(!clip||busy)return
  pause()
  mode=name
  if(mode==='split'&&pinned===null){
    pinned=Math.max(0,pos-1)
    $('pin').querySelector('span').textContent='Pinned #'+(pinned+1)+' · Replace'
  }
  for(const btn of modes)btn.setAttribute('aria-pressed',btn.dataset.mode===mode)
  $('extra').hidden=mode==='clean'
  $('amountLabel').textContent=mode==='split'?'Wipe · pinned left / current right':mode==='trail'?'Trail opacity · last 5 frames':'Previous frame opacity'
  $('amount').value=mode==='split'?50:45
  go(pos)
}
function blend(current,prior){
  ctx.globalAlpha=1
  ctx.drawImage(current,0,0)
  const value=Number($('amount').value)/100
  if(mode==='split'&&prior.length){
    const x=Math.round(value*screen.width)
    ctx.save();ctx.beginPath();ctx.rect(0,0,x,screen.height);ctx.clip()
    ctx.drawImage(prior[0],0,0);ctx.restore()
    if(x>0&&x<screen.width){ctx.fillStyle='#bafa69';ctx.fillRect(x,0,Math.ceil(screen.width/650),screen.height)}
  }else if(mode!=='clean'){
    prior.forEach((img,i)=>{
      ctx.globalAlpha=value*(i+1)/prior.length
      ctx.drawImage(img,0,0)
    })
    ctx.globalAlpha=1
  }
}
const depth=()=>mode==='trail'?5:mode==='onion'?1:0
async function canvasAt(c,i){
  const sample=await c.sink.getCanvas(c.times[i])
  if(!sample)throw Error('The decoder could not read frame '+(i+1))
  return sample.canvas
}
async function before(c,i){
  if(mode==='split')return [await canvasAt(c,pinned)]
  const out=[]
  if(depth()&&i>0){
    for await(const f of c.sink.canvasesAtTimestamps(c.times.slice(Math.max(0,i-depth()),i)))if(f)out.push(f.canvas)
  }
  return out
}
// Coalesce rapid scrubbing. Only the newest request may paint the monitor.
async function draw(){
  if(drawing)return
  drawing=true
  try{
    while(pending&&!playing&&!busy){
      pending=false
      const token=job,c=clip,i=pos
      try{
        const previous=await before(c,i)
        if(job!==token)continue
        const current=await canvasAt(c,i)
        if(job!==token)continue
        blend(current,previous);lastDraw=i
      }catch(e){if(job===token)error(e)}
    }
  }finally{drawing=false}
}
function pause(){
  job++;playing=false;pending=false
  $('play').setAttribute('aria-label','Play')
  $('symbol').setAttribute('d','M7 4v16l13-8Z')
}
function go(i){
  if(!clip||busy)return
  pause()
  pos=clamp(Math.round(i),0,clip.times.length-1)
  refresh();lastDraw=-1;pending=true;draw()
}
async function play(){
  if(!clip||busy)return
  if(playing){go(pos);return}
  pause()
  const token=job,c=clip
  playing=true
  $('symbol').setAttribute('d','M6 4h4v16H6zM14 4h4v16h-4z')
  $('play').setAttribute('aria-label','Pause')
  try{
    let start=pos<lo||pos>=hi?lo:pos
    while(job===token){
      const prior=await before(c,start)
      if(job!==token)return
      let i=start,base
      const rate=Number($('speed').value)
      for await(const f of c.sink.canvasesAtTimestamps(c.times.slice(start,hi+1))){
        if(job!==token)return
        if(!f)throw Error('Missing frame.')
        base??=performance.now()
        const wait=base+1000*(c.times[i]-c.times[start])/rate-performance.now()
        if(wait>1)await new Promise(r=>setTimeout(r,Math.min(wait,30000)))
        if(job!==token)return
        pos=i;refresh();blend(f.canvas,prior);lastDraw=i
        if(depth()){prior.push(f.canvas);if(prior.length>depth())prior.shift()}
        i++
      }
      if(job!==token)return
      await new Promise(r=>setTimeout(r,Math.max(10,Math.min(30000,(endTime(hi)-c.times[hi])*1000/rate))))
      start=lo
    }
  }catch(e){if(job===token){pause();error(e)}}
}
async function thumbs(c){
  const count=matchMedia('(max-width:760px)').matches?6:11
  const times=Array.from({length:count},(_,i)=>c.times[Math.floor((i+.5)*c.times.length/count)])
  const sink=new CanvasSink(c.track,{width:180})
  try{
    for await(const f of sink.canvasesAtTimestamps(times)){
      if(clip!==c)return
      const el=make(180,102)
      if(f)el.getContext('2d').drawImage(f.canvas,0,0,180,102)
      $('thumbs').append(el)
    }
  }catch(e){if(c===clip)console.warn('Thumbnail preview unavailable')}
}
async function load(file){
  if(busy)return
  pause();lock(true)
  $('loading').hidden=false
  let input
  try{
    const demo=!file
    if(!file){
      const res=await fetch('shift.mp4')
      if(!res.ok)throw Error('Demo unavailable. Open a local video.')
      file=new File([await res.blob()],'Night Shift.mp4',{type:'video/mp4'})
    }
    if(!window.VideoDecoder)throw Error('Video decoding requires a recent browser and HTTPS or localhost.')
    input=new Input({source:new BlobSource(file),formats:[MP4,QTFF,WEBM,MATROSKA]})
    const track=await input.getPrimaryVideoTrack()
    if(!track||!await track.canDecode())throw Error('Unsupported video codec. Try H.264 MP4 or VP9 WebM.')
    const w=await track.getDisplayWidth(),h=await track.getDisplayHeight()
    if(w*h>9000000)throw Error('Choose a video up to 9 megapixels per frame.')
    const ts=[]
    let end=-Infinity
    for await(const p of new EncodedPacketSink(track).packets(undefined,undefined,{metadataOnly:true})){
      if(ts.length>=360000)throw Error('Choose a shorter video (360,000 frames maximum).')
      ts.push(p.timestamp)
      end=Math.max(end,p.timestamp+p.duration)
    }
    const times=[...new Set(ts)].sort((a,b)=>a-b)
    const n=times.length
    if(!n)throw Error('No video frames found.')
    if(!(end>times[n-1]))end=times[n-1]+(n>1?times[n-1]-times[n-2]:1/24)
    const candidate={input,track,times,end,sink:new CanvasSink(track),name:file.name.replace(/\.[^.]+$/,'')}
    const i=demo?Math.min(16,n-1):0
    const first=await canvasAt(candidate,i)
    clip?.input.dispose()
    clip=candidate;input=null
    screen.width=w;screen.height=h;position(1)
    pos=i;lo=0;hi=n-1;pinned=null
    $('pin').querySelector('span').textContent='Pin for comparison'
    $('name').textContent=file.name
    const duration=end-times[0]
    $('meta').textContent=w+' × '+h+'  /  '+Number((n/duration).toFixed(2))+' fps avg'
    $('total').textContent='/ '+n
    $('number').max=n;$('seek').max=n-1
    $('duration').textContent=clock(duration)
    $('ticks').replaceChildren()
    for(let k=0;k<7;k++){
      const t=document.createElement('span')
      t.textContent=clock(times[Math.round(k*(n-1)/6)]-times[0])
      $('ticks').append(t)
    }
    $('thumbs').replaceChildren()
    $('step').value=Math.max(1,Math.ceil(n/72))
    selection();refresh();lock(false)
    ctx.drawImage(first,0,0)
    switchMode('clean');thumbs(clip)
  }catch(e){
    input?.dispose()
    if(!clip)$('name').textContent='Open a local video'
    error(e)
  }finally{$('loading').hidden=true;lock(false)}
}
function download(blob,suffix){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download=clip.name+'-'+suffix;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function png(c){
  return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Could not encode PNG.'))))
}
async function save(){
  if(!clip||busy)return
  pause()
  const type=$('format').value
  if(type==='view'&&lastDraw!==pos){go(pos);tell('Wait for the frame to finish drawing, then export again.');return}
  lock(true)
  try{
    if(['png','webp','view'].includes(type)){
      const out=make(screen.width,screen.height)
      out.getContext('2d').drawImage(type==='view'?screen:await canvasAt(clip,pos),0,0)
      if(type==='webp'){
        const blob=await new Promise(resolve=>out.toBlob(resolve,'image/webp',.92))
        if(blob?.type!=='image/webp')throw Error('This browser cannot encode WebP. Choose PNG.')
        download(blob,'frame-'+(pos+1)+'.webp')
      }else download(await png(out),(type==='view'?mode:'frame')+'-'+(pos+1)+'.png')
    }else{
      const list=indices(lo,hi,Number($('step').value)),sheet=type==='sheet'
      const {w,h,cols,rows}=layout(list.length,screen.width,screen.height,sheet)
      const out=make(w*cols,h*rows),g=out.getContext('2d',{willReadFrequently:!sheet})
      const gif=sheet?null:GIFEncoder()
      let j=0
      for await(const f of clip.sink.canvasesAtTimestamps(list.map(i=>clip.times[i]))){
        if(!f)throw Error('Missing frame. Try a shorter range.')
        g.drawImage(f.canvas,j%cols*w,sheet?Math.floor(j/cols)*h:0,w,h)
        if(gif){
          const pixels=g.getImageData(0,0,w,h).data
          const palette=quantize(pixels,128)
          const delay=((clip.times[list[j+1]]??endTime(hi))-clip.times[list[j]])*1000
          gif.writeFrame(applyPalette(pixels,palette),w,h,{palette,delay:clamp(delay,20,655350),repeat:0})
        }
        tell('Rendering '+(++j)+' / '+list.length,0)
        await new Promise(r=>setTimeout(r,0))
      }
      if(sheet)download(await png(out),'sheet-'+cols+'x'+rows+'-'+w+'x'+h+'.png')
      else{gif.finish();download(new Blob([gif.bytes()],{type:'image/gif'}),'loop.gif')}
    }
    tell('Export ready.')
  }catch(e){error(e)}finally{lock(false)}
}
$('format').onchange=()=>{
  const t=$('format').value
  $('stride').hidden=['png','view','webp'].includes(t)
  spec()
  $('save').querySelector('span').textContent=t==='gif'?'Export GIF':t==='sheet'?'Export sprite sheet':t==='webp'?'Export WebP':'Export PNG'
}
$('save').onclick=save
$('open').onclick=()=>$('file').click()
$('file').onchange=e=>{const f=e.target.files[0];if(f)load(f);e.target.value=''}
$('sample').onclick=()=>load()
$('help').onclick=()=>$('keys').showModal()
$('close').onclick=()=>$('keys').close()
for(const b of modes)b.onclick=()=>switchMode(b.dataset.mode)
$('amount').oninput=()=>go(pos)
$('prev').onclick=()=>go(pos-1)
$('next').onclick=()=>go(pos+1)
$('speed').onchange=()=>{if(playing){pause();play()}}
$('play').onclick=play
$('pin').onclick=pin
$('number').onchange=e=>go(Number(e.target.value)-1)
$('number').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
$('seek').oninput=e=>go(Number(e.target.value))
$('in').onclick=()=>{if(clip){pause();lo=pos;hi=Math.max(hi,lo);selection()}}
$('out').onclick=()=>{if(clip){pause();hi=pos;lo=Math.min(hi,lo);selection()}}
$('clear').onclick=()=>{if(clip){pause();lo=0;hi=clip.times.length-1;selection()}}
window.onkeydown=e=>{
  if(!clip||busy||$('keys').open||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input:not(#seek),select'))return
  const step=e.shiftKey?10:1
  const action={f:fullscreen,' ':play,arrowleft:()=>go(pos-step),arrowright:()=>go(pos+step),home:()=>go(0),end:()=>go(clip.times.length-1),p:pin,i:$('in').onclick,o:$('out').onclick}[e.key.toLowerCase()]
  if(action){e.preventDefault();action()}
}
window.ondragover=e=>{e.preventDefault();document.body.classList.add('drag')}
window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')}
window.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');const f=e.dataTransfer.files[0];if(f&&!busy)load(f)}
document.onvisibilitychange=()=>{if(document.hidden&&playing)pause()}
load()
