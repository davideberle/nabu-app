import {auth} from '@/auth';
import {isAdminEmail} from '@/lib/access';
import {redirect} from 'next/navigation';
export const dynamic='force-dynamic';
// Keep bookmarks to the original guide URL, but show the native trip page.
export async function GET(_:Request, ctx:{params:Promise<{trip:string}>}) {
 const s=await auth();if(!isAdminEmail(s?.user?.email))return new Response(null,{status:s?.user?403:401});
 const {trip}=await ctx.params;if(!['egypt-2026','san-sebastian-2027'].includes(trip))return new Response(null,{status:404});
 redirect(`/travel/${trip}`);
}
