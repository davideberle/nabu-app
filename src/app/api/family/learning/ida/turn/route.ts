import {reserveIdaVoice} from '@/lib/family-learning-ida-budget';
import {getDb} from '@/lib/db';
import {synthesizeChildSpeech} from '@/lib/family-tts';
import { createHmac } from 'node:crypto';
import {adultIdaScope} from '@/lib/family-learning-ida-scope';
import {NO_STORE,refuse} from '@/lib/family-learning-auth';
import {resolveBridgeMintConfig} from '@/lib/family-assistant-bridge';
import {idaRequest,acceptedIdaReply,type IdaTurn} from '@/lib/family-learning-ida';
import {sha256Hex} from '@/lib/family-learning-hash';
import {noktReceiptInput} from '@/lib/family-learning-nokt-turn';
import {issueIdaTicket,readIdaTicket} from '@/lib/family-learning-ida-ticket';
/** The browser can carry signed history but cannot invent an Ida line. Review all preceding turns on every call. */
export async function POST(request:Request){
 const scope=await adultIdaScope(request);if(scope.error)return scope.error;
 const bridge=resolveBridgeMintConfig();if(!bridge.ok)return refuse(503,'Ida is unavailable');
 const key=bridge.config.secret;const now=Math.floor(Date.now()/1000);const page=sha256Hex(JSON.stringify(scope.page));
 const raw=await request.text();if(raw.length>16000)return refuse(413,'Too large');let body;try{body=JSON.parse(raw)}catch{return refuse(400,'Invalid request')}
 if(!body||body.page!==page||!Array.isArray(body.history)||body.history.length>3)return refuse(409,'Conversation changed');
 const history:IdaTurn[]=[];let last:{say:string;close:boolean}|null=null;
 for(const row of body.history){if(last?.close||!row||typeof row.text!=='string'||typeof row.reply!=='string'||row.reply.length>1200)return refuse(400,'Invalid history');history.push({role:'child',via:'voice',text:row.text});const req=idaRequest(history);const proof=readIdaTicket(row.ticket,key,now);if(!req||!proof||proof.req!==req.reqHash||proof.page!==page)return refuse(409,'Turn expired');last=acceptedIdaReply({receipt:noktReceiptInput(row.receipt,key,now),turnId:proof.turn,reqHash:req.reqHash,text:row.reply,lastTurn:history.length===5});if(!last)return refuse(422,'Unverified reply');history.push({role:'nokt',via:'voice',text:last.say});}
 if(body.mode==='voice'&&last){
  const proof=readIdaTicket(body.history.at(-1)?.ticket,key,now);if(!proof)return refuse(409,'Expired');
  if(!await reserveIdaVoice(await getDb(),'family',scope.page.startedAt,proof.turn,last.say.length))return refuse(429,'Voice allowance used');
  try{const clip=await synthesizeChildSpeech({childId:'isabel',speaker:'character',slot:'de-female',language:'de',text:last.say});return new Response(clip.audio,{headers:{...NO_STORE,'Content-Type':clip.contentType}})}catch{return refuse(503,'Voice unavailable')}
 }
 if(body.mode==='verify'&&last)return Response.json(last,{headers:NO_STORE});
 if(body.mode!=='dispatch'||last?.close||typeof body.text!=='string'||body.history.length>=3)return refuse(400,'Invalid turn');history.push({role:'child',via:'voice',text:body.text});const turn=idaRequest(history);if(!turn)return refuse(400,'Invalid observation');// One model attempt per position on this visit, even across a browser reload. The bridge ledger rejects replay.
 const hex=createHmac('sha256',key).update(`ida-turn|${scope.page.startedAt}|${scope.page.generation}|${body.history.length}`).digest('hex');const id=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join('-');const ticket=issueIdaTicket({aud:'family-adult-ida-turn',turn:id,req:turn.reqHash,page,exp:now+120},key);
 return Response.json({url:new URL('/v1/adult/ida/turn',bridge.config.bridgeUrl).href,turnId:id,request:turn.request,ticket},{headers:NO_STORE});
}
