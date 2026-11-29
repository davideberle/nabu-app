import {sha256Hex} from '@/lib/family-learning-hash';
import {adultIdaScope} from '@/lib/family-learning-ida-scope';
import {NO_STORE} from '@/lib/family-learning-auth';
export async function GET(request:Request){const result=await adultIdaScope(request);return result.error??Response.json({page:sha256Hex(JSON.stringify(result.page)),adultOperated:true},{headers:NO_STORE});}
