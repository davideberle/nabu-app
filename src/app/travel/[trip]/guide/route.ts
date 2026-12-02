import { auth } from '@/auth';
import { isAdminEmail } from '@/lib/access';
import spain from '@/data/travel/san-sebastian-2027-guide.json';
import egypt from '@/data/travel/egypt-2026-guide.json';
export const dynamic='force-dynamic';
export async function GET(_:Request, ctx:{params:Promise<{trip:string}>}) {
 const session=await auth(); if(!isAdminEmail(session?.user?.email))return new Response(null,{status:session?.user?403:401});
 const {trip}=await ctx.params; const html=trip==='san-sebastian-2027'?spain:trip==='egypt-2026'?egypt:null;
 return new Response(html,{status:html?200:404,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'"}});
}
