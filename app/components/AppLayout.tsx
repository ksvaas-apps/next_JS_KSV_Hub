'use client';

import { useState } from 'react';
import NavigationSidebar from './Navigation';
import { SessionProvider } from 'next-auth/react';
import { usePathname } from 'next/navigation';

interface AppLayoutProps {
  children: React.ReactNode;
}

// Pages that should not show the navigation sidebar
const NO_NAV_ROUTES = ['/', '/signup'];

export default function AppLayout({ children }: AppLayoutProps) {
  const pathname = usePathname();
  const showNav = !NO_NAV_ROUTES.includes(pathname);
  const [isNavExpanded, setIsNavExpanded] = useState(true);

  return (
    <div className="flex h-screen bg-white overflow-hidden">
      {/* Sidebar Navigation - hidden on certain routes */}
      {showNav && (
        <NavigationSidebar
          isNavExpanded={isNavExpanded}
          setIsNavExpanded={setIsNavExpanded}
        />
      )}

      {/* Main Content Area - collapse nav on any interaction */}
      <main
        className="flex-1 overflow-y-auto bg-gradient-to-br from-gray-50 via-white to-gray-50 transition-all duration-150 ease-in-out"
        onClick={() => { if (isNavExpanded) setIsNavExpanded(false); }}
      >
        {children}
      </main>
    </div>
  );
}
