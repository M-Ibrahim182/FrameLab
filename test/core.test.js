import test from 'node:test'
import assert from 'node:assert/strict'
import {indices,layout,clock,clamp} from '../src/core.js'
test('time rounding carries to minutes',()=>assert.equal(clock(59.9999),'01:00.000'))
test('subsecond time is padded',()=>assert.equal(clock(.005),'00:00.005'))
test('inclusive ranges use whole frame indices',()=>assert.deepEqual(indices(27,37,2),[27,29,31,33,35,37]))
test('one frame works',()=>assert.deepEqual(indices(12,12,4),[12]))
test('bad strides and oversized jobs fail early',()=>{
  for(const v of [0,-1,.5,NaN])assert.throws(()=>indices(1,4,v))
  assert.throws(()=>indices(0,120,1))
})
test('sprite sheets wrap and stay under the pixel cap',()=>{
  assert.deepEqual(layout(6,1280,720,true),{cols:3,rows:2,w:384,h:216})
  for(const [w,h] of [[3840,2160],[2160,3840],[400,400]]){
    const l=layout(120,w,h,true)
    assert(l.w*l.cols<=4096&&l.h*l.rows<=4096&&l.cols*l.rows>=120)
  }
})
test('no upscaling and bounds for scrubbing',()=>{
  assert.equal(layout(50,320,240,false).w,320)
  assert.equal(clamp(500,0,143),143)
})
