import { IDA_PAGE } from './family-learning-ida.ts';
/** Bind adult-operated requests to the server's current page, including record erasure and visit replacement. */
type View={child:string;revision:number;erasureGeneration:number;visit:{id:string;startedAt:string}|null;mission:{id:string;active:{id:string;status:string}|null}|null};
export function adultIdaPage(view:View){
 if(view.child!=='isabel'||view.visit?.id!=='v9'||view.mission?.id!=='MISSION-IDA-CHICK-FEATHERS'||view.mission.active?.id!==IDA_PAGE||view.mission.active.status!=='active')return null;
 return {visit:'v9',startedAt:view.visit.startedAt,page:IDA_PAGE,revision:view.revision,generation:view.erasureGeneration};
}
