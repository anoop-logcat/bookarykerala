import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import screenHome from "@/assets/screen-home.webp";
import screenSearch from "@/assets/screen-search.webp";
import screenGenres from "@/assets/screen-genres.webp";
import { Reveal, PhoneMock } from "@/components/landing/Reveal";
import { useSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { LANDING_COPY, type LandingLang } from "@/lib/landing-copy";
import {
  Search, CalendarClock, Truck, MapPin, Heart, Star, Bell, TrendingUp,
  ArrowRight, Check, Library, BookOpen, Smartphone, ChevronDown,
  Share2, Globe, AtSign, Play, Quote, Languages,
} from "lucide-react";

export const Route = createFileRoute("/")({
  ssr: true,
  head: () => ({
    meta: [
      { title: "Bookary — Kerala's Connected Library Network" },
      { name: "description", content: "Bookary is a smart digital library ecosystem that connects readers, libraries and books. Discover titles, reserve, rent, borrow and get books delivered across Kerala." },
      { property: "og:title", content: "Bookary — Kerala's Connected Library Network" },
      { property: "og:description", content: "Discover. Rent. Read. Repeat. Bookary connects readers, libraries and books through a single platform." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bookary.in/" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Bookary — Kerala's Connected Library Network" },
      { name: "twitter:description", content: "Discover. Rent. Read. Repeat. Bookary connects readers, libraries and books through a single platform." },
    ],
    links: [
      { rel: "canonical", href: "https://bookary.in/" },
    ],
  }),
  component: LandingPage,
});

const FEATURE_ICONS = [Search, CalendarClock, Truck, MapPin, Heart, Star, Bell, TrendingUp];
const ACTION_ICONS = [Library, BookOpen, TrendingUp];

const FOOTER_TARGETS: string[][] = [
  ["/auth", "/auth", "/auth", "/auth", "/auth"],
  ["/auth", "/auth", "/auth", "/auth", "/contact"],
  ["/about", "/about", "/contact"],
];

const LANG_KEY = "bookary.landing.lang";

function LandingPage() {
  const navigate = useNavigate();
  const { user, loading } = useSession();
  const [lang, setLang] = useState<LandingLang>("en");

  useEffect(() => {
    try {
      const stored = localStorage.getItem(LANG_KEY);
      if (stored === "ml" || stored === "en") setLang(stored);
      else if (navigator.language?.toLowerCase().startsWith("ml")) setLang("ml");
    } catch {
      /* storage unavailable */
    }
  }, []);

  const toggleLang = () => {
    const next: LandingLang = lang === "en" ? "ml" : "en";
    setLang(next);
    try { localStorage.setItem(LANG_KEY, next); } catch { /* ignore */ }
  };

  const t = LANDING_COPY[lang];
  const isMl = lang === "ml";
  const mal = isMl ? "font-mal" : "";

  // Signed-in users go straight into the app
  useEffect(() => {
    if (!loading && user) {
      navigate({ to: "/home", replace: true });
    }
  }, [user, loading, navigate]);

  // Catch incoming OAuth #access_token hash if Supabase redirects to "/"
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        navigate({ to: "/home", replace: true });
      }
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  return (
    <div
      className={`landing-shell relative flex min-h-screen w-full max-w-full flex-col overflow-x-hidden text-foreground ${mal}`}
      lang={isMl ? "ml" : "en"}
    >
      {/* Starfield texture + glows */}
      <div className="landing-starfield pointer-events-none absolute inset-0" aria-hidden />
      <div className="pointer-events-none absolute -top-32 left-1/2 h-[28rem] w-[60rem] max-w-[140vw] -translate-x-1/2 rounded-full bg-primary/25 blur-[140px]" aria-hidden />
      <div className="pointer-events-none absolute top-1/3 -right-40 h-96 w-96 rounded-full bg-accent/15 blur-[130px]" aria-hidden />

      {/* Top bar — glass pill */}
      <header className="sticky top-2 z-50 mx-auto w-full max-w-6xl px-2.5 sm:top-3 sm:px-6">
        <div className="landing-glass grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-2xl px-3 py-2 sm:px-5 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="Bookary">
            <img src="/logo.png" alt="" className="h-9 w-9 shrink-0 object-contain drop-shadow-lg sm:h-10 sm:w-10" />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-bold">BOOKARY</div>
              <div className="hidden truncate text-[9px] uppercase text-muted-foreground sm:block">{t.nav.tagline}</div>
            </div>
          </Link>
          <nav className="hidden items-center justify-center gap-5 text-sm text-muted-foreground lg:flex">
            <a href="#features" className="hover:text-foreground">{t.nav.features}</a>
            <a href="#libraries" className="hover:text-foreground">{t.nav.libraries}</a>
            <a href="#roadmap" className="hover:text-foreground">{t.nav.roadmap}</a>
            <a href="#download" className="hover:text-foreground">{t.nav.download}</a>
          </nav>
          <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={toggleLang}
              className="landing-glass inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-muted-foreground transition hover:text-foreground sm:w-auto sm:gap-1.5 sm:px-3"
              aria-label="Change language"
            >
              <Languages className="h-4 w-4" />
              <span className={`hidden sm:inline ${isMl ? "" : "font-mal"}`}>{t.langLabel}</span>
            </button>
            <Link
              to="/auth"
              className="landing-gold-btn inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold transition sm:px-5"
            >
              <span className="hidden min-[350px]:inline">{t.nav.enter}</span>
              <span className="min-[350px]:hidden" aria-hidden>{t.nav.login}</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative px-4 pt-12 pb-20 sm:px-6 sm:pt-16 sm:pb-28">
        <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
          <Reveal className="text-center lg:text-left">
            <div className="landing-glass mb-5 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-accent">
              {t.hero.badge}
            </div>
            <h1 className="landing-gold-text text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl md:text-7xl">
              <span className="landing-rise block">{t.hero.title1}</span><span className="landing-rise landing-shimmer block" style={{ animationDelay: "0.25s, 1.2s" }}>{t.hero.title2}</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-xl lg:mx-0">
              {t.hero.body}
            </p>

            <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row lg:justify-start">
              <Link
                to="/auth"
                className="landing-gold-btn inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full px-8 py-4 text-lg font-bold transition hover:-translate-y-0.5 sm:w-auto sm:px-10"
              >
                {t.nav.enter} <ArrowRight className="h-5 w-5 shrink-0" />
              </Link>
              <Link
                to="/auth"
                className="landing-glass landing-glass-lift inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 py-4 text-base font-semibold transition sm:w-auto"
              >
                {t.hero.cta2}
              </Link>
              <Link
                to="/auth"
                className="landing-glass landing-glass-lift inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 py-4 text-base font-semibold transition sm:w-auto"
              >
                <Smartphone className="h-4 w-4 shrink-0" /> {t.hero.cta3}
              </Link>
            </div>

            <a href="#features" className="mt-14 inline-flex flex-col items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              {t.hero.scroll} <ChevronDown className="h-4 w-4 animate-bounce" />
            </a>
          </Reveal>

          <Reveal delay={150} className="relative mx-auto w-full max-w-[18rem] sm:max-w-[20rem]">
            <div className="pointer-events-none absolute inset-0 -m-10 rounded-full bg-primary/25 blur-3xl" aria-hidden />
            <PhoneMock src={screenHome} alt="Bookary library home screen" className="landing-float relative" />
          </Reveal>
        </div>
      </section>

      {/* What Bookary Does */}
      <section id="features" className="relative scroll-mt-24 px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <Reveal className="mb-12 text-center">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">{t.features.eyebrow}</div>
            <h2 className="text-2xl font-bold sm:text-4xl">{t.features.title}</h2>
            <p className="mx-auto mt-3 max-w-xl text-base text-muted-foreground">{t.features.body}</p>
          </Reveal>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {t.features.items.map((f, i) => {
              const Icon = FEATURE_ICONS[i] ?? Search;
              return (
                <Reveal key={f.title} delay={i * 80} className="h-full">
                  <div className="landing-glass landing-glass-lift group h-full rounded-2xl p-6 transition">
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/20 text-primary transition group-hover:scale-110">
                      <Icon className="h-6 w-6" />
                    </div>
                    <h3 className="text-lg font-semibold">{f.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.description}</p>
                  </div>
                </Reveal>
              );
            })}
          </div>

          <div className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {t.features.stats.map((s, i) => (
              <Reveal key={s.label} delay={i * 80}>
                <div className="landing-glass landing-glass-lift rounded-2xl p-6 text-center">
                  <div className="landing-gold-text text-3xl font-extrabold sm:text-4xl">{s.value}</div>
                  <div className="mt-1 text-xs uppercase tracking-wider text-muted-foreground">{s.label}</div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Bookary in Action */}
      <section className="relative px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <Reveal className="mb-12 text-center">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">{t.action.eyebrow}</div>
            <h2 className="text-2xl font-bold sm:text-4xl">{t.action.title}</h2>
            <p className="mx-auto mt-3 max-w-xl text-base text-muted-foreground">{t.action.body}</p>
          </Reveal>

          <div className="mx-auto mb-12 grid max-w-2xl items-center gap-8 sm:grid-cols-2">
            <Reveal className="mx-auto w-full max-w-[15rem]">
              <PhoneMock src={screenSearch} alt="Bookary catalog search screen" className="landing-tilt" />
            </Reveal>
            <Reveal delay={120} className="mx-auto w-full max-w-[15rem]">
              <PhoneMock src={screenGenres} alt="Bookary genres screen" className="landing-tilt" />
            </Reveal>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {t.action.cards.map((c, i) => {
              const Icon = ACTION_ICONS[i] ?? Library;
              return (
                <Reveal key={c.title} delay={i * 100} className="h-full">
                  <div className="landing-glass landing-glass-lift h-full rounded-2xl p-6">
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/20 text-primary"><Icon className="h-6 w-6" /></div>
                    <h3 className="text-lg font-semibold">{c.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{c.description}</p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* For Libraries */}
      <section id="libraries" className="relative scroll-mt-24 px-4 py-16 sm:px-6">
        <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2">
          <Reveal>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">{t.forLibraries.eyebrow}</div>
            <h2 className="text-2xl font-bold sm:text-4xl">{t.forLibraries.title}</h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t.forLibraries.body}</p>
            <ul className="mt-6 space-y-3">
              {t.forLibraries.points.map((point) => (
                <li key={point} className="flex items-start gap-3 text-sm text-foreground/90">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  {point}
                </li>
              ))}
            </ul>
            <Link
              to="/auth"
              className="landing-gold-btn mt-8 inline-flex items-center gap-2 rounded-full px-8 py-3.5 text-base font-bold transition"
            >
              {t.forLibraries.cta} <ArrowRight className="h-4 w-4" />
            </Link>
          </Reveal>

          <Reveal delay={150} className="landing-glass landing-glass-lift rounded-3xl p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="min-w-0 truncate text-sm font-semibold">{t.forLibraries.panelTitle}</div>
              <Library className="h-5 w-5 shrink-0 text-accent" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              {t.forLibraries.panelStats.map((s) => (
                <div key={s.label} className="rounded-xl bg-background/50 p-4 text-center">
                  <div className="landing-gold-text text-2xl font-extrabold">{s.value}</div>
                  <div className="text-[11px] text-muted-foreground">{s.label}</div>
                </div>
              ))}
            </div>
            <div className="mt-5 space-y-2">
              {t.forLibraries.panelRows.map((row) => (
                <div key={row} className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-background/40 px-4 py-3 text-sm">
                  <span className="min-w-0">{row}</span>
                  <Check className="h-4 w-4 shrink-0 text-accent" />
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* Who Can Use Bookary */}
      <section className="relative px-4 py-16 sm:px-6">
        <Reveal className="mx-auto max-w-6xl text-center">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">{t.who.eyebrow}</div>
          <h2 className="text-2xl font-bold sm:text-4xl">{t.who.title}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-base text-muted-foreground">{t.who.body}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {t.who.types.map((type) => (
              <span key={type} className="landing-glass landing-glass-lift rounded-full px-4 py-2 text-sm text-foreground/90 transition">
                {type}
              </span>
            ))}
          </div>
        </Reveal>
      </section>

      {/* Roadmap */}
      <section id="roadmap" className="relative scroll-mt-24 px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <Reveal className="mb-12 text-center">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">{t.roadmap.eyebrow}</div>
            <h2 className="text-2xl font-bold sm:text-4xl">{t.roadmap.title}</h2>
            <p className="mx-auto mt-3 max-w-2xl text-base text-muted-foreground">{t.roadmap.body}</p>
          </Reveal>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {t.roadmap.phases.map((p, i) => (
              <Reveal key={p.phase} delay={i * 80} className="landing-glass landing-glass-lift relative rounded-2xl p-6">
                <div className="mb-1 text-xs font-bold uppercase tracking-wider text-accent">{p.phase}</div>
                <h3 className="text-lg font-semibold">{p.title}</h3>
                <ul className="mt-4 space-y-2">
                  {p.items.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-sm text-muted-foreground">
                      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${i === 0 ? "bg-accent" : "bg-muted-foreground/50"}`} />
                      {item}
                    </li>
                  ))}
                </ul>
                {i === 0 && (
                  <span className="landing-gold-btn absolute -top-2.5 right-4 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">{t.roadmap.live}</span>
                )}
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Download */}
      <section id="download" className="relative scroll-mt-24 px-4 py-16 sm:px-6">
        <div className="landing-glass relative mx-auto max-w-6xl overflow-hidden rounded-3xl px-6 py-10 sm:px-12">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-primary/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-accent/15 blur-3xl" />
          <div className="relative mx-auto max-w-2xl text-center">
            <Reveal>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">{t.download.eyebrow}</div>
              <h2 className="text-2xl font-bold sm:text-4xl">{t.download.title1}<br />{t.download.title2}</h2>
              <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-muted-foreground">{t.download.body}</p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link to="/auth" className="inline-flex items-center gap-2.5 rounded-xl border border-border/60 bg-background/50 px-5 py-3 text-sm font-semibold transition hover:border-accent/40">
                  <Smartphone className="h-5 w-5" />
                  <span className="text-left leading-tight"><span className="block text-[10px] text-muted-foreground">{t.download.appStoreSmall}</span>{t.download.appStore}</span>
                </Link>
                <Link to="/auth" className="inline-flex items-center gap-2.5 rounded-xl border border-border/60 bg-background/50 px-5 py-3 text-sm font-semibold transition hover:border-accent/40">
                  <Smartphone className="h-5 w-5" />
                  <span className="text-left leading-tight"><span className="block text-[10px] text-muted-foreground">{t.download.playSmall}</span>{t.download.play}</span>
                </Link>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Community Voices */}
      <section className="relative px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <Reveal className="mb-12 text-center">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">{t.voices.eyebrow}</div>
            <h2 className="text-2xl font-bold sm:text-4xl">{t.voices.title}</h2>
          </Reveal>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {t.voices.items.map((v, i) => (
              <Reveal key={v.name} delay={i * 80} as="figure" className="landing-glass landing-glass-lift flex flex-col rounded-2xl p-6">
                <Quote className="mb-3 h-5 w-5 text-accent" />
                <blockquote className={`flex-1 text-sm leading-relaxed text-foreground/90 ${v.ml ? "font-mal" : ""}`} lang={v.ml ? "ml" : undefined}>
                  {v.quote}
                </blockquote>
                <figcaption className="mt-5 flex items-center gap-3">
                  <div className="landing-gold-text grid h-10 w-10 shrink-0 place-items-center rounded-full bg-background/60 text-sm font-extrabold">{v.initial}</div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{v.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{v.role}</div>
                  </div>
                </figcaption>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="relative px-4 pb-20 sm:px-6">
        <Reveal className="mx-auto max-w-3xl text-center">
          <h2 className="landing-gold-text text-2xl font-extrabold sm:text-4xl">{t.finalCta.title}</h2>
          <p className="mx-auto mt-3 max-w-lg text-base text-muted-foreground">{t.finalCta.body}</p>
          <Link
            to="/auth"
            className="landing-gold-btn mt-7 inline-flex items-center justify-center gap-2 rounded-full px-8 py-4 text-lg font-bold transition sm:px-10"
          >
            {t.finalCta.cta} <ArrowRight className="h-5 w-5" />
          </Link>
        </Reveal>
      </section>

      {/* Footer */}
      <footer className="relative border-t border-border/50 bg-background/40 px-4 pt-12 pb-6 backdrop-blur sm:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2.5">
                <img src="/logo.png" alt="Bookary" className="h-10 w-auto object-contain" />
                <span className="text-sm font-bold tracking-tight">BOOKARY</span>
              </div>
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">{t.footer.about}</p>
              <p className="landing-gold-text mt-3 text-sm font-bold">{t.footer.slogan}</p>
              <div className="mt-4 flex gap-3">
                <a href="#" aria-label="Share" className="landing-glass grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:text-foreground"><Share2 className="h-4 w-4" /></a>
                <a href="#" aria-label="Website" className="landing-glass grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:text-foreground"><Globe className="h-4 w-4" /></a>
                <a href="#" aria-label="Community" className="landing-glass grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:text-foreground"><AtSign className="h-4 w-4" /></a>
                <a href="#" aria-label="Videos" className="landing-glass grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:text-foreground"><Play className="h-4 w-4" /></a>
              </div>
            </div>
            {t.footer.cols.map((col, ci) => (
              <div key={col.heading}>
                <h4 className="mb-4 text-sm font-semibold uppercase tracking-wider">{col.heading}</h4>
                <ul className="space-y-2.5">
                  {col.links.map((label, li) => (
                    <li key={label}>
                      <Link to={FOOTER_TARGETS[ci]?.[li] ?? "/auth"} className="text-sm text-muted-foreground hover:text-foreground">{label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-border/50 pt-6 text-xs text-muted-foreground sm:flex-row">
            <div className="flex flex-wrap items-center justify-center gap-4">
              <Link to="/about" className="hover:text-foreground">{t.footer.legal.about}</Link>
              <Link to="/contact" className="hover:text-foreground">{t.footer.legal.contact}</Link>
              <Link to="/privacy" className="hover:text-foreground">{t.footer.legal.privacy}</Link>
              <Link to="/terms" className="hover:text-foreground">{t.footer.legal.terms}</Link>
            </div>
            <p>{t.footer.copyright}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}