import Link from "next/link";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

import RefreshAfterAdd from "./RefreshAfterAdd";
import NewSeasonSheet from "./NewSeasonSheet";
import ShareRecipientButton from "./ShareRecipientButton";
import RecipientWrapUpButton from "./RecipientWrapUpButton";
import SeasonBudgetPill from "./SeasonBudgetPill";
import SignOutButton from "./SignOutButton";
import GiftRow from "./GiftRow";
import SignInBanner from "./SignInBanner";
import ReopenRecipientButton from "./ReopenRecipientButton";
import HowThisWorks from "./HowThisWorks";
import AuthRedirectGate from "./AuthRedirectGate";
import RecipientDetailsSheet from "./RecipientDetailsSheet";
import WrapUpSeasonSheet from "./WrapUpSeasonSheet";
import SeasonGoalProgress from "./SeasonGoalProgress";
import SeasonalGiftIcon from "@/app/components/SeasonalGiftIcon";
import SeasonProgressBar from "@/app/components/SeasonProgressBar";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { FREE_GIFT_LIMIT, FREE_RECIPIENT_LIMIT, getProfileForUser, isPro } from "@/lib/entitlements";
import { getOrCreateCurrentList } from "@/lib/currentList";

/* ---------------- TYPES ---------------- */

type ShippingStatus = "unknown" | "in_transit" | "arrived";

type Gift = {
  id: string;
  title: string;
  recipient_name: string | null;
  cost: number | null;
  tracking_number: string | null;
  delivery_eta: string | null;
  shipping_status: ShippingStatus | null;
  wrapped: boolean | null;
  created_at?: string;
};

type Season = {
  id: string;
  name: string;
  list_id: string;
  is_active: boolean;
  budget: number | null;
  goal_date: string | null;
  created_at: string | null;
  is_wrapped_up: boolean | null;
  wrapped_up_at: string | null;
};

type RecipientWrapupRow = {
  season_id: string;
  list_id: string;
  recipient_key: string;
  wrapped_up_at: string | null;
  gender: string | null;
  age_range: string | null;
};

/* ---------------- HELPERS ---------------- */

function toTitleCase(str: string) {
  return str
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function normalizeStatus(status: any): ShippingStatus {
  if (status === "arrived" || status === "in_transit" || status === "unknown") return status;
  return "unknown";
}

function money(n: number) {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD" });
}

function recipientSummary(gifts: Gift[]) {
  const total = gifts.length;
  const wrappedCount = gifts.filter((g) => g.wrapped === true).length;
  const unwrappedCount = total - wrappedCount;

  const spend = gifts.reduce((sum, g) => sum + (typeof g.cost === "number" ? g.cost : 0), 0);
  const hasAnyCost = gifts.some((g) => typeof g.cost === "number" && !Number.isNaN(g.cost));

  return { total, wrappedCount, unwrappedCount, spend, hasAnyCost };
}

function seasonTotalSpent(allGifts: Gift[]) {
  return allGifts.reduce((sum, g) => sum + (typeof g.cost === "number" ? g.cost : 0), 0);
}

function isUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    v
  );
}

