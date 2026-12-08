import Image from "next/image";
import { QuoteRequestForm } from "@/components/leads/forms";

export const metadata = {
  title: "Get a free solar quote — NIKSOL Energy",
  description: "Solar for your home, shop, office, factory or farm. Tell us about your electricity bill and NIKSOL Energy will contact you with a free quote.",
};

export default function GetSolarPage() {
  return (
    <main className="min-h-dvh bg-gradient-to-b from-slate-900 to-slate-800 px-4 py-10 text-white">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center gap-3">
          <Image src="/icons/icon-192.png" alt="" width={44} height={44} className="rounded-lg" />
          <div className="text-lg font-semibold">NIKSOL Energy</div>
        </div>
        <h1 className="text-3xl font-bold leading-tight">Lower your electricity bill with solar</h1>
        <p className="mt-2 text-slate-300">On-grid, hybrid, off-grid, net metering, batteries and solar pumps for homes, shops, offices, factories and farms across Pakistan. Tell us a little about your needs and our engineers will contact you with a free quote.</p>
        <div className="mt-6 rounded-2xl bg-white p-5 text-slate-900 shadow-xl">
          <QuoteRequestForm />
        </div>
      </div>
    </main>
  );
}
