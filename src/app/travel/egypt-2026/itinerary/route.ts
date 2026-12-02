import {auth} from '@/auth'; import {isAdminEmail} from '@/lib/access'; import pdf from '@/data/travel/royal-lotus-pdf.json';
export const dynamic='force-dynamic';
export async function GET(){const s=await auth();if(!isAdminEmail(s?.user?.email))return new Response(null,{status:s?.user?403:401});return new Response(new Uint8Array(Buffer.from(pdf,'base64')),{headers:{'Content-Type':'application/pdf','Content-Disposition':'inline; filename="Royal Lotus itinerary.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
