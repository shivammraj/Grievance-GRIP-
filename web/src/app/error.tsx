"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(JSON.stringify({ level: "error", event: "route_error", message: error.message }));
  }, [error]);

  return (
    <div
      role="alert"
      className="bg-white rounded-xl border border-red-200 p-8 max-w-lg mx-auto my-12 text-center space-y-4"
    >
      <div className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-[#B91C1C]">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h1 className="text-lg font-bold text-[#252525]">Something went wrong</h1>
      <p className="text-sm text-[#525252]">
        This view encountered an unexpected error while loading GRIP pilot records.
      </p>
      <button
        type="button"
        onClick={reset}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-[#C2410C] text-white hover:bg-[#B85F22] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        <span>Try again</span>
      </button>
    </div>
  );
}
