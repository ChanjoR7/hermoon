import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { chatter, feelsLow } from '../engine/chatter';
import { useHealth, useToday } from '../lib/useHealth';
import { interpret } from '../engine/interpret';
import { currentPeriod, flowByDay, flowLevel, FLOWS } from '../engine/cycle';
import { markDay, predict } from '../engine/predict';
import { addDays, diffDays, fmtDay, fmtShort, plural } from '../lib/dates';
import { shortName } from '../lib/person';
import { Setup } from '../components/Setup';
import { buttonClass, Button, cx, Modal } from '../components/ui';
import { ChevronRight, HandHeart, TriangleAlert, Wind } from 'lucide-react';
import { CycleLine, type Petal } from '../components/CycleLine';
import { Hero } from '../components/Hero';
import { CalmStage } from '../components/Calm';
import { Carer } from '../components/Carer';
import { Alerts } from '../components/Guidance';
import { ForecastPanel } from '../components/ForecastPanel';
import { Tabs } from '../components/motion';
import { OverviewPanel } from '../components/OverviewPanel';
import { PeriodModal } from '../components/RecordForms';
import type { MenstrualEvent } from '../db/types';

/** Before the first period: a cycle still waiting to be drawn. */
const EMPTY = Array.from({ length: 28 }, (_, i): Petal => ({ kind: i < 5 ? 'expected' : 'plain', ahead: true }));

let announced = ''; // the warnings already opened since the app started

