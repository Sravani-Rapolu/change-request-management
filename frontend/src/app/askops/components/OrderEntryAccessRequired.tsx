import { ArrowLeft } from "lucide-react";
import { INVENTORY_MYACCESS_URL } from "@/modules/inventory/utils/moduleAuthConfig";

export default function OrderEntryAccessRequired({
  accessClaims,
  onBack,
  embedded = false,
}: {
  accessClaims: string[];
  onBack?: () => void;
  embedded?: boolean;
}) {
  const displayClaims = accessClaims.filter((claim) => claim.startsWith("DLHEO-"));
  const userClaim = displayClaims.find((claim) => claim.includes("RagUser"));
  const adminClaim = displayClaims.find((claim) => claim.includes("RagAdmin"));
  const fallbackClaims = displayClaims.length > 0 ? displayClaims : accessClaims;

  return (
    <main className={`flex items-center justify-center ${embedded ? "min-h-full px-4 py-4" : "min-h-screen bg-sky-50 px-6 py-12"}`}>
      <section className={`w-full max-w-xl rounded-xl border border-sky-200 bg-white text-center shadow-sm ${embedded ? "p-6" : "p-8"}`}>
        <h1 className="text-xl font-semibold text-slate-900">
          Order Entry access required
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Your account does not have access to Order Entry. Request access to one
          of the following roles in MyAccess:
        </p>
        <div className="mt-4 space-y-2 rounded-lg bg-sky-50 px-4 py-4">
          {userClaim ? (
            <>
              <p className="text-sm font-semibold text-slate-900">{userClaim}</p>
              {adminClaim && (
                <p className="text-xs text-slate-600">or {adminClaim}</p>
              )}
            </>
          ) : fallbackClaims.map((claim, index) => (
            <p
              key={claim}
              className={index === 0
                ? "text-sm font-semibold text-slate-900"
                : "text-xs text-slate-600"}
            >
              {index === 0 ? claim : `or ${claim}`}
            </p>
          ))}
        </div>
        <a
          href={INVENTORY_MYACCESS_URL}
          target="_blank"
          rel="noreferrer"
          className="mt-6 inline-flex rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          Request access in MyAccess
        </a>
        {onBack && (
          <div>
            <button
              type="button"
              onClick={onBack}
              className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-slate-900"
            >
              <ArrowLeft size={16} />
              Back to previous assistant
            </button>
          </div>
        )}
      </section>
    </main>
  );
}