import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bot, Send, ShieldAlert, Sparkles, X } from 'lucide-react';
import { post } from '../lib/api';
import { Button, TextInput, cx } from './ui';
import { SafetyInstructions } from './common';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  title?: string;
  text: string;
  contextNote?: string | null;
  safetyAlert?: boolean;
  links?: Array<{ label: string; to: string }>;
  disclaimer?: string;
}

const QUICK_QUESTIONS = [
  'What does my SOH score mean?',
  'Battery feels hot or swollen',
  'How do I reschedule a booking?',
  'How are charging sessions billed?',
];

export function AssistantDrawer() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      title: 'EV Care & Charge Assistant (Demo)',
      text: 'Ask about battery SOH, safety precautions, booking/rescheduling, charging tariffs, or invoices.',
      disclaimer: 'Rule-based guidance only — not a certified battery safety diagnosis.',
    },
  ]);

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: q }]);
    setInput('');
    setBusy(true);
    try {
      const res = await post<{
        title: string;
        answer: string;
        context_note?: string | null;
        safety_alert?: boolean;
        links?: Array<{ label: string; to: string }>;
        disclaimer?: string;
      }>('/assistant/ask', { question: q });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          title: res.title,
          text: res.answer,
          contextNote: res.context_note,
          safetyAlert: res.safety_alert,
          links: res.links,
          disclaimer: res.disclaimer,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: 'Could not reach the assistant right now. Please try again.',
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(input);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="fixed right-5 bottom-5 z-40 inline-flex items-center gap-2 rounded-full bg-brand-deep px-4 py-3 text-sm font-bold text-white shadow-xl ring-1 ring-white/15 transition hover:bg-brand-deep-700"
        aria-label="Open EV Care Assistant"
      >
        <Sparkles size={16} className="text-[#2ED08A]" />
        <span className="hidden sm:inline">Care Assistant</span>
      </button>

      {open && (
        <div className="modal-pop fixed right-4 bottom-20 z-50 flex h-[min(560px,76vh)] w-[min(92vw,390px)] flex-col overflow-hidden rounded-2xl border border-brand-line bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-brand-line bg-brand-deep px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-primary/25 text-[#2ED08A]">
                <Bot size={18} />
              </span>
              <div>
                <p className="text-sm font-bold">EV Care Assistant</p>
                <p className="text-[10px] text-emerald-100/70">Demo rule-based guide · safety first</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-emerald-100/75 hover:bg-white/10 hover:text-white"
              aria-label="Close assistant"
            >
              <X size={17} />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto bg-[#f6f9f7] p-3.5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={cx(
                  'rounded-2xl p-3 text-[13px] leading-relaxed',
                  m.role === 'user'
                    ? 'ml-8 bg-brand-deep text-white'
                    : m.safetyAlert
                      ? 'border border-red-200 bg-red-50 text-red-950'
                      : 'border border-brand-line bg-white text-brand-ink',
                )}
              >
                {m.title && (
                  <p className={cx('mb-1 flex items-center gap-1.5 text-xs font-bold', m.safetyAlert ? 'text-red-800' : 'text-brand-deep')}>
                    {m.safetyAlert && <ShieldAlert size={14} className="text-red-600" />}
                    {m.title}
                  </p>
                )}
                <p>{m.text}</p>
                {m.contextNote && (
                  <p className="mt-2 rounded-lg bg-brand-primary-50/60 px-2.5 py-1.5 text-[11px] font-medium text-brand-deep">
                    {m.contextNote}
                  </p>
                )}
                {m.safetyAlert && (
                  <div className="mt-2">
                    <SafetyInstructions compact />
                  </div>
                )}
                {m.links && m.links.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {m.links.map((l) => (
                      <Link
                        key={l.to + l.label}
                        to={l.to}
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-1 rounded-lg border border-brand-line bg-[#f8faf9] px-2.5 py-1 text-[11px] font-semibold text-brand-primary-600 no-underline hover:bg-brand-primary-50"
                      >
                        {l.label} <ArrowRight size={11} />
                      </Link>
                    ))}
                  </div>
                )}
                {m.disclaimer && <p className="mt-2 text-[10px] text-brand-muted">{m.disclaimer}</p>}
              </div>
            ))}
          </div>

          <div className="border-t border-brand-line bg-white p-3">
            <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy}
                  onClick={() => void ask(q)}
                  className="shrink-0 rounded-full border border-brand-line bg-[#f8faf9] px-2.5 py-1 text-[11px] font-semibold text-brand-deep hover:border-brand-primary/50 hover:bg-brand-primary-50"
                >
                  {q}
                </button>
              ))}
            </div>
            <form className="flex gap-2" onSubmit={submit}>
              <TextInput
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about SOH, safety, bookings…"
                disabled={busy}
              />
              <Button type="submit" size="sm" loading={busy} disabled={!input.trim()} aria-label="Send question">
                <Send size={14} />
              </Button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
