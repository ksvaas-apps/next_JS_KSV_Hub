'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useSecureSession } from '@/app/hooks/useSecureSession';

interface NavigationSidebarProps {
  isNavExpanded: boolean;
  setIsNavExpanded: (v: boolean) => void;
}

interface NavItem {
  label: string;
  href?: string;
  icon: React.ReactNode;
  children?: Omit<NavItem, 'icon' | 'children'>[];
}

const ChevronDown = ({ className }: any) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <polyline points="6 9 12 15 18 9"></polyline>
  </svg>
);

const Menu = ({ className }: any) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <line x1="3" y1="6" x2="21" y2="6"></line>
    <line x1="3" y1="12" x2="21" y2="12"></line>
    <line x1="3" y1="18" x2="21" y2="18"></line>
  </svg>
);

const X = ({ className }: any) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <line x1="18" y1="6" x2="6" y2="18"></line>
    <line x1="6" y1="6" x2="18" y2="18"></line>
  </svg>
);

const navigationItems: NavItem[] = [
  {
    label: 'Overview',
    href: '/dashboard',
    icon: '📊',
  },
  {
    label: 'Finance',
    href: '/finance',
    icon: '💰',
    children: [
      { label: 'Fin Institution', href: '/finance/institutions' },
      { label: 'Fin Account', href: '/finance/accounts' },
      { label: 'Statement Import', href: '/finance/stmt-import' },
      { label: 'Stmt Error Mgt', href: '/finance/stmt-errors' },
      { label: 'Stmt Validation', href: '/finance/stmt-validation' },
      { label: 'Loan Repayment Error Mgmt', href: '/finance/rpmt-errors' },
      { label: 'Loan Repayment Validation', href: '/finance/rpmt-validation' },
      { label: 'Processing Status', href: '/finance/processing-status' },
      { label: 'Billing & Fees', href: '/finance/billing' },
    ],
  },
  {
    label: 'GST',
    href: '/gst',
    icon: '📋',
    children: [
      { label: 'Invoice Management', href: '/gst/invoices' },
      { label: 'Invoice Verification', href: '/gst/verification' },
      { label: 'Reconciliation', href: '/gst/reconciliation' },
      { label: 'Credit Ledger', href: '/gst/credit-ledger' },
      { label: 'Pending Documents', href: '/gst/pending-documents' },
      { label: 'Filing Tracker', href: '/gst/filing-tracker' },
    ],
  },
  {
    label: 'Task',
    href: '/task',
    icon: '✓',
    children: [
      { label: 'Task Management', href: '/task' },
      { label: 'Deadlines', href: '/task/deadlines' },
    ],
  },
  {
    label: 'Client',
    href: '/client',
    icon: '👥',
    children: [
      { label: 'Client Management', href: '/client/client-management' },
      { label: 'Client Assignment', href: '/client/client-assignment' },
      { label: 'Requirements', href: '/client/requirements' },
      { label: 'Communication Log', href: '/client/communication-log' },
      { label: 'Document Checklist', href: '/client/document-checklist' },
    ],
  },
  {
    label: 'HR',
    href: '/hr',
    icon: '👤',
    children: [
      { label: 'Employee Profile', href: '/hr/employee-profile' },
      { label: 'Attendance & Leave', href: '/hr/attendance' },
    ],
  },
  {
    label: 'Admin',
    href: '/admin',
    icon: '⚙️',
    children: [
      { label: 'Admin Dashboard', href: '/admin/dashboard' },
      { label: 'Signup Approvals', href: '/admin/signup-approvals' },
      { label: 'Employee Deactivation', href: '/admin/employee-deactivation' },
      { label: 'Role Assignment', href: '/admin/role-assignment' },
      { label: 'Form Access', href: '/admin/form-access' },
      { label: 'LOV Management', href: '/admin/lov-management' },
      { label: 'View Report', href: '/admin/view-report' },
      { label: 'Permission Matrix', href: '/admin/permission-matrix' },
      { label: 'Audit Log', href: '/admin/audit-log' },
      { label: 'Workload Report', href: '/admin/workload' },
      { label: 'Proc Audit Config', href: '/admin/proc-audit-config' },
    ],
  },
  {
    label: 'Communication',
    href: '/communication',
    icon: '💬',
    children: [
      { label: 'Mail Dashboard', href: '/communication/mails' },
      { label: 'Unassigned Mails', href: '/communication/unassigned-mails' },
      { label: 'Call Dashboard', href: '/communication/calls' },
    ],
  },
  {
    label: 'Utilities',
    href: '/utilities',
    icon: '🔧',
    children: [
      { label: 'XML Converter', href: '/utilities/xml-converter' },
      { label: 'Trade Name Extractor', href: '/utilities/trade-name-extractor' },
    ],
  },
];

