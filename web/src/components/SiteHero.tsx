import { Link } from "@tanstack/react-router";

import { useUiLanguage } from "@/lib/i18n";

/**
 * The website hero: the hornbill logo with a soft glow, the wordmark,
 * the tagline and the store badges. Sits above the translator on the
 * home page. The glow respects prefers-reduced-motion.
 */
export function SiteHero() {
  const { t } = useUiLanguage();

  return (
    <section className="mb-6 flex flex-col items-center gap-3 pt-6 text-center md:pt-10">
      <span className="zomi-glow rounded-3xl">
        <img
          src="/zomi-logo.png"
          alt=""
          width={88}
          height={88}
          className="h-[5.5rem] w-[5.5rem] rounded-3xl object-cover shadow-[0_0_36px_rgba(0,240,255,0.35)]"
        />
      </span>
      <h1 className="sr-only">Zomi Translator</h1>
      <p aria-hidden="true" className="text-[22px] font-semibold tracking-[0.14em] text-[#00f0ff]">
        ZOMI TRANSLATOR
      </p>
      <p className="max-w-md text-[15px] leading-relaxed text-white/75">
        {t("Free, instant Zomi ⇄ English. No sign-in needed.")}
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
        <a
          href="https://apps.apple.com/app/id6843541330"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 bg-white/[0.07] px-5 text-[15px] font-semibold text-white transition-colors hover:border-[#00f0ff]/60"
        >
          <span aria-hidden="true"></span>
          App Store
        </a>
        <a
          href="https://play.google.com/store/apps/details?id=com.zomitranslator.app"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 bg-white/[0.07] px-5 text-[15px] font-semibold text-white transition-colors hover:border-[#00f0ff]/60"
        >
          <span aria-hidden="true">▶</span>
          Google Play
        </a>
      </div>
      <Link
        to="/dictionary"
        className="mt-1 text-[13px] font-medium text-white/60 underline decoration-white/30 underline-offset-4 hover:text-[#00f0ff]"
      >
        {t("Zomi Dictionary")}
      </Link>
    </section>
  );
}
