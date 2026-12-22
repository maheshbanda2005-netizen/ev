import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, BatteryWarning, CheckCircle2, Flame, PhoneCall, ShieldCheck, Thermometer, XCircle, Zap } from 'lucide-react';
import { PublicLayout } from '../../components/Layouts';
import { SafetyInstructions } from '../../components/common';
import { Badge, Card } from '../../components/ui';

export default function Safety() {
  return (
    <PublicLayout>
      <section className="border-b border-brand-line bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <Badge tone="red"><ShieldCheck size={12} /> Battery safety guide</Badge>
          <h1 className="mt-3 max-w-3xl text-3xl font-extrabold tracking-tight text-brand-deep sm:text-4xl">EV battery safety comes before any score, booking or charging session</h1>
          <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-brand-muted">
            Lithium-ion traction packs are safe when treated with respect, but overheating, mechanical damage and cell imbalance can escalate quickly. This guide explains the warning signs, what to do first, and how the platform responds when diagnostics flag a thermal or imbalance issue.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8">
        <div className="grid gap-6">
          <Card className="border-red-200 bg-red-50/50">
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-red-100 p-2.5 text-red-600"><PhoneCall size={20} /></span>
              <div>
                <h2 className="text-lg font-extrabold text-red-900">If you see smoke, fire or swelling — act now</h2>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-red-900/90">
                  <li><strong>Stop charging immediately</strong> and, if it is safe, disconnect the charger. Do not touch exposed high-voltage parts.</li>
                  <li><strong>Move people away</strong> and keep a safe distance. Never try to open, puncture or smother a burning battery pack yourself.</li>
                  <li><strong>Call emergency services (112 in India)</strong> and the fire service. Tell them an electric vehicle lithium-ion battery is involved.</li>
                  <li><strong>If safe, move the vehicle</strong> away from buildings, other vehicles and combustible material before emergency services arrive.</li>
                  <li><strong>Do not drive</strong> a vehicle with a swollen, smoking or heat-damaged pack. Have it towed to a qualified EV workshop.</li>
                </ol>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-amber-50 p-2.5 text-amber-600"><Thermometer size={20} /></span>
              <div>
                <h2 className="text-lg font-extrabold text-brand-deep">Warning signs to take seriously</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {[
                    { icon: Flame, title: 'Abnormal heat', text: 'The pack or floor area is noticeably hot to touch, or the dashboard shows sustained high battery temperature after charging.' },
                    { icon: BatteryWarning, title: 'Swelling or bulging', text: 'A deformed battery enclosure, a bulging boot floor or a pack that no longer fits its mount.' },
                    { icon: Zap, title: 'Sudden range or charging changes', text: 'A sharp drop in range, a pack that charges unusually fast, or frequent balancing errors.' },
                    { icon: AlertTriangle, title: 'Smell, hiss or smoke', text: 'A sweet/chemical odour, hissing, popping or any smoke near the pack or charge port.' },
                  ].map((w) => (
                    <div key={w.title} className="rounded-xl border border-brand-line bg-[#fafcfb] p-4">
                      <p className="flex items-center gap-2 text-sm font-bold text-brand-deep"><w.icon size={16} className="text-amber-600" /> {w.title}</p>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-brand-muted">{w.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="text-lg font-extrabold text-brand-deep">High temperature and cell imbalance: what the platform does</h2>
            <p className="mt-2 text-sm leading-relaxed text-brand-muted">
              When a reading shows a pack temperature above 55 °C (critical at 60 °C) or a cell-voltage spread above 100 mV (critical at 150 mV), the deterministic safety rules in the AI service force an anomaly flag and a high or critical risk level — even if the statistical model is uncertain. The result then includes:
            </p>
            <ul className="mt-3 grid gap-2 text-sm text-brand-muted">
              {[
                'A clear anomaly flag and risk level on the prediction and report.',
                'Priority maintenance guidance: stop using or charging and arrange a specialist inspection.',
                'The safety instructions shown alongside the result and printed with the report.',
                'A recommended next step to book a verified service center for a physical inspection.',
              ].map((t) => (
                <li key={t} className="flex items-start gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand-primary" /> <span className="leading-relaxed">{t}</span></li>
              ))}
            </ul>
            <div className="mt-4"><SafetyInstructions /></div>
          </Card>
        </div>

        <div className="grid content-start gap-6">
          <Card>
            <h2 className="text-base font-bold text-brand-deep">Everyday habits that protect your pack</h2>
            <div className="mt-3 grid gap-2.5">
              {[
                ['Do', 'Use the charger and connector your vehicle is rated for, and avoid damaged cables or sockets.'],
                ['Do', 'Park in shade after fast charging and let the pack cool before a second DC session.'],
                ['Do', 'Keep charge between roughly 20% and 80% for daily use if your vehicle supports a charge limit.'],
                ['Do', 'Have any collision, underbody impact or water ingress checked by an EV technician, even if the car still drives.'],
                ['Don’t', 'Open, dismantle or “repair” a high-voltage pack yourself.'],
                ['Don’t', 'Charge a swollen, damaged or overheating pack — or use household extension cords for high-power charging.'],
                ['Don’t', 'Ignore repeated BMS warnings or cell-balance alerts.'],
              ].map(([tag, text]) => (
                <div key={text} className="flex items-start gap-2.5 rounded-xl border border-brand-line px-3.5 py-2.5">
                  {tag === 'Do' ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-brand-primary" /> : <XCircle size={17} className="mt-0.5 shrink-0 text-red-500" />}
                  <p className="text-[13px] leading-relaxed text-brand-muted"><strong className={tag === 'Do' ? 'text-brand-primary-600' : 'text-red-600'}>{tag}:</strong> {text}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card className="bg-brand-deep text-white">
            <h2 className="text-base font-bold">What to remember about the AI</h2>
            <p className="mt-2 text-sm leading-relaxed text-emerald-50/78">
              The SOH, degradation, anomaly and maintenance outputs on this platform are advisory decision-support estimates produced by demo models trained on synthetic data. They are not a certified battery safety inspection and must never be the only basis for safety, repair or warranty decisions.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/how-it-works" className="btn btn-primary btn-sm no-underline">How the AI works <ArrowRight size={13} /></Link>
              <Link to="/service-centers" className="btn btn-sm border-white/20 bg-white/10 text-white no-underline hover:bg-white/15">Find a service center</Link>
            </div>
          </Card>
          <p className="text-xs leading-relaxed text-brand-muted">
            This guide is general information for a demonstration prototype, not a substitute for your vehicle manufacturer’s manual, your insurer’s instructions or professional emergency advice.
          </p>
        </div>
      </section>
    </PublicLayout>
  );
}
