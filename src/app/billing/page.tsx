import type { Metadata } from "next";
import Link from "next/link";
import { BuyCredits } from "@/components/BuyCredits";
import { signedInUserId } from "@/lib/platform/auth";
import { billingSettings, creditPacks, formatUsd } from "@/lib/platform/billing";
import { platformReady } from "@/lib/platform/config";
import { ensureSignupGrant } from "@/lib/platform/credits";
import { offeredModels } from "@/lib/platform/models";
import { creditBalance, creditLedger, type CreditReason } from "@/lib/platform/store";
import { stripeReady } from "@/lib/platform/stripe";
import { isOwner } from "@/lib/studio/owner";

export const metadata: Metadata = { title: "Billing" };
export const dynamic = "force-dynamic";

const REASON: Record<CreditReason, string> = {
  signup_grant: "Welcome credits",
  purchase: "Credits bought",
  usage_model: "Model usage",
  usage_tool: "Built-in agent run",
  refund: "Refund",
  dispute: "Payment disputed",
  adjustment: "Adjustment",
};

function describe(reason: CreditReason, detail: Record<string, unknown>): string {
  if (reason === "usage_model" && typeof detail.model === "string") return `${REASON[reason]}, ${detail.model.split("/").pop()}`;
  if (reason === "usage_tool" && typeof detail.tool === "string") return `${REASON[reason]}, ${detail.tool.split("__").pop()}`;
  if (reason === "purchase" && typeof detail.pack === "string") return `${REASON[reason]}, ${detail.pack} pack`;
  return REASON[reason];
}

export default async function Billing({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const ready = platformReady().ready;
  const [{ checkout }, userId, owner] = await Promise.all([searchParams, ready ? signedInUserId() : Promise.resolve(null), isOwner()]);
  const settings = billingSettings();
  const packs = creditPacks();
  const canBuy = stripeReady();

  if (!ready || !userId) {
    return (
      <div className="page" style={{ maxWidth: 880 }}>
        <header className="page-head">
          <div>
            <h1>Billing</h1>
            <p>Agent Studio runs the models for you. You pay with prepaid credits: 1 credit is 1 cent of usage.</p>
          </div>
        </header>
        {ready ? (
          <div className="panel">
            <div className="panel-body">
              <p style={{ marginTop: 0 }}>Sign in with Google or GitHub to see your credits. New accounts start with {settings.signupCredits} free credits.</p>
              <Link className="btn" href="/sign-in?next=/billing">
                Sign in
              </Link>
            </div>
          </div>
        ) : (
          <div className="notice warn">Accounts aren&apos;t switched on for this deployment yet.</div>
        )}
      </div>
    );
  }

  if (!owner) await ensureSignupGrant(userId).catch(() => undefined);
  const [balance, ledger, models] = await Promise.all([creditBalance(userId), creditLedger(userId, 40), offeredModels()]);

  return (
    <div className="page" style={{ maxWidth: 880 }}>
      <header className="page-head">
        <div>
          <h1>Billing</h1>
          <p>Agent Studio runs the models for you. You pay with prepaid credits: 1 credit is 1 cent of usage. Credits don&apos;t expire.</p>
        </div>
      </header>

      {checkout === "success" && (
        <div className="notice" role="status" style={{ marginBottom: 18 }}>
          Payment received. Your credits appear here within a few seconds; refresh if they haven&apos;t yet.
        </div>
      )}
      {checkout === "cancelled" && (
        <div className="notice" role="status" style={{ marginBottom: 18 }}>
          Checkout was cancelled. You weren&apos;t charged.
        </div>
      )}

      <section className="panel balance-panel" aria-labelledby="balance-title">
        <div className="panel-body">
          <h2 id="balance-title" className="sr-only">
            Balance
          </h2>
          <p className="balance">
            {owner ? "Owner" : balance.toLocaleString()}
            <span>{owner ? "Your usage isn't charged." : balance === 1 ? "credit" : "credits"}</span>
          </p>
          {!owner && balance <= 0 && <p className="error-text" style={{ margin: 0 }}>You&apos;re out of credits. Chats and built-in agent runs are paused until you buy more.</p>}
        </div>
      </section>

      <section className="section" aria-labelledby="packs-title">
        <div className="section-head">
          <h2 id="packs-title">Buy credits</h2>
        </div>
        {!canBuy && <div className="notice warn" style={{ marginBottom: 14 }}>Buying credits isn&apos;t switched on yet.</div>}
        <div className="pack-grid">
          {packs.map((pack) => (
            <div key={pack.id} className="card pack">
              <h3>{pack.name}</h3>
              <p className="pack-credits">{pack.credits.toLocaleString()} credits</p>
              <p className="subtle" style={{ margin: "0 0 14px", fontSize: 13.5 }}>
                {pack.credits > pack.usdCents ? `${Math.round((pack.credits / pack.usdCents - 1) * 100)}% bonus credits` : "Pay as you go"}
              </p>
              <BuyCredits pack={pack.id} label={`Buy for ${formatUsd(pack.usdCents)}`} disabled={!canBuy} />
            </div>
          ))}
        </div>
        <p className="subtle" style={{ fontSize: 13, marginTop: 12 }}>Payments are handled by Stripe. Agent Studio never sees your card details.</p>
      </section>

      <section className="section" aria-labelledby="rates-title">
        <div className="section-head">
          <h2 id="rates-title">What things cost</h2>
        </div>
        <div className="panel">
          <div className="panel-body">
            <table className="rates">
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  <th scope="col">Per 1M input tokens</th>
                  <th scope="col">Per 1M output tokens</th>
                </tr>
              </thead>
              <tbody>
                {models.map((model) => (
                  <tr key={model.id}>
                    <td>{model.name}</td>
                    <td>{Math.ceil((model.price.input * 1e6 * settings.markup) / 0.01).toLocaleString()} credits</td>
                    <td>{Math.ceil((model.price.output * 1e6 * settings.markup) / 0.01).toLocaleString()} credits</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="subtle" style={{ fontSize: 13, margin: "12px 0 0" }}>
              Each model call costs at least 1 credit. A run of a built-in agent costs {settings.builtInToolCredits} credits. Agents you connect yourself run on your
              own infrastructure and cost nothing extra.
            </p>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="history-title">
        <div className="section-head">
          <h2 id="history-title">Recent activity</h2>
        </div>
        {ledger.length === 0 ? (
          <div className="panel empty">
            <p style={{ margin: 0 }}>No activity yet.</p>
          </div>
        ) : (
          <div className="panel">
            <div className="panel-body" style={{ paddingTop: 4, paddingBottom: 4 }}>
              <table className="rates">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">What</th>
                    <th scope="col" style={{ textAlign: "right" }}>
                      Credits
                    </th>
                    <th scope="col" style={{ textAlign: "right" }}>
                      Balance
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry, index) => (
                    <tr key={index}>
                      <td className="subtle">{new Date(entry.createdAt).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</td>
                      <td>{describe(entry.reason, entry.detail)}</td>
                      <td style={{ textAlign: "right" }} className={entry.delta > 0 ? "credit-in" : undefined}>
                        {entry.delta > 0 ? `+${entry.delta.toLocaleString()}` : entry.delta.toLocaleString()}
                      </td>
                      <td style={{ textAlign: "right" }}>{entry.balanceAfter.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
