import {notFound} from 'next/navigation';
import {auth} from '@/auth';
import {isAdminEmail} from '@/lib/access';
import {NabuPageShell,NabuHeader,NabuMain} from '@/components/ui/nabu';
import {getTripById} from '@/data/travel';
import {Camps,Cruise} from './trip-content';

export default async function Page({params}:{params:Promise<{trip:string}>}){
  const {trip}=await params;
  if(!isAdminEmail((await auth())?.user?.email)||!['san-sebastian-2027','egypt-2026'].includes(trip))notFound();
  const t=getTripById(trip)!;
  return <NabuPageShell><NabuHeader title={t.name} eyebrow="Upcoming trip" backHref="/travel" subtitle={`${t.location} · ${t.dateLabel}`} maxWidth="3xl"/><NabuMain maxWidth="3xl" className="space-y-8 pb-20">
    {trip==='egypt-2026'?<Cruise/>:<Camps/>}
  </NabuMain></NabuPageShell>;
}
