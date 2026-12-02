import {notFound} from 'next/navigation';
import {NabuPageShell,NabuHeader,NabuMain,NabuSurface,NabuKicker,NabuSectionHeader} from '@/components/ui/nabu';
import {getTripById} from '@/data/travel';
export const metadata={title:'Alpnach · Past trip'};
export default function AlpnachPage(){
  const trip=getTripById('alpnach-2026'); if(!trip?.archive)notFound();
  return <NabuPageShell><NabuHeader title={trip.name} eyebrow="Past trip" backHref="/travel" subtitle={`${trip.location} · ${trip.dateLabel}`} maxWidth="3xl"/><NabuMain maxWidth="3xl" className="space-y-8 pb-20">
    <NabuSurface tone="accent" className="p-4 sm:p-5"><NabuKicker>Snapshot</NabuKicker><p className="mt-2 text-sm leading-relaxed text-secondary">{trip.archive.snapshot}</p></NabuSurface>
    <section><NabuSectionHeader title="The October plan" className="mb-3"/><NabuSurface className="divide-y divide-secondary px-4 sm:px-5">{[['The yurt','Neigers Ferienjurte, an off-grid base above the village. The plan was for two nights.'],['The walk','The proposed route followed the hosts’ woodland loop and extended to Wichelsee dam: about 17.1 km and an estimated 5 hr 20–45 min on foot.']].map(([title,text])=><div key={title} className="py-3"><h3 className="text-sm font-semibold text-primary">{title}</h3><p className="mt-1 text-sm leading-relaxed text-tertiary">{text}</p></div>)}</NabuSurface></section>
    <a className="text-sm text-tertiary underline underline-offset-4" href="/travel/alpnach-2026/guide">Original October guide and interactive walking map</a>
  </NabuMain></NabuPageShell>;
}
