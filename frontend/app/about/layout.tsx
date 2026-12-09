import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'About Us | Pizza Genie',
  description: 'Learn more about Pizza Genie - our journey of culinary excellence, branches, and specialties.',
};

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
