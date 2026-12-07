import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Study Plan | Learning Roadmap',
  description: 'Build a clear, practical roadmap for what you want to learn.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
