'use client';

import React, { useEffect, useState } from 'react';
import HeaderClient from '@/components/HeaderClient';
import Footer from '@/components/Footer';
import { useUI } from '@/components/UIProvider';
import Link from 'next/link';
import api from '@/lib/api';
import { getApiErrorMessage, getApiErrorStatus } from '@/lib/apiError';
import { sanitizePolicyHtml } from '@/lib/sanitizeHtml';
import { ChevronRight } from 'lucide-react';
import { notFound } from 'next/navigation';

interface Section {
  id: string;
  title: string;
  icon: string;
  body: string;
}

export default function PrivacyPage() {
  const { theme } = useUI();
  const isDark = theme === 'dark';

  const [title, setTitle] = useState('Chính sách bảo mật');
  const [sections, setSections] = useState<Section[]>([]);
  const [updatedAt, setUpdatedAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [isNotFound, setIsNotFound] = useState(false);

  useEffect(() => {
    async function loadPolicy() {
      try {
        const res = await api.get('/policies/privacy');
        if (res.data?.success) {
          setTitle(res.data.data.title);
          setSections(res.data.data.content || []);
          if (res.data.data.updated_at) {
            setUpdatedAt(new Date(res.data.data.updated_at).toLocaleDateString('vi-VN'));
          }
        }
      } catch (err) {
        console.warn('Failed to load privacy policy:', getApiErrorMessage(err));
        if (getApiErrorStatus(err) === 404) {
          setIsNotFound(true);
        }
      } finally {
        setLoading(false);
      }
    }
    loadPolicy();
  }, []);

  if (isNotFound) {
    notFound();
  }



  return (
    <div className={`min-h-screen font-sans flex flex-col transition-colors duration-300 bg-transparent ${isDark ? 'text-zinc-300' : 'text-gray-700'}`}>
      <style>{`
        .policy-body-content ul {
          list-style-type: none;
          padding-left: 0.5rem;
          margin-top: 0.5rem;
          margin-bottom: 0.5rem;
        }
        .policy-body-content li {
          margin-bottom: 0.5rem;
          line-height: 1.625;
        }
        .policy-body-content p {
          margin-bottom: 0.75rem;
        }
        .policy-body-content strong {
          font-weight: 700;
          color: inherit;
        }
      `}</style>

      {/* HEADER */}
      <HeaderClient storeName="Pizza Genie" />

      {/* HERO HERO TITLE */}
      <section className={`relative py-6 md:py-8 overflow-hidden border-b transition-colors duration-300 ${isDark ? 'bg-[#0f0f0f] border-zinc-900' : 'bg-white border-gray-200'}`}>
        <div className="max-w-6xl mx-auto px-6">
          {/* Breadcrumbs */}
          <nav className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider mb-4">
            <Link href="/" className={`transition-colors ${isDark ? 'text-zinc-400 hover:text-[#f5c043]' : 'text-zinc-600 hover:text-[#9f280a]'}`}>Trang chủ</Link>
            <ChevronRight size={12} className={isDark ? 'text-zinc-600' : 'text-zinc-400'} />
            <span className={isDark ? 'text-[#f5c043]' : 'text-[#007a3f]'}>Chính sách & Điều khoản</span>
          </nav>

          <div className="flex flex-col items-start gap-4">
            <div className="space-y-2">
              <h1 className={`text-3xl md:text-4xl font-extrabold tracking-tight uppercase ${isDark ? 'text-white' : 'text-gray-900'}`}>
                {title}
              </h1>
            </div>
            
            {updatedAt && (
              <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold ${
                isDark ? 'bg-[#18181b] text-zinc-400 border border-zinc-800' : 'bg-stone-100 text-stone-700 border border-stone-200'
              }`}>
                <span>Cập nhật lần cuối: {updatedAt}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* MAIN CONTENT CONTAINER */}
      <main className="flex-grow max-w-6xl w-full mx-auto px-6 py-12">
        {loading ? (
          <div className="flex h-64 items-center justify-center">
            <span className={`text-sm font-semibold px-5 py-2.5 rounded-full border shadow-sm ${isDark ? 'bg-[#161311]/90 border-white/10 text-zinc-300' : 'bg-white/95 border-[#e2d6c3] text-[#3f3428]'}`}>
              Đang tải nội dung...
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-10">

            {/* SIDEBAR TABLE OF CONTENTS */}
            <aside className="lg:col-span-1">
              <div className={`sticky top-28 space-y-4 rounded-2xl border p-5 backdrop-blur-md transition-colors ${isDark ? 'bg-[#14110f]/92 border-white/[0.08]' : 'bg-white/95 border-[#e2d6c3] shadow-sm'}`}>
                <h3 className={`text-base font-bold mb-4 flex items-center gap-2 ${isDark ? 'text-white' : 'text-[#1c1208]'}`}>
                  <span>Mục lục nhanh</span>
                </h3>

                <nav className={`flex flex-col gap-1 border-l pl-3 ${isDark ? 'border-zinc-800' : 'border-[#e2d6c3]'}`}>
                  {sections.map((sec) => {
                    return (
                      <a
                        key={sec.id}
                        href={`#sec-${sec.id.replace('.', '-')}`}
                        className={`group flex items-center gap-2.5 py-2 text-[13.5px] font-semibold leading-relaxed transition-all duration-200 -ml-[13px] border-l-2 pl-3 border-transparent ${isDark
                            ? 'text-zinc-400 hover:text-white hover:pl-4 hover:border-[#f5c043]'
                            : 'text-[#4a3e30] hover:text-[#1c1208] hover:pl-4 hover:border-[#007a3f]'
                          }`}
                      >
                        <span>{sec.title}</span>
                      </a>
                    );
                  })}
                </nav>
              </div>
            </aside>

            {/* MAIN ARTICLES */}
            <article className="lg:col-span-3 space-y-12">
              <div className={`p-8 md:p-10 rounded-3xl border transition-colors duration-300 ${isDark ? 'bg-[#0d0d0d] border-zinc-900' : 'bg-white border-gray-200/80 shadow-sm'
                }`}>
                <div className="prose max-w-none space-y-10">
                  {sections.map((sec) => (
                    <section key={sec.id} id={`sec-${sec.id.replace('.', '-')}`} className="scroll-mt-24 space-y-4">
                      <h2 className={`text-xl font-extrabold tracking-wide flex items-center gap-3 border-b pb-3 uppercase ${isDark ? 'text-white border-zinc-900' : 'text-gray-900 border-gray-100'
                        }`}>
                        {sec.title}
                      </h2>
                      <div
                        className="space-y-3.5 leading-relaxed text-sm md:text-[14.5px] policy-body-content"
                        dangerouslySetInnerHTML={{ __html: sanitizePolicyHtml(sec.body) }}
                      />
                    </section>
                  ))}
                </div>
              </div>
            </article>
          </div>
        )}
      </main>

      {/* FOOTER */}
      <Footer />
    </div>
  );
}
