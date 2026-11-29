import type {Client} from '@libsql/client';
/** Fixed one-off authorization: independent lanes, each max 3 × 220 characters. Never refund ambiguous provider attempts. */
export async function reserveIdaVoice(db:Client,lane:'fictional'|'family',visit:string,turn:string,chars:number){
 if(!['fictional','family'].includes(lane)||!visit||!turn||!Number.isSafeInteger(chars)||chars<1||chars>220)return false;
 await db.execute(`CREATE TABLE IF NOT EXISTS ida_voice_20261129(lane TEXT NOT NULL, visit TEXT NOT NULL, turn TEXT NOT NULL, chars INTEGER NOT NULL, PRIMARY KEY(lane,turn))`);
 const r=await db.execute({sql:`INSERT OR IGNORE INTO ida_voice_20261129(lane,visit,turn,chars) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM ida_voice_20261129 WHERE lane=? AND visit<>?) AND (SELECT count(*) FROM ida_voice_20261129 WHERE lane=?)<3 AND (SELECT coalesce(sum(chars),0) FROM ida_voice_20261129 WHERE lane=?)+?<=660`,args:[lane,visit,turn,chars,lane,visit,lane,lane,chars]});return r.rowsAffected===1;
}
