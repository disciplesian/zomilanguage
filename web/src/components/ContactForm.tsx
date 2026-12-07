import { useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, Send } from 'lucide-react';

import { GlassCard } from '@/components/SiteLayout';
import { getAnonymousId } from '@/lib/anonymousId';
import { useAuth } from '@/lib/auth';
import { CONTACT_TOPICS, sendContact, type ContactTopic } from '@/lib/portalApi';

const field =
  'w-full rounded-xl border border-white/20 bg-white/[0.06] px-3.5 py-2.5 text-[15px] text-white placeholder:text-white/40 focus:border-[#00f0ff] focus:outline-none focus:ring-2 focus:ring-[#00f0ff]/30';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Built-in contact form: saved first, then emailed to support. Replies also show in the app. */
export function ContactForm({ supportEmail }: { supportEmail: string }) {
  const { user, getAccessToken } = useAuth();
  const [topic, setTopic] = useState<ContactTopic>('question');
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [trap, setTrap] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const replyTo = (user?.email ?? email).trim();
  const canSend = !busy && message.trim().length >= 5 && EMAIL_RE.test(replyTo);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    setBusy(true);
    setError(null);
    try {
      await sendContact(
        {
          topic,
          message: message.trim(),
          name: (name || user?.name || '').trim(),
          email: replyTo,
          sourceText: topic === 'translation_fix' ? sourceText.trim() : '',
          translatedText: topic === 'translation_fix' ? translatedText.trim() : '',
          website: trap,
          deviceInfo: navigator.userAgent.slice(0, 280),
        },
        { token: await getAccessToken().catch(() => null), anonymousId: getAnonymousId() }
      );
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your message. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <GlassCard tint="green">
        <div className="flex flex-col items-center py-2 text-center" role="status">
          <CheckCircle2 className="h-10 w-10 text-[#00ff88]" aria-hidden="true" />
          <h2 className="mt-3 text-[17px] font-semibold">Message sent</h2>
          <p className="mt-1.5 max-w-md text-[15px] text-white/80">
            Thank you. We will reply to {replyTo}. If you use the app, you can also see our reply there.
          </p>
          <button
            type="button"
            onClick={() => {
              setSent(false);
              setMessage('');
              setSourceText('');
              setTranslatedText('');
            }}
            className="mt-4 min-h-[44px] rounded-xl border border-white/20 px-4 text-[15px] font-semibold text-white/85 hover:bg-white/[0.06]"
          >
            Send another message
          </button>
        </div>
      </GlassCard>
    );
  }

  return (
    <GlassCard tint="cyan">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <h2 id="contact" className="scroll-mt-24 text-[17px] font-semibold">
            Contact us
          </h2>
          <p className="mt-1 text-[15px] text-white/75">
            Send a question, a translation fix or an idea. We read every message.
          </p>
        </div>

        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-white/70">Topic</legend>
          <div className="flex flex-wrap gap-2">
            {CONTACT_TOPICS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={topic === t.id}
                onClick={() => setTopic(t.id)}
                className={`min-h-[40px] rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
                  topic === t.id
                    ? 'border-[#00f0ff] bg-[#00f0ff] text-[#0b1020]'
                    : 'border-white/20 bg-white/[0.05] text-white/80 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </fieldset>

        {topic === 'translation_fix' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-white/70">English (or the original text)</span>
              <input value={sourceText} onChange={(e) => setSourceText(e.target.value)} maxLength={1000} className={field} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-white/70">Zomi shown on the site</span>
              <input value={translatedText} onChange={(e) => setTranslatedText(e.target.value)} maxLength={1000} className={field} />
            </label>
          </div>
        ) : null}

        <label className="block">
          <span className="mb-1.5 block text-[13px] font-medium text-white/70">
            {topic === 'translation_fix' ? 'The better wording, and why' : 'Your message'}
          </span>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={4000}
            rows={5}
            required
            className={`${field} resize-y`}
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-white/70">Your name (optional)</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" className={field} />
          </label>
          {user ? (
            <p className="self-end pb-2.5 text-[13px] text-white/60">We will reply to {user.email}</p>
          ) : (
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-white/70">Your email, so we can reply</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={200}
                autoComplete="email"
                required
                aria-invalid={email.length > 0 && !EMAIL_RE.test(email.trim())}
                className={field}
              />
            </label>
          )}
        </div>

        {/* Spam trap: hidden from people, filled by bots. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
          </label>
        </div>

        {error ? (
          <p role="alert" className="text-[14px] text-[#ffb3b3]">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={!canSend}
          className="flex min-h-[3.25rem] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#00f0ff] text-[16px] font-semibold text-[#0b1020] transition-transform active:scale-[0.98] disabled:opacity-40"
        >
          {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />}
          Send message
        </button>
        <p className="text-center text-[13px] text-white/55">Or email {supportEmail}</p>
      </form>
    </GlassCard>
  );
}
