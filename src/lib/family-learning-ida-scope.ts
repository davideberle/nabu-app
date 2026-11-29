import { refuse, requireParentOwner, requireChildLearning } from '@/lib/family-learning-auth';
import { loadLearningContentFor } from '@/lib/family-learning-content-server';
import { readChildViewNoWrite } from '@/lib/family-learning-db';
import { getDb } from '@/lib/db';
import { adultIdaPage } from '@/lib/family-learning-ida-page';
/** Readiness only. No general bridge token, microphone permission or provider call is issued here. */
export async function adultIdaScope(request:Request){
 const owner=await requireParentOwner();if(!owner.ok)return {error:owner.response} as const;
 const child=await requireChildLearning(request);if(!child.ok)return {error:child.response} as const;
 if(child.child!=='isabel'||process.env.FAMILY_IDA_ADULT_VOICE!=='on')return {error:refuse(404,'Ida is unavailable')} as const;
 const content=loadLearningContentFor('isabel');if(!content)return {error:refuse(404,'Visit unavailable')} as const;
 const page=adultIdaPage(await readChildViewNoWrite(await getDb(),'isabel',content));if(!page)return {error:refuse(409,'This conversation is not open')} as const;
 return {page} as const;
}
