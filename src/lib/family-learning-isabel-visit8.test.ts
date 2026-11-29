import { deepEqual, equal } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { asIsabelContent } from './family-learning-isabel.ts';
import { missionCondition, newMissionRun } from './family-learning-mission.ts';
const content = asIsabelContent(JSON.parse(readFileSync(new URL('../data/family-learning/content/isabel-workshop-v8.json', import.meta.url),'utf8')));
const mission = content.missions!.find(m => m.id === 'MISSION-IDA-CHICK-FEATHERS')!;
const ids = ['I86C-WAHL','I810-FUTTER','I812-KATZE'];
const now = '2026-11-29T00:00:00Z';
const paths: [string[], number[], string[]][] = [
  [['bench','wild','indoors'],[3,3,3],[]], [['bench','wild','garden'],[3,3,1],[]],
  [['bench','bread','indoors'],[1,3,3],[]], [['bench','bread','garden'],[1,3,1],[]],
  [['close','wild','indoors'],[2,1,3],[]], [['close','wild','garden'],[2,1,1],[]],
  [['close','bread','indoors'],[1,1,2],[ids[1]]], [['close','bread','garden'],[1,1,1],[ids[1],ids[2]]],
];
test('all three decisions and both options are covered by the eight routes',()=>{
 const care=mission.steps.filter(s=>s.decide?.consequence); deepEqual(care.map(s=>s.id),ids);
 care.forEach((s,i)=>deepEqual(new Set(s.decide!.options.map(o=>o.id)),new Set(paths.map(([p])=>p[i]))));
 equal(new Set(paths.map(([p])=>p.join('/'))).size,8);
});
for(const [choices,expected,deaths] of paths) test(choices.join(' / '),()=>{
 const run=newMissionRun(mission,'v9',now);
 ids.forEach((id,i)=>{run.facts[`${id}:choice`]={value:choices[i],label:choices[i],source:'answered',at:now};});
 const c=missionCondition(mission,run); deepEqual([c.bauch,c.waerme,c.schutz],expected);deepEqual(c.diedAt,deaths);
 equal(missionCondition(mission,run,'I86F-ACHTUNG').low,choices[0]==='close');
});

import {idaRequest,acceptedIdaReply} from './family-learning-ida.ts';
import {sha256Hex} from './family-learning-hash.ts';
import {narrationCatalog} from './family-learning-narration.ts';
import {pinPreviousVoices} from './family-narration-voices.ts';
import {resolveLineVoice} from './family-narration-store.ts';
test('Ida: at most three alternating replies; cannot display missing, stale or other-child replies',()=>{
 const c={role:'child',via:'typed',text:'Die Federn sind noch kurz.'} as const;
 const a={role:'nokt',via:'typed',text:'Was siehst du an den Flügeln?'} as const;
 const req=idaRequest([c,a,c,a,c])!;equal(req.request.context.lastTurn,true);equal(idaRequest([c,a,c,a,c,a,c]),null);equal(idaRequest([c,c,c]),null);
 const text=JSON.stringify({say:'Die langen Schwungfedern wachsen noch.',close:true});
 const receipt={sub:'isabel',sid:'learn',key:'fictional-turn',req:req.reqHash,res:sha256Hex(text),iat:0,mdl:'fictional',run:'fixture'};
 const input={receipt,turnId:receipt.key,reqHash:req.reqHash,text,lastTurn:true};
 equal(acceptedIdaReply(input)?.close,true);for(const invalid of [null,{...receipt,sub:'santiago'},{...receipt,res:'wrong'},{...receipt,key:'other'},{...receipt,req:'earlier'}]) equal(acceptedIdaReply({...input,receipt:invalid}),null);
});
test('five fairy lines in Hannah, including the return visit; Ida fallback present and distinct',()=>{
 const rows=pinPreviousVoices(narrationCatalog(content).map(l=>({...l,child:'isabel'})),content);
 const fairy=rows.filter(l=>l.voice==='waldfee');equal(fairy.length,5);
 for(const l of fairy)equal(resolveLineVoice(l,{})?.voiceId,'iyscHPBBWOqnjHpyGETU');
 const f=mission.steps.find(s=>s.id==='I83-FRAGE')!.live!.fallback[0].text;
 equal(rows.filter(l=>l.text===f && l.voice!=='waldfee').length,1);
});

import {bubbleLine,missionNarration} from './family-learning-narration.ts';
test('recorded Ida: question first, no microphone invitation; only the next tap gives the explanation, with matching bubble',()=>{
 const page=mission.steps.find(s=>s.id==='I83-FRAGE')!;const fallback=page.live!.fallback[0].text;
 const beat={id:page.id,kind:'story',status:'active',intro:page.intro,done:page.done,idaFallback:fallback};
 const view={...mission,active:beat};
 deepEqual(missionNarration(view as never)?.lines.map(l=>l.text),[page.intro[0].text]);equal(bubbleLine(beat as never),page.intro[0].text);
 beat.status='done';equal(missionNarration(view as never)?.lines[0].text,fallback);equal(bubbleLine(beat as never),fallback);
});
