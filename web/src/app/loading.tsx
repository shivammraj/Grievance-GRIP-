export default function Loading() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading view">
      <div className="h-8 w-64 rounded-lg bg-slate-200" />
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((k) => (
          <div key={k} className="h-24 rounded-xl bg-white border border-[#E7E5E4] p-4">
            <div className="h-3 w-24 bg-slate-200 rounded mb-3" />
            <div className="h-6 w-16 bg-slate-200 rounded" />
          </div>
        ))}
      </div>
      <div className="h-72 rounded-xl bg-white border border-[#E7E5E4]" />
    </div>
  );
}
