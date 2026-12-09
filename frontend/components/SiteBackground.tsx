'use client';

export default function SiteBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 pointer-events-none select-none overflow-hidden menu-page-bg transform-gpu"
    >
      <img
        src="/images/project-bg.jpg"
        alt=""
        className="w-full h-full object-cover menu-bg-image scale-[1.01] transform-gpu"
      />
      <div className="absolute inset-0 menu-backdrop-overlay" />
    </div>
  );
}
