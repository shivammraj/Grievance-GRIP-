import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";

export default function NotFound() {
  return (
    <div className="bg-white rounded-xl border border-[#E7E5E4] p-10 max-w-lg mx-auto my-12 text-center space-y-4">
      <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF7F0] text-[#C2410C]">
        <SearchX className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-bold text-[#252525]">Page not found</h1>
      <p className="text-sm text-[#525252]">
        The requested GRIP cluster or workspace route does not exist in the pilot portal.
      </p>
      <Link
        href="/"
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-[#C2410C] text-white hover:bg-[#B85F22]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to Overview</span>
      </Link>
    </div>
  );
}
