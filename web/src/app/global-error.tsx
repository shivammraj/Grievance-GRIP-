"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#FAFAF9] text-[#252525] flex items-center justify-center p-6">
        <div
          role="alert"
          className="bg-white rounded-xl border border-[#E7E5E4] p-8 max-w-md w-full text-center space-y-4 shadow-sm"
        >
          <h1 className="text-lg font-bold">GRIP Portal Unavailable</h1>
          <p className="text-sm text-[#525252]">
            An unexpected application error occurred. Reload to restore your officer session.
          </p>
          <button
            type="button"
            onClick={reset}
            className="px-4 py-2 rounded-lg text-sm font-medium text-[#C2410C] text-white hover:bg-[#B85F22]"
          >
            Reload Portal
          </button>
        </div>
      </body>
    </html>
  );
}
