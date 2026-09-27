import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DriveVigilanciesManager } from "@/components/drive/DriveVigilanciesManager";

export default function DriveVigilanciesPage() {
  return (
    <div className="max-w-[760px] space-y-20">
      <div>
        <Link
          href="/arxius"
          className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary transition-colors mb-6 rounded-small"
        >
          <ArrowLeft size={14} /> Tornar als arxius
        </Link>
        <h1 className="text-page-title text-text-primary">Vigilàncies</h1>
        <p className="text-[13px] text-text-secondary mt-4">
          Consultes guardades: quan es processi un document nou semblant que puguis veure, rebràs una notificació.
        </p>
      </div>
      <DriveVigilanciesManager />
    </div>
  );
}