function formatRecipientDetails(gender: string | null, ageRange: string | null) {
  const genderLabel =
    gender === "male" ? "Male" : gender === "female" ? "Female" : null;

  const ageLabelMap: Record<string, string> = {
    "13-17": "13–17",
    "18-24": "18–24",
    "25-34": "25–34",
    "35-44": "35–44",
    "45-54": "45–54",
    "55-64": "55–64",
    "65+": "65+",
  };
  const ageLabel = ageRange ? ageLabelMap[ageRange] ?? null : null;

  const parts = [genderLabel, ageLabel].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

async function getUserIdFromCookie() {
  const cookieStore = await cookies();
  const token = cookieStore.get("sb-access-token")?.value ?? null;
  if (!token) return null;

  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
  if (userErr || !userData?.user?.id) return null;
  return userData.user.id;
}

/** Caller's list from getOrCreateCurrentList, and only if this season is on that list. */
async function ownedListIdForSeason(userId: string, seasonId: string) {
  const trimmed = seasonId.trim();
  if (!isUuid(trimmed)) return null;

  const { id: listId } = await getOrCreateCurrentList(userId);
  const { data: season } = await supabaseAdmin
    .from("seasons")
    .select("id")
    .eq("id", trimmed)
    .eq("list_id", listId)
    .maybeSingle();

  if (!season?.id) return null;
  return listId;
}

/* ---------------- SERVER ACTIONS ---------------- */

async function updateGiftStatus(formData: FormData) {
  "use server";

  const giftId = String(formData.get("giftId") || "");
  const status = String(formData.get("status") || "");

  if (!giftId) return;

  const userId = await getUserIdFromCookie();
  if (!userId) return;

  const { id: listId } = await getOrCreateCurrentList(userId);

  const { data: giftRow } = await supabaseAdmin
    .from("gifts")
    .select("id,recipient_name,season_id")
    .eq("id", giftId)
    .eq("list_id", listId)
    .maybeSingle();

  const seasonId = String(giftRow?.season_id ?? "").trim();
  const recipientKey =
    (giftRow?.recipient_name ?? "").trim().toLowerCase() || "unassigned";

  if (status === "wrapped") {
    await supabaseAdmin
      .from("gifts")
      .update({ wrapped: true, shipping_status: "arrived" })
      .eq("id", giftId)
      .eq("list_id", listId);
  } else if (status === "arrived") {
    await supabaseAdmin
      .from("gifts")
      .update({ wrapped: false, shipping_status: "arrived" })
      .eq("id", giftId)
      .eq("list_id", listId);
  } else if (status === "in_transit") {
    await supabaseAdmin
      .from("gifts")
      .update({ wrapped: false, shipping_status: "in_transit" })
      .eq("id", giftId)
      .eq("list_id", listId);
  } else {
    await supabaseAdmin
      .from("gifts")
      .update({ wrapped: false, shipping_status: "unknown" })
      .eq("id", giftId)
      .eq("list_id", listId);
  }

  if (seasonId && recipientKey) {
    const baseQuery = supabaseAdmin
      .from("gifts")
      .select("id,wrapped,recipient_name")
      .eq("list_id", listId)
      .eq("season_id", seasonId);

    const { data: recipientGifts } =
      recipientKey === "unassigned"
        ? await baseQuery.is("recipient_name", null)
        : await baseQuery.ilike("recipient_name", recipientKey);

    const normalizedGifts = (recipientGifts ?? []).filter((g) => {
      const nameKey = (g.recipient_name ?? "").trim().toLowerCase() || "unassigned";
      return nameKey === recipientKey;
    });

    const total = normalizedGifts.length;
    const wrappedCount = normalizedGifts.filter((g) => g.wrapped === true).length;

    if (total > 0 && wrappedCount === total) {
      await supabaseAdmin
        .from("recipient_wrapups")
        .upsert(
          {
            season_id: seasonId,
            list_id: listId,
            recipient_key: recipientKey,
            wrapped_up_at: new Date().toISOString(),
          },
          { onConflict: "season_id,list_id,recipient_key" }
        );
    } else {
      await supabaseAdmin
        .from("recipient_wrapups")
        .update({ wrapped_up_at: null })
        .eq("season_id", seasonId)
        .eq("list_id", listId)
        .eq("recipient_key", recipientKey);
    }
  }

  revalidatePath("/gifts");
}

async function markRecipientWrappedUp(formData: FormData) {
  "use server";

  const recipientKey = String(formData.get("recipientKey") || "");
  const seasonId = String(formData.get("seasonId") || "").trim();

  if (!recipientKey || !seasonId) return;

  const userId = await getUserIdFromCookie();
  if (!userId) return;

  const listId = await ownedListIdForSeason(userId, seasonId);
  if (!listId) return;

  const q = supabaseAdmin
    .from("gifts")
    .update({ wrapped: true, shipping_status: "arrived" })
    .eq("list_id", listId)
    .eq("season_id", seasonId);

  if (recipientKey === "unassigned") {
    await q.is("recipient_name", null);
  } else {
    await q.ilike("recipient_name", recipientKey);
  }

  await supabaseAdmin
    .from("recipient_wrapups")
    .upsert(
      {
        season_id: seasonId,
        list_id: listId,
        recipient_key: recipientKey,
        wrapped_up_at: new Date().toISOString(),
      },
      { onConflict: "season_id,list_id,recipient_key" }
    );

  revalidatePath("/gifts");
}

async function reopenRecipient(formData: FormData) {
  "use server";

  const recipientKey = String(formData.get("recipientKey") || "").trim().toLowerCase();
  const seasonId = String(formData.get("seasonId") || "").trim();

  if (!recipientKey || !seasonId) return;

  const userId = await getUserIdFromCookie();
  if (!userId) return;

  const listId = await ownedListIdForSeason(userId, seasonId);
  if (!listId) return;

  await supabaseAdmin
    .from("recipient_wrapups")
    .delete()
    .eq("season_id", seasonId)
    .eq("list_id", listId)
    .eq("recipient_key", recipientKey);

  revalidatePath("/gifts");
}

async function wrapUpSeason(formData: FormData) {
  "use server";

  const seasonId = String(formData.get("seasonId") || "").trim();
  if (!seasonId) return;

  const userId = await getUserIdFromCookie();
  if (!userId) return;

  const listId = await ownedListIdForSeason(userId, seasonId);
  if (!listId) return;

  await supabaseAdmin
    .from("seasons")
    .update({ is_wrapped_up: true, wrapped_up_at: new Date().toISOString() })
    .eq("id", seasonId)
    .eq("list_id", listId);

  revalidatePath("/gifts");
}

async function reopenSeason(formData: FormData) {
  "use server";

  const seasonId = String(formData.get("seasonId") || "").trim();
  if (!seasonId) return;

  const userId = await getUserIdFromCookie();
  if (!userId) return;

  const listId = await ownedListIdForSeason(userId, seasonId);
  if (!listId) return;

  await supabaseAdmin
    .from("seasons")
    .update({ is_wrapped_up: false, wrapped_up_at: null })
    .eq("id", seasonId)
    .eq("list_id", listId);

  revalidatePath("/gifts");
}

async function updateRecipientDetails(formData: FormData) {
  "use server";

  const recipientKey = String(formData.get("recipientKey") || "").trim().toLowerCase();
  const seasonId = String(formData.get("seasonId") || "").trim();
  const genderRaw = String(formData.get("gender") || "").trim();
  const ageRangeRaw = String(formData.get("ageRange") || "").trim();

  if (!recipientKey || !seasonId) return;

  const userId = await getUserIdFromCookie();
  if (!userId) return;

  const listId = await ownedListIdForSeason(userId, seasonId);
  if (!listId) return;

  const payload = {
    season_id: seasonId,
    list_id: listId,
    recipient_key: recipientKey,
    gender: genderRaw || null,
    age_range: ageRangeRaw || null,
  };

  await supabaseAdmin
    .from("recipient_wrapups")
    .upsert(payload, { onConflict: "season_id,list_id,recipient_key" });

  revalidatePath("/gifts");
}

/* ---------------- PAGE ---------------- */

export default async function GiftsPage(props: {
  searchParams?: Promise<{ season?: string; seasonId?: string; upgraded?: string }> | { season?: string; seasonId?: string; upgraded?: string };
}) {
  const searchParams = props.searchParams ? await props.searchParams : undefined;
  const seasonParam =
    typeof searchParams?.seasonId === "string" ? searchParams.seasonId.trim() : "";
  const requestedSeasonId =
    seasonParam || (typeof searchParams?.season === "string" ? searchParams.season.trim() : "");
  const upgraded =
    typeof searchParams?.upgraded === "string" ? searchParams.upgraded.trim() === "1" : false;

  const cookieStore = await cookies();
  const token = cookieStore.get("sb-access-token")?.value ?? null;
  let userId: string | null = null;

  if (token) {
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (!userErr && userData?.user?.id) {
      userId = userData.user.id;
    }
  }

  if (!userId) {
    return (
      <main className="app-screen">
        <SignInBanner />
        <h1 className="large-title pt-3">My GIFTs</h1>
        <div className="group empty mt-6">
          <div className="headline">Welcome back</div>
          <div className="footnote mt-1">Logging you in…</div>
          <AuthRedirectGate />
          <Link href="/" className="btn btn-plain mt-2">
            Back to home
          </Link>
        </div>
      </main>
    );
  }

  const upgradedBanner = upgraded ? (
    <div className="group mb-4 px-4 py-3">
      <div className="headline">You’re Pro. Thanks for upgrading.</div>
      <div className="footnote mt-1">Your Pro plan is active. Enjoy unlimited GIFTing.</div>
    </div>
  ) : null;

  let listIdForClient = "";

  try {
    const list = await getOrCreateCurrentList(userId);
    listIdForClient = list.id;
  } catch (err: any) {
    return (
      <main className="app-screen">
        {upgradedBanner}
        <h1 className="large-title pt-3">My GIFTs</h1>
        <p className="mt-3 text-sm" style={{ color: "var(--danger)" }}>Failed to load your gift list.</p>
      </main>
    );
  }

  const { data: seasons, error: seasonsErr } = await supabaseAdmin
    .from("seasons")
    .select("id,name,list_id,is_active,budget,goal_date,created_at,is_wrapped_up,wrapped_up_at")
    .eq("list_id", listIdForClient)
    .order("created_at", { ascending: false });

  if (seasonsErr) {
    return (
      <main className="app-screen">
        {upgradedBanner}
        <h1 className="large-title pt-3">My GIFTs</h1>
        <p className="mt-3 text-sm" style={{ color: "var(--danger)" }}>Failed to load seasons.</p>
      </main>
    );
  }

  const requestedSeason = requestedSeasonId
    ? (seasons ?? []).find((season) => season.id === requestedSeasonId) ?? null
    : null;

  const activeSeason = requestedSeason ?? (seasons ?? []).find((season) => season.is_active) ?? null;
  const isSeasonWrapped = Boolean(activeSeason?.is_wrapped_up);

  if (!activeSeason) {
    return (
      <main className="app-screen">
        <SignInBanner />
        {upgradedBanner}
        <h1 className="large-title pt-3">My GIFTs</h1>
        <div className="group empty mt-6">
          <div className="headline">Start your first season</div>
          <div className="subhead mt-1">Create a season to start adding gifts.</div>
          <div className="mt-5">
            <NewSeasonSheet listId={listIdForClient} />
          </div>
        </div>
        <div className="mt-6 flex justify-center">
          <SignOutButton />
        </div>
      </main>
    );
  }

  const { data: giftsRaw } = await supabaseAdmin
    .from("gifts")
    .select("*")
    .eq("list_id", listIdForClient)
    .eq("season_id", activeSeason.id)
    .order("recipient_name", { ascending: true })
    .order("created_at", { ascending: false });

  const gifts: Gift[] = (giftsRaw ?? []).map((g: any) => ({
    ...g,
    shipping_status: normalizeStatus(g.shipping_status),
    wrapped: Boolean(g.wrapped),
  }));

  const totalSpent = seasonTotalSpent(gifts);
  const wrappedGiftsInSeason = gifts.filter((g) => g.wrapped === true).length;
  const totalGiftsInSeason = gifts.length;
  const giftsUsed = gifts.length;
  const existingRecipientKeys = Array.from(
    new Set(
      gifts
        .map((g) => (g.recipient_name ?? "").trim())
        .filter(Boolean)
        .map((name) => name.toLowerCase())
    )
  );
  const recipientsUsed = existingRecipientKeys.length;

  let profile = null;
  if (userId) {
    try {
      profile = await getProfileForUser(userId);
    } catch {
      profile = null;
    }
  }
  const userIsPro = profile ? isPro(profile) : false;

  const grouped = gifts.reduce<Record<string, Gift[]>>((acc, gift) => {
    const key = (gift.recipient_name?.trim() || "unassigned").toLowerCase();
    acc[key] ||= [];
    acc[key].push(gift);
    return acc;
  }, {});

  const recipientKeys = Object.keys(grouped);

  const { data: wrapupsRaw } = await supabaseAdmin
    .from("recipient_wrapups")
    .select("season_id,list_id,recipient_key,wrapped_up_at,gender,age_range")
    .eq("season_id", activeSeason.id)
    .eq("list_id", listIdForClient);

  const wrapups = (wrapupsRaw ?? []) as RecipientWrapupRow[];
  const wrapupsByRecipient = new Map(wrapups.map((r) => [r.recipient_key, r]));
  const wrapupSet = new Set(
    wrapups.filter((r) => Boolean(r.wrapped_up_at)).map((r) => r.recipient_key)
  );

  const sortedRecipientKeys = [...recipientKeys].sort((a, b) => {
    const aWU = wrapupSet.has(a);
    const bWU = wrapupSet.has(b);
    return Number(aWU) - Number(bWU);
  });

  const seasonIdForClient = String(activeSeason.id ?? "").trim();

  return (
    <>
      <main className="app-screen">
        <SignInBanner />
        {upgradedBanner}
        <header className="flex items-start justify-between gap-3 pt-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SeasonalGiftIcon size="text-2xl" className="mb-0 justify-start" />
              <h1 className="large-title">My GIFTs</h1>
            </div>
            <p className="footnote mt-1">{activeSeason.name}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            {isSeasonWrapped && <span className="chip chip-success">Wrapped</span>}
            <HowThisWorks />
          </div>
        </header>

        <section className="group mt-5">
          <div className="stat-grid">
            <div className="stat">
              <div className="footnote">People</div>
              <div className="stat-value">{sortedRecipientKeys.length}</div>
            </div>
            <div className="stat">
              <div className="footnote">Spent</div>
              <div className="stat-value">{money(totalSpent)}</div>
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="mb-2 flex items-center justify-between footnote">
              <span>Season progress</span>
              <span>
                {wrappedGiftsInSeason}/{totalGiftsInSeason} wrapped
              </span>
            </div>
            <SeasonProgressBar completed={wrappedGiftsInSeason} total={totalGiftsInSeason} size="default" />
            <SeasonGoalProgress
              goalDate={activeSeason.goal_date ?? null}
              createdAt={activeSeason.created_at ?? null}
              seasonId={seasonIdForClient}
            />
            <div className="mt-3">
              <SeasonBudgetPill
                seasonId={seasonIdForClient}
                totalSpent={totalSpent}
                initialBudget={activeSeason.budget ?? null}
                locked={isSeasonWrapped}
              />
            </div>
          </div>
        </section>

      {gifts.length === 0 ? (
        <div className="group empty mt-4">
          <div className="headline">Start by adding a person</div>
          <div className="subhead mt-1">Add someone you’re buying for, then add gifts under them.</div>
          <div className="mt-4">
            <RefreshAfterAdd
              listId={listIdForClient}
              seasonId={seasonIdForClient}
              recipientName={null}
              isPro={userIsPro}
              giftsUsed={giftsUsed}
              recipientsUsed={recipientsUsed}
              freeGiftLimit={FREE_GIFT_LIMIT}
              freeRecipientLimit={FREE_RECIPIENT_LIMIT}
              existingRecipientKeys={existingRecipientKeys}
              triggerVariant="inline"
              locked={isSeasonWrapped}
            />
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {sortedRecipientKeys.map((key) => {
            const list = grouped[key];
            const displayName = key === "unassigned" ? "Unassigned" : toTitleCase(key);

            const { total, wrappedCount, unwrappedCount, spend, hasAnyCost } = recipientSummary(list);
            const hasWrapupRecord = wrapupSet.has(key);
            const isWrappedUp = hasWrapupRecord;
            const details = wrapupsByRecipient.get(key) ?? null;
            const detailsLine = formatRecipientDetails(details?.gender ?? null, details?.age_range ?? null);
            const allGiftsWrappedNow = total > 0 && wrappedCount === total;
            const needsWork = hasWrapupRecord && !allGiftsWrappedNow;

            if (isWrappedUp) {
              return (
                <section key={key} className="group">
                  {/* Header (NOT inside reopen form, so RecipientDetailsSheet can use its own form) */}
                  <div className="row items-start">
                    <span className="avatar" aria-hidden>
                      {displayName.slice(0, 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="headline">{displayName}</div>
                      <div className="footnote">
                        {total} gifts · {hasAnyCost ? money(spend) : "$0.00"} spent
                        {detailsLine ? ` · ${detailsLine}` : ""}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <span className="chip">
                          {wrappedCount}/{total} wrapped
                        </span>
                        {needsWork ? (
                          <span className="chip chip-danger">Needs work</span>
                        ) : (
                          <span className="chip chip-success">All wrapped</span>
                        )}
                      </div>
                      <form action={reopenRecipient} className="m-0 mt-1">
                        <input type="hidden" name="recipientKey" value={key} />
                        <input type="hidden" name="listId" value={listIdForClient} />
                        <input type="hidden" name="seasonId" value={seasonIdForClient} />
                        <ReopenRecipientButton className="btn btn-plain px-0" title="Click to reopen">
                          Reopen
                        </ReopenRecipientButton>
                      </form>
                    </div>
                  </div>
                </section>
              );
            }

            return (
              <section key={key} className="group">
                <div className="row items-start">
                  <span className="avatar" aria-hidden>
                    {displayName.slice(0, 1)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="headline">{displayName}</div>
                        <div className="footnote">
                          {total} gifts · {hasAnyCost ? money(spend) : "$0.00"} spent
                          {detailsLine ? ` · ${detailsLine}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <span className="chip">
                        {wrappedCount}/{total} wrapped
                      </span>
                      {unwrappedCount > 0 ? (
                        <span className="chip chip-danger">{unwrappedCount} to wrap</span>
                      ) : (
                        <span className="chip chip-success">All wrapped</span>
                      )}
                    </div>
                    <div className="progress mt-3">
                      <span style={{ width: `${Math.round((wrappedCount / Math.max(total, 1)) * 100)}%` }} />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <RefreshAfterAdd
                        listId={listIdForClient}
                        seasonId={seasonIdForClient}
                        recipientName={key === "unassigned" ? null : displayName}
                        isPro={userIsPro}
                        giftsUsed={giftsUsed}
                        recipientsUsed={recipientsUsed}
                        freeGiftLimit={FREE_GIFT_LIMIT}
                        freeRecipientLimit={FREE_RECIPIENT_LIMIT}
                        existingRecipientKeys={existingRecipientKeys}
                        triggerVariant="inline"
                        locked={isSeasonWrapped}
                      />
                      <form action={markRecipientWrappedUp} className="m-0">
                        <input type="hidden" name="recipientKey" value={key} />
                        <input type="hidden" name="listId" value={listIdForClient} />
                        <input type="hidden" name="seasonId" value={seasonIdForClient} />
                        <RecipientWrapUpButton
                          disabled={list.length === 0 || isSeasonWrapped}
                          label="Mark All Wrapped Up"
                          confirmText={`Wrap up ${displayName}?\n\nThis will mark all gifts as wrapped and collapse this section (you can reopen it anytime).`}
                          autoWrap
                          totalGifts={total}
                          wrappedCount={wrappedCount}
                        />
                      </form>
                    </div>
                  </div>
                </div>

                <ul className="m-0 list-none px-4 pb-2">
                  {list.map((gift) => (
                    <GiftRow
                      key={gift.id}
                      gift={gift}
                      updateGiftStatus={updateGiftStatus}
                      isSeasonWrapped={isSeasonWrapped}
                    />
                  ))}
                </ul>

                {list.length > 0 && (
                  <div className="px-4 pb-4">
                    <ShareRecipientButton
                      scope="recipient"
                      recipientKey={key}
                      recipientName={displayName}
                      listId={listIdForClient}
                      seasonId={seasonIdForClient}
                    />
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {gifts.length > 0 && (
        <div className="mt-4">
          <RefreshAfterAdd
            listId={listIdForClient}
            seasonId={seasonIdForClient}
            recipientName={null}
            isPro={userIsPro}
            giftsUsed={giftsUsed}
            recipientsUsed={recipientsUsed}
            freeGiftLimit={FREE_GIFT_LIMIT}
            freeRecipientLimit={FREE_RECIPIENT_LIMIT}
            existingRecipientKeys={existingRecipientKeys}
            triggerVariant="inline"
            locked={isSeasonWrapped}
          />
        </div>
      )}

      {sortedRecipientKeys.length > 0 && (
        <div className="mt-4">
          <ShareRecipientButton
            scope="list"
            listId={listIdForClient}
            seasonId={seasonIdForClient}
          />
        </div>
      )}

      <div className="mt-6 flex flex-col gap-2">
        <NewSeasonSheet listId={listIdForClient} />
        <WrapUpSeasonSheet
          listId={listIdForClient}
          seasonId={seasonIdForClient}
          isWrapped={isSeasonWrapped}
          onWrap={wrapUpSeason}
          onReopen={reopenSeason}
        />
      </div>
      {isSeasonWrapped && (
        <p className="footnote mt-2 text-center">This season is wrapped. Reopen to edit.</p>
      )}
      <div className="mt-6">
        <SignOutButton className="btn btn-danger-text w-full" />
      </div>
      </main>
    </>
  );
}
