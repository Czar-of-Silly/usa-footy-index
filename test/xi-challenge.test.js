const test=require('node:test');
const assert=require('node:assert/strict');
const src=require('../src/data/build-your-xi.mjs');
const {XI_PREVIEW_ORIGIN,makeXIPlayerIndex,xiMatchFromSearch,xiMatchPath,xiPreviewMatchUrl,xiSlots}=src;
const formation='4-3-3',mode='club',season=2026;
const roster=xiSlots(formation).flatMap(({group},i)=>[1,2].map((side,j)=>({
  id:side*100+i,name:'Player '+side+' '+(i+1),position:group,team:'C'+(10+i+j),mins:300,rosterConfirmed:true,
})));
const index=makeXIPlayerIndex(roster,{current:true});
const xi=(side)=>({formation,mode,slots:Array.from({length:11},(_,i)=>'player-'+side+'-'+(i+1))});
const original=xi(1),reply=xi(2);
const parse=(path,year=season,options)=>xiMatchFromSearch(new URL(path,'https://usfootyindex.com').search,year,index,options);

test('XI challenge invitation and completed comparison restore distinct fan selections',()=>{
  const a=xiMatchPath(season,original),b=xiMatchPath(season,original,reply);
  assert.match(a,/formation=4-3-3&challenge=club&versus=/);
  assert.doesNotMatch(a,/&xi=/);
  const invite=parse(a),comparison=parse(b);
  assert.deepEqual(invite.opponent.slots,original.slots);assert.equal(invite.reply,null);
  assert.deepEqual(comparison.opponent.slots,original.slots);assert.deepEqual(comparison.reply.slots,reply.slots);
  assert.equal(comparison.reply.mode,original.mode);
  assert.equal(comparison.reply.formation,original.formation);
  assert.deepEqual(parse(xiMatchPath(season,original,original)).reply.slots,original.slots,'fans can agree on some or all selections');
});

test('XI challenges reject stale, invalid, or tampered lineups rather than presenting partial challenges',()=>{
  const url=xiMatchPath(season,original,reply);
  assert.equal(parse(url,2025),null);
  assert.equal(parse(url,season,{allowClubChallenge:false}),null);
  assert.equal(parse(url+'&versus=other'),null);
  assert.equal(parse(url+'&challenge=club'),null);
  assert.equal(parse(url+'&season=2026'),null);
  assert.equal(parse(url+'&xi=another'),null);
  assert.equal(parse(url.replace('player-1-1','unknown-player')),null);
  assert.equal(parse(url.replace('player-1-1','player-1-2')),null);
  assert.equal(parse(url.replace('player-2-1','player-2-11')),null);
  assert.equal(parse(url.replace('player-2-1','player-1-11')),null);
  assert.equal(parse(url.replace('player-1-2','player-2-2')),null,'club duplicates get rejected');
  assert.equal(parse(url.replace('player-1-2','')),null);
  assert.equal(parse(url.replace('challenge=club','challenge=picks')),null);
  assert.equal(xiMatchPath(season,original,{...reply,mode:'open'}),null);
  assert.equal(xiMatchPath(season,original,{...reply,formation:'4-4-2'}),null);
  assert.equal(xiMatchPath(season,{...original,slots:original.slots.slice(1)}),null);
});

test('only the exact owner preview origin gets a separate tester link',()=>{
  const path=xiMatchPath(season,original);
  assert.equal(xiPreviewMatchUrl(XI_PREVIEW_ORIGIN,season,original),XI_PREVIEW_ORIGIN+path);
  assert.equal(xiPreviewMatchUrl('https://usfootyindex.com',season,original),null);
  assert.equal(xiPreviewMatchUrl(XI_PREVIEW_ORIGIN+'.example.test',season,original),null);
  assert.equal(xiPreviewMatchUrl('https://other.chatgpt.site',season,original),null);
});
