export default function DoctorLoading() {
  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-6">
      <div className="w-full max-w-5xl flex flex-col gap-4">
        <div className="h-14 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest skeleton-box" />
        <div className="h-96 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest skeleton-box" />
      </div>
    </div>
  );
}
