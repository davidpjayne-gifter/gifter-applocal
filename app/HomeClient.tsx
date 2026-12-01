"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import SignOutButton from "@/app/gifts/SignOutButton";
import { safeFetchJson } from "@/app/lib/safeFetchJson";
import SeasonProgressBar from "@/app/components/SeasonProgressBar";

type ExploreCard = {
  label: string;
  href: string;
  proLocked?: boolean;
};

type SeasonSummary = {
  id: string;
  name: string;
  created_at: string | null;
  is_wrapped_up: boolean | null;
  budget: number | null;
  peopleCount: number;
  giftsCount: number;
  wrappedCount: number;
  spentTotal: number;
};

const EXPLORE_CARDS: ExploreCard[] = [
  { label: "Popular Right Now", href: "/explore/popular", proLocked: true },
  { label: "For Him", href: "/explore/for-him" },
  { label: "For Her", href: "/explore/for-her" },
  { label: "For Them", href: "/explore/for-them" },
  { label: "For the Home", href: "/explore/for-the-home" },
];

const EXPLORE_EMOJI: Record<string, string> = {
  "Popular Right Now": "🔥",
  "For Him": "👔",
  "For Her": "💄",
  "For Them": "🎁",
  "For the Home": "🏡",
};

function getSeasonEmoji(name: string) {
  const value = name.toLowerCase();
  if (value.includes("christmas") || value.includes("xmas")) return "🎄";
  if (value.includes("valentine")) return "💘";
  if (value.includes("birthday") || value.includes("bday")) return "🎂";
  if (value.includes("easter")) return "🐣";
  if (value.includes("wedding")) return "💍";
  if (value.includes("graduation")) return "🎓";
  if (value.includes("baby") || value.includes("shower")) return "🍼";
  if (value.includes("anniversary")) return "💖";
  return "🎁";
}

function wrappedPercent(wrapped: number, total: number) {
  return total > 0 ? Math.round((wrapped / total) * 100) : 0;
}

