const test=require('node:test'),assert=require('node:assert/strict'),{inspect}=require('../assets/multimodal-architecture.js');
test('独立尺寸和placeholder替换',()=>{const a=inspect();assert.deepEqual(a.cropOriginYX,[0,84]);assert.equal(a.selectedVision,(336/14)**2);assert.equal(a.mergedPositions,21-1+576);assert.deepEqual(inspect('portrait').cropOriginYX,[84,0]);});
test('冻结与窗口独立',()=>{assert.equal(inspect().trainable.language,0);assert.equal(inspect('square','instruction').trainable.language,6738939904);const a=inspect('landscape','alignment',3800);assert.equal(a.mergedPositions,4376);assert.equal(a.fitsContext,false);});
test('bad shapes rejected',()=>{assert.throws(()=>inspect('unknown'));assert.throws(()=>inspect('square','alignment',0));});
