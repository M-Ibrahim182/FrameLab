export const clamp=(n,a,b)=>Math.max(a,Math.min(n,b))
export function clock(seconds){
  const ms=Math.max(0,Math.round(seconds*1000))
  return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')
}
export function indices(start,end,step){
  if(!Number.isInteger(step)||step<1||end<start)throw Error('Choose a valid frame interval.')
  const n=1+Math.floor((end-start)/step)
  if(n>120)throw Error('Choose a shorter selection or sample every '+Math.ceil((end-start+1)/120)+' frames. Limit 120 images.')
  return Array.from({length:n},(_,i)=>start+i*step)
}
export function layout(count,w,h,sheet){
  const cols=sheet?Math.ceil(Math.sqrt(count)):1, rows=sheet?Math.ceil(count/cols):1
  const scale=Math.min(1,(sheet?384:540)/Math.max(w,h),4096/(cols*w),4096/(rows*h))
  return {cols,rows,w:Math.max(1,Math.floor(w*scale)),h:Math.max(1,Math.floor(h*scale))}
}
