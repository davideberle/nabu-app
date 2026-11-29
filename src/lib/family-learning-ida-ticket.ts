/** Single-purpose proof issued only after the adult and page checks. Not a child bridge session. */
import {createHmac, timingSafeEqual} from 'node:crypto';
export type IdaTicketBody={aud:'family-adult-ida-turn';turn:string;req:string;page:string;exp:number};
const domain='ida1';
function mac(encoded:string,key:string){return createHmac('sha256',key).update(`${domain}.${encoded}`).digest('base64url')}
export function issueIdaTicket(body:IdaTicketBody,key:string){if(Buffer.byteLength(key)<32)throw Error('Ida is not configured');const encoded=Buffer.from(JSON.stringify(body)).toString('base64url');return `${domain}.${encoded}.${mac(encoded,key)}`}
export function readIdaTicket(token:unknown,key:string,now:number):IdaTicketBody|null{
 if(typeof token!=='string'||token.length>1500||Buffer.byteLength(key)<32)return null;
 const [v,p,s,...rest]=token.split('.');if(v!==domain||rest.length||!p||!s||!/^[A-Za-z0-9_-]{43}$/.test(s)||!timingSafeEqual(Buffer.from(s),Buffer.from(mac(p,key))))return null;
 try{const b=JSON.parse(Buffer.from(p,'base64url').toString());return b.aud==='family-adult-ida-turn'&&typeof b.turn==='string'&&/^[a-f0-9-]{36}$/.test(b.turn)&&/^[a-f0-9]{64}$/.test(b.req)&&/^[a-f0-9]{64}$/.test(b.page)&&Number.isSafeInteger(b.exp)&&b.exp>now&&b.exp<=now+120?b:null}catch{return null}
}