export default function HomeClient() {
  const router = useRouter();
  const [hasSession, setHasSession] = useState(false);
  const [isPro, setIsPro] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [seasonSummaries, setSeasonSummaries] = useState<SeasonSummary[]>([]);
  const [summaryLoaded, setSummaryLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function updateFromSession(session: typeof supabase.auth.getSession extends (...args: any) => Promise<infer R>
      ? R extends { data: { session: infer S } }
        ? S
        : null
      : null) {
      if (!mounted) return;
      setHasSession(Boolean(session));
      setSeasonSummaries([]);
      setSummaryLoaded(false);

      if (!session?.user?.id) {
        setIsPro(false);
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("is_pro,subscription_status")
        .eq("id", session.user.id)
        .maybeSingle();

      if (!mounted) return;
      const pro =
        profile?.subscription_status === "active" ||
        profile?.subscription_status === "trialing" ||
        profile?.subscription_status === "past_due" ||
        Boolean(profile?.is_pro);
      setIsPro(Boolean(pro));

      const result = await safeFetchJson("/api/gifts/summary");
      if (!mounted) return;
      if (result.ok && (result.json as any)?.ok) {
        setSeasonSummaries((result.json as any).seasons ?? []);
      } else {
        setSeasonSummaries([]);
      }
      setSummaryLoaded(true);
    }

    supabase.auth.getSession().then(({ data }) => updateFromSession(data.session));

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      updateFromSession(session);
    });

    return () => {
      mounted = false;
      authSub?.subscription?.unsubscribe();
    };
  }, []);

  const showEmptyState = hasSession && summaryLoaded && seasonSummaries.length === 0;
  const multiSeasonView = hasSession && summaryLoaded && seasonSummaries.length > 1;
  const singleSeasonSummary = seasonSummaries[0] ?? null;
  const loading = hasSession && !summaryLoaded;

  const formatMoney = (value: number) =>
    value.toLocaleString(undefined, { style: "currency", currency: "USD" });

  function handleHeroClick() {
    router.push(hasSession ? "/gifts" : "/login");
  }

  function handleExploreClick(card: ExploreCard) {
    if (card.proLocked && !isPro) {
      setShowUpgrade(true);
      return;
    }
    router.push(card.href);
  }

  function handleUpgrade() {
    setShowUpgrade(false);
    router.push("/upgrade");
  }

  const canOpenSingle = hasSession && summaryLoaded && !showEmptyState && !multiSeasonView && Boolean(singleSeasonSummary);

  return (
    <main className="app-screen">
      <header className="flex items-end justify-between pt-3">
        <div>
          <p className="footnote">Your seasons</p>
          <h1 className="large-title">GIFTer</h1>
        </div>
        <button type="button" onClick={() => setShowHelp(true)} className="btn btn-plain">
          Help
        </button>
      </header>

      <h2 className="group-label">My GIFTs</h2>

      {loading ? (
        <div className="group p-4">
          <div className="skeleton h-5 w-32" />
          <div className="skeleton mt-4 h-16 w-full" />
          <div className="skeleton mt-3 h-3 w-full" />
        </div>
      ) : !hasSession ? (
        <div className="group empty">
          <div className="headline">Sign in to see your seasons</div>
          <p className="subhead mt-1">Your people, gifts, and budgets stay on this device once you’re in.</p>
          <button type="button" onClick={handleHeroClick} className="btn btn-primary mt-5">
            Continue
          </button>
        </div>
      ) : showEmptyState ? (
        <div className="group empty">
          <div className="headline">No active seasons</div>
          <p className="subhead mt-1">Start a season for birthdays, holidays, or anything you’re GIFTing.</p>
          <Link href="/gifts" className="btn btn-primary mt-5">
            Start New Season
          </Link>
          <Link href="/settings#past-seasons" className="btn btn-plain mt-1">
            Past Seasons
          </Link>
          <p className="footnote mt-2">When you’re done GIFTing, you can wrap up a season.</p>
        </div>
      ) : (
        <div className="group">
          {multiSeasonView ? (
            seasonSummaries.slice(0, 3).map((season) => {
              const percent = wrappedPercent(season.wrappedCount, season.giftsCount);
              return (
                <Link key={season.id} href={`/gifts?seasonId=${season.id}`} className="row">
                  <span className="icon-bubble" aria-hidden>
                    {getSeasonEmoji(season.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="headline block truncate">{season.name}</span>
                    <span className="footnote block">
                      {season.peopleCount} people · {season.giftsCount} gifts · {percent}% wrapped
                    </span>
                    <span className="mt-2 block">
                      <SeasonProgressBar completed={season.wrappedCount} total={season.giftsCount} size="compact" />
                    </span>
                  </span>
                  <span className="chevron" aria-hidden>
                    ›
                  </span>
                </Link>
              );
            })
          ) : singleSeasonSummary ? (
            <div
              className={canOpenSingle ? "cursor-pointer" : undefined}
              onClick={() => {
                if (canOpenSingle) handleHeroClick();
              }}
              onKeyDown={(event) => {
                if (canOpenSingle && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  handleHeroClick();
                }
              }}
              role={canOpenSingle ? "button" : undefined}
              tabIndex={canOpenSingle ? 0 : undefined}
            >
              <div className="row">
                <span className="icon-bubble" aria-hidden>
                  {getSeasonEmoji(singleSeasonSummary.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="headline block">{singleSeasonSummary.name}</span>
                  <span className="footnote">Open · tap to view gifts</span>
                </span>
                <span className="chip chip-success">Open</span>
              </div>
              <div className="stat-grid">
                <div className="stat">
                  <div className="footnote">People</div>
                  <div className="stat-value">{singleSeasonSummary.peopleCount}</div>
                </div>
                <div className="stat">
                  <div className="footnote">Gifts</div>
                  <div className="stat-value">{singleSeasonSummary.giftsCount}</div>
                </div>
                {singleSeasonSummary.budget !== null ? (
                  <>
                    <div className="stat">
                      <div className="footnote">Budget</div>
                      <div className="stat-value">{formatMoney(singleSeasonSummary.budget)}</div>
                    </div>
                    <div className="stat">
                      <div className="footnote">Spent</div>
                      <div className="stat-value">{formatMoney(singleSeasonSummary.spentTotal)}</div>
                    </div>
                    <div className="stat">
                      <div className="footnote">Left</div>
                      <div className="stat-value">
                        {formatMoney(singleSeasonSummary.budget - singleSeasonSummary.spentTotal)}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="stat">
                    <div className="footnote">Spent</div>
                    <div className="stat-value">{formatMoney(singleSeasonSummary.spentTotal)}</div>
                  </div>
                )}
              </div>
              <div className="px-4 py-3">
                <div className="mb-2 flex items-center justify-between footnote">
                  <span>
                    Wrapped {singleSeasonSummary.wrappedCount} of {singleSeasonSummary.giftsCount}
                  </span>
                  <span>{wrappedPercent(singleSeasonSummary.wrappedCount, singleSeasonSummary.giftsCount)}%</span>
                </div>
                <SeasonProgressBar
                  completed={singleSeasonSummary.wrappedCount}
                  total={singleSeasonSummary.giftsCount}
                  size="compact"
                />
              </div>
            </div>
          ) : null}
          {multiSeasonView && seasonSummaries.length > 3 && (
            <div className="footnote px-4 py-3">+{seasonSummaries.length - 3} more seasons</div>
          )}
          {canOpenSingle && (
            <div className="px-4 pb-4">
              <button type="button" onClick={handleHeroClick} className="btn btn-primary">
                Open My GIFTs
              </button>
            </div>
          )}
        </div>
      )}

      <h2 className="group-label">Explore</h2>
      <div className="group">
        {EXPLORE_CARDS.map((card) => {
          const content = (
            <>
              <span className="icon-bubble" aria-hidden>
                {EXPLORE_EMOJI[card.label]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="headline block">{card.label}</span>
                <span className="footnote">{card.proLocked ? "Pro feature" : "Tap to explore"}</span>
              </span>
              {card.proLocked && <span className="chip">Pro</span>}
              <span className="chevron" aria-hidden>
                ›
              </span>
            </>
          );

          if (card.proLocked && !isPro) {
            return (
              <button key={card.label} type="button" onClick={() => handleExploreClick(card)} className="row w-full">
                {content}
              </button>
            );
          }

          return (
            <Link key={card.label} href={card.href} className="row">
              {content}
            </Link>
          );
        })}
      </div>

      {hasSession && (
        <div className="group mt-8">
          <SignOutButton className="btn btn-danger-text w-full" />
        </div>
      )}

      {showHelp && (
        <>
          <button type="button" className="sheet-backdrop" aria-label="Close help" onClick={() => setShowHelp(false)} />
          <div className="sheet">
            <div className="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="help-title">
              <div className="sheet-grabber" />
              <h2 id="help-title" className="title-2">
                Help with GIFTer
              </h2>
              <div className="mt-4 space-y-3 subhead">
                <p className="headline">Start a season</p>
                <p>
                  Create a season, set a budget, and pick a goal date so you can see what’s left as you go.
                </p>
                <p className="headline">Add people and gifts</p>
                <p>
                  Add the people you’re buying for, then add gifts under each person. Track the gift, the cost, and an
                  optional tracking number.
                </p>
                <p className="headline">See everything at a glance</p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>How many people you’re buying for</li>
                  <li>How much you’ve spent in total</li>
                  <li>How much you’ve spent on each person</li>
                </ul>
                <p className="headline">Track progress</p>
                <p>Update a gift when it arrives or is wrapped, so you always know when you’re done GIFTing.</p>
              </div>
              <button type="button" onClick={() => setShowHelp(false)} className="btn btn-primary mt-6">
                Done
              </button>
            </div>
          </div>
        </>
      )}

      {showUpgrade && (
        <>
          <button type="button" className="sheet-backdrop" aria-label="Close" onClick={() => setShowUpgrade(false)} />
          <div className="sheet">
            <div className="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="upgrade-title">
              <div className="sheet-grabber" />
              <h2 id="upgrade-title" className="title-2">
                Continue GIFTing stress-free
              </h2>
              <p className="subhead mt-3">
                Pro keeps all your people and gifts in one place so you never have to juggle limits.
              </p>
              <p className="subhead mt-2">Add more people, track more gifts, and finish every season with confidence.</p>
              <p className="footnote mt-3">Simple yearly plan. Cancel anytime.</p>
              <button type="button" onClick={handleUpgrade} className="btn btn-primary mt-5">
                Upgrade
              </button>
              <button type="button" onClick={() => setShowUpgrade(false)} className="btn btn-secondary mt-2">
                Not now
              </button>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