export default function NavigationSidebar({ isNavExpanded, setIsNavExpanded }: NavigationSidebarProps) {
  const pathname = usePathname();
  const { data: session } = useSecureSession();
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set(['Finance']));

  const userName = session?.user?.name ?? 'User';
  const userEmail = session?.user?.email ?? '';
  const userInitial = userName.charAt(0).toUpperCase();
  const photoUrl = (session?.user as any)?.photoUrl as string | null | undefined;

  const toggleNavCollapse = () => {
    setIsNavExpanded(!isNavExpanded);
  };

  const toggleExpand = (label: string) => {
    // If nav is collapsed and item has children, expand the nav
    if (!isNavExpanded) {
      setIsNavExpanded(true);
      setExpandedItems(new Set([label]));
      return;
    }
    
    // If nav is expanded, close all others and open this one
    const newExpanded = new Set(expandedItems);
    if (newExpanded.has(label)) {
      newExpanded.delete(label);
    } else {
      // Close all other expanded items and open only this one
      newExpanded.clear();
      newExpanded.add(label);
    }
    setExpandedItems(newExpanded);
  };

  const handleNavItemClick = () => {
    // Close navigation after selecting an item
    setIsNavExpanded(false);
  };

  const isActive = (href?: string) => {
    if (!href) return false;
    return pathname === href || pathname.startsWith(href + '/');
  };

  const renderNavItem = (item: NavItem, depth = 0) => {
    const hasChildren = item.children && item.children.length > 0;
    const isItemActive = isActive(item.href);
    const isExpanded = expandedItems.has(item.label);

    if (!isNavExpanded) {
      // Collapsed view - show icons only
      return (
        <div key={item.label} className="group related">
          {hasChildren ? (
            <button
              title={item.label}
              onClick={() => toggleExpand(item.label)}
              className={`w-full flex items-center justify-center h-12 rounded-lg transition-all duration-200 ${
                isItemActive
                  ? 'bg-gradient-to-r from-indigo-500 to-indigo-600 text-white shadow-lg'
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              <span className="text-xl">{item.icon}</span>
            </button>
          ) : (
            <Link
              href={item.href || '#'}
              title={item.label}
              onClick={handleNavItemClick}
              className={`flex items-center justify-center h-12 rounded-lg transition-all duration-200 block ${
                isItemActive
                  ? 'bg-gradient-to-r from-indigo-500 to-indigo-600 text-white shadow-lg'
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              <span className="text-xl">{item.icon}</span>
            </Link>
          )}

          {/* Tooltip */}
          <div className="absolute left-full ml-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-50">
            {item.label}
          </div>
        </div>
      );
    }

    // Expanded view - show full menu
    const paddingClass = depth === 0 ? 'pl-4' : depth === 1 ? 'pl-12' : 'pl-16';

    return (
      <div key={item.label}>
        {hasChildren ? (
          <button
            onClick={() => toggleExpand(item.label)}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-lg transition-all duration-200 ${
              isItemActive
                ? 'bg-gradient-to-r from-indigo-500 to-indigo-600 text-white shadow-lg'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            <span className="flex-shrink-0 text-lg">{item.icon}</span>
            <span className="flex-1 text-left text-sm font-medium">{item.label}</span>
            <ChevronDown
              className={`flex-shrink-0 transition-transform duration-300 ${
                isExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        ) : (
          <Link
            href={item.href || '#'}
            onClick={handleNavItemClick}
            className={`flex items-center gap-3 px-4 py-2.5 rounded-lg transition-all duration-200 ${
              isItemActive
                ? 'bg-gradient-to-r from-indigo-500 to-indigo-600 text-white shadow-lg'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            <span className="flex-shrink-0 text-lg">{item.icon}</span>
            <span className="text-sm font-medium">{item.label}</span>
          </Link>
        )}

        {hasChildren && isExpanded && (
          <div className="mt-1 space-y-1">
            {item.children?.map((child) => (
              <Link
                key={child.label}
                href={child.href || '#'}
                onClick={handleNavItemClick}
                className={`flex items-center gap-3 mx-2 px-4 py-2 rounded-lg text-sm transition-all duration-200 ${
                  isActive(child.href)
                    ? 'bg-indigo-50 text-indigo-700 border-l-2 border-indigo-600 font-medium'
                    : 'text-gray-600 hover:bg-gray-50 border-l-2 border-transparent'
                }`}
              >
                <div className="w-1.5 h-1.5 rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500" />
                <span>{child.label}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className={`flex-shrink-0 flex flex-col bg-white border-r border-gray-200 shadow-sm transition-all duration-150 ease-in-out ${
      isNavExpanded ? 'w-64' : 'w-20'
    }`}>
      <div className="flex-1 flex flex-col p-6 overflow-hidden">
        {/* Header with Toggle Button */}
        <div className="flex items-center justify-between mb-8">
          {isNavExpanded && (
            <Link href="/dashboard" className="flex items-center gap-2 flex-1 min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/KSV_AAS.png" alt="KSV Accounting and Auditing Solutions" className="h-10 w-auto object-contain" />
            </Link>
          )}

          {!isNavExpanded && (
            <Link href="/dashboard" className="flex justify-center w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/CALogo.png" alt="CA India" className="h-10 w-auto object-contain" />
            </Link>
          )}
          
          <button
            onClick={toggleNavCollapse}
            className="flex-shrink-0 p-2 hover:bg-gray-100 rounded-lg transition-colors"
            title={isNavExpanded ? 'Collapse menu' : 'Expand menu'}
          >
            {isNavExpanded ? (
              <X className="w-5 h-5 text-gray-600" />
            ) : (
              <Menu className="w-5 h-5 text-gray-600" />
            )}
          </button>
        </div>

        {/* Navigation Items */}
        <nav className={`space-y-1 flex-1 overflow-y-auto px-1 ${!isNavExpanded ? 'flex flex-col items-center' : ''}`}>
          {navigationItems.map((item) => renderNavItem(item))}
        </nav>

        {/* Footer - User Info + Sign Out */}
        <div className="pt-4 border-t border-gray-200">
          {isNavExpanded ? (
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full overflow-hidden bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                {photoUrl
                  ? <img src={photoUrl} alt={userName} className="w-full h-full object-cover" />
                  : userInitial
                }
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-gray-900 truncate">{userName}</div>
                <div className="text-xs text-gray-500 truncate">{userEmail}</div>
              </div>
              <button
                title="Sign out"
                onClick={() => signOut({ callbackUrl: '/' })}
                className="flex-shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div className="w-9 h-9 rounded-full overflow-hidden bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-white text-sm font-bold">
                {photoUrl
                  ? <img src={photoUrl} alt={userName} className="w-full h-full object-cover" />
                  : userInitial
                }
              </div>
              <button
                title="Sign out"
                onClick={() => signOut({ callbackUrl: '/' })}
                className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
