import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Copy } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../services/api";
import { formatKolkataTime } from "../../services/httpClient";

type Setup = { mode: "off" | "test" | "live"; webhookUrl: string; webhookSecretSet: boolean; lastWebhookAt: string | null; events: string[] };

const MODE = {
  off: "Not connected",
  test: "Test mode: no real money is taken",
  live: "Live: real payments",
};

/** Razorpay at a glance: which keys are in use, the webhook address to paste into Razorpay, and whether it works. */
export default function PaymentSetupCard() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .getPaymentSetup()
      .then((res) => (res?.success ? setSetup(res.data) : setError(res?.message || "Could not load the payment setup.")))
      .catch(() => setError("Could not load the payment setup."));
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(setup!.webhookUrl);
      toast.success("Webhook address copied");
    } catch {
      toast.error("Could not copy. Select the address and copy it.");
    }
  };

  const rows: Array<[string, boolean, string]> = setup
    ? [
        ["Payments", setup.mode !== "off", MODE[setup.mode]],
        ["Webhook secret", setup.webhookSecretSet, setup.webhookSecretSet ? "Set" : "Not set yet (RAZORPAY_WEBHOOK_SECRET)"],
        [
          "Last message from Razorpay",
          Boolean(setup.lastWebhookAt),
          setup.lastWebhookAt ? formatKolkataTime(setup.lastWebhookAt) : "None received yet",
        ],
      ]
    : [];

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
      <div>
        <h3 className="text-sm font-bold text-[#071527]">Razorpay payments &amp; webhook</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          The keys are set in the backend&apos;s environment variables. Changes there apply after a redeploy.
        </p>
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
      {!setup && !error && <p className="text-xs text-slate-500">Loading…</p>}
      {setup && (
        <>
          <dl className="divide-y divide-slate-100 text-xs">
            {rows.map(([label, ok, text]) => (
              <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <dt className="font-semibold text-slate-600">{label}</dt>
                <dd className={`inline-flex items-center gap-1.5 font-semibold ${ok ? "text-emerald-700" : "text-amber-700"}`}>
                  {ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />} {text}
                </dd>
              </div>
            ))}
          </dl>
          <div>
            <p className="text-xs font-semibold text-slate-600 mb-1.5">
              Webhook address: paste it in Razorpay (Account &amp; Settings → Webhooks)
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-800 break-all">
                {setup.webhookUrl}
              </code>
              <button
                type="button"
                onClick={copy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#071527] text-white text-xs font-bold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Copy
              </button>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-600 mb-1.5">Events to tick in Razorpay for this webhook</p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1">
              {setup.events.map((e) => (
                <li key={e} className="font-mono text-[11px] text-slate-700">
                  {e}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