export default function Dashboard() {
  const data = useHealth(), on = useToday();
  const o = useMemo(() => interpret(data, on), [data, on]);
  const p = useMemo(() => predict(data, on), [data, on]);
  const [period, setPeriod] = useState<Partial<MenstrualEvent> | null>(null);

  const left = p && !p.late ? diffDays(on, p.next) : null;
  const now = currentPeriod(data.periods, on), flowNow = now && flowByDay(now, data.checkIns, on)[on];
  const day = o.phase.cycleDay, started = data.periods.length > 0 || data.settings.setup, named = data.settings.name != null, fresh = !started || !named, name = shortName(data.settings.name ?? ''), serious = o.alerts.find((a) => a.level !== 'advice'), advice = o.alerts[0];
  const next = now ? `Period, day ${diffDays(now.startDate, on) + 1}${flowNow ? ` · ${FLOWS[flowLevel(flowNow) - 1][1].toLowerCase()} flow` : ''}`
    : data.settings.paused ? 'Predictions are paused' : !p ? 'Add your last period to see what’s next' : p.late ? `Period ${plural(p.late, 'day')} late` : left === 0 ? 'Period expected today' : `Period in about ${plural(left!, 'day')}`;
  // This cycle, from its first day to the expected next one.
  const line = useMemo(() => {
    if (!day || !p) return null;
    const from = addDays(on, 1 - day), to = now ? p.next : p.late ? on : p.next, n = diffDays(from, to) + (p.late && !now ? 1 : 3);
    if (n > 62) return null;
    const flow = Object.assign({}, ...data.periods.map((x) => flowByDay(x, data.checkIns, on))) as ReturnType<typeof flowByDay>;
    const petals = Array.from({ length: n }, (_, i): Petal => { const d = addDays(from, i), m = markDay(data, p, d, on); return { kind: m === 'period' || m === 'expected' ? m : m === 'fertile' || m === 'ovulation' ? 'fertile' : 'plain', flow: flowLevel(flow[d]) || undefined, ahead: d > on, today: d === on }; });
    return { from, to, petals, fertile: petals.some((x) => x.kind === 'fertile') };
  }, [data, p, on, day, now]);
  const [sheet, setSheet] = useState<'forecast' | 'meaning' | null>(null), [tab, setTab] = useState<'forecast' | 'meaning'>('forecast');
  const show = (t: 'forecast' | 'meaning') => { setTab(t); setSheet(t); };

  const [chat, setChat] = useState<string | null>(null), openPeriod = () => setPeriod(now ?? { startDate: o.suggestPeriodConfirm ?? on });
  // Opened by "Talk to Lutéa" on another page. A warning still goes first.
  const [params, setParams] = useSearchParams(), asked = params.get('talk');
  useEffect(() => { if (!asked) return; setParams({}, { replace: true }); if (!fresh && !serious) setChat('hello'); }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const [calm, setCalm] = useState(false);
  const low = feelsLow(data, on);
  // Nothing playful beside a warning, or before the first questions are answered.
  const lines = useMemo(() => (fresh || serious ? [] : chatter(data, on, new Date().getHours(), name)), [data, on, fresh, !!serious, name]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Hero corner={!fresh && !serious && <Button data-tour="lutea" className="!min-h-12 !px-4" onClick={() => setChat('powers')}><HandHeart size={19} aria-hidden />Ask Lutéa</Button>} aside={!fresh && !serious && <button type="button" data-tour="breathe" onClick={() => setCalm(true)} className="key inline-flex min-h-12 items-center gap-2 rounded-full px-4 font-semibold"><Wind size={19} aria-hidden />Breathe</button>} away={!!chat} lines={lines} gentle={!!serious || low} onLine={(l) => (l.go === 'talk' ? setChat(l.talk ?? 'hello') : openPeriod())}
        word={day && (p || now) ? `Day ${day}` : name || 'Hello'} hello={name && (day && (p || now) ? `Hello, ${name}` : 'Hello')} date={fmtDay(on)} onFlower={() => (fresh || serious ? show('meaning') : setChat('hello'))}
        onArrive={() => { const ids = o.alerts.filter((a) => a.level !== 'advice').map((a) => a.id).join(); if (ids && ids !== announced) { announced = ids; show('meaning'); } }}
        line={!fresh && (serious
          // A warning is never tucked away: this turns solid red and the page opens it by itself the first time.
          ? <button type="button" onClick={() => show('meaning')} data-tour="next" className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-full bg-alarm px-5 font-semibold text-white"><TriangleAlert size={18} aria-hidden />{serious.title}</button>
          : <button type="button" onClick={() => (now ? setPeriod(now) : show(advice ? 'meaning' : 'forecast'))} data-tour="next" className="-my-1 inline-flex min-h-11 items-center gap-1 text-left text-lg max-[350px]:text-base font-semibold">{next}<ChevronRight size={19} aria-hidden /></button>)}>
        {fresh ? <Setup key={started ? 'known' : 'new'} named={named} started={started} /> : <div className="sheet sheet-small">
          {line ? <Link to="/calendar" data-tour="facts" aria-label={`Cycle from ${fmtDay(line.from)}. ${next}. Open the calendar`} className="block px-1.5 pt-3 pb-2.5 active:opacity-60">
            <CycleLine petals={line.petals} className="h-13 [@media(max-height:620px)]:h-9" />
            <span aria-hidden className="mt-1.5 flex justify-between text-sm text-soft"><span>{fmtShort(line.from)}</span>{line.fertile && <span className="flex items-center gap-1.5"><span className="h-2.5 w-1.5 rounded-full bg-second" />fertile (est.)</span>}<span>{fmtShort(line.to)}</span></span>
          </Link> : <div data-tour="facts" className="px-1.5 pt-3 pb-4"><CycleLine petals={data.settings.paused ? EMPTY.map((x) => ({ ...x, kind: 'plain' as const })) : EMPTY} className="h-13 [@media(max-height:620px)]:h-9" /></div>}
          <div className="flex flex-wrap gap-2">
            <Button variant="soft" data-tour="period" className="min-h-15 flex-auto !px-4 max-[350px]:!px-2 [@media(max-height:620px)]:min-h-12" onClick={() => setPeriod(now ?? { startDate: o.suggestPeriodConfirm ?? on })}>{now?.endDate ? 'Period ended' : now ? 'Update period' : o.suggestPeriodConfirm ? 'Has your period started?' : 'Period started'}</Button>
            <Link to="/check-in" data-tour="check-in" className={cx(buttonClass(), '!min-h-15 flex-[2_1_7rem] !text-xl max-[350px]:basis-24 max-[350px]:!px-2 max-[350px]:!text-lg [@media(max-height:620px)]:!min-h-12')}>Check in</Link>
          </div>
        </div>}
      </Hero>
      <Modal open={!!sheet} onClose={() => setSheet(null)} title={tab === 'forecast' ? 'My forecast' : 'What it means'}><div className="space-y-4">
        <Tabs id="today" label="Show" tabs={[['forecast', 'Next 7 days'], ['meaning', 'Right now']] as const} value={tab} onChange={setTab} />
        {tab === 'forecast' ? sheet && <ForecastPanel /> : <>{o.alerts.length > 0 && <Alerts alerts={o.alerts} />}<OverviewPanel overview={o} /></>}</div></Modal>
      <Carer start={chat} name={name} onClose={() => setChat(null)} onPeriod={openPeriod} onForecast={() => show('forecast')} onMeaning={() => show('meaning')} />
      <CalmStage what={calm ? 'breathe' : null} onClose={() => setCalm(false)} />
      <PeriodModal value={period} onClose={() => setPeriod(null)} />
    </>
  );
}

