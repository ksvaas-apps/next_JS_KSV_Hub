'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import { useSession } from 'next-auth/react';

// Modernized Metric Card with gradient and hover effects
const MetricCard = ({ label, value, subtext, trend, icon }: any) => {
  const trendColor = trend > 0 ? 'from-emerald-500 to-teal-500' : 'from-orange-500 to-red-500';
  
  return (
    <div className="group relative bg-white rounded-2xl p-6 shadow-lg hover:shadow-2xl transition-all duration-300 border border-gray-100 hover:border-indigo-200 overflow-hidden">
      {/* Background gradient accent */}
      <div className="absolute inset-0 bg-gradient-to-br from-indigo-50 to-emerald-50 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
      
      {/* Content */}
      <div className="relative z-10">
        <div className="flex items-start justify-between mb-4">
          <div>
            <p className="text-gray-600 text-sm font-medium tracking-wide">{label}</p>
          </div>
          {icon && <div className="text-2xl">{icon}</div>}
        </div>
        
        <div className="mb-3">
          <p className="text-4xl font-bold bg-gradient-to-r from-indigo-900 to-indigo-700 bg-clip-text text-transparent">
            {value}
          </p>
        </div>
        
        {trend && (
          <div className={`inline-flex items-center gap-1 px-3 py-1 rounded-full bg-gradient-to-r ${trendColor} text-white text-xs font-semibold`}>
            <span>{trend > 0 ? '↑' : '↓'}</span>
            <span>{Math.abs(trend)}%</span>
          </div>
        )}
        
        {subtext && <p className="text-xs text-gray-500 mt-2">{subtext}</p>}
      </div>
    </div>
  );
};

// Modernized Filter Input
const FilterInput = ({ label, value, onChange, options, type = 'select' }: any) => (
  <div className="relative">
    {type === 'select' ? (
      <select
        value={value}
        onChange={onChange}
        className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-800 text-sm font-medium hover:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
      >
        <option value="">All {label}s</option>
        {options.map((opt: any) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    ) : (
      <input
        type="text"
        value={value}
        onChange={onChange}
        placeholder={`Filter by ${label}...`}
        className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-800 text-sm hover:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
      />
    )}
  </div>
);

// Modern Info Box
const InfoBox = ({ title, value, icon, color = 'indigo' }: any) => {
  const gradients: Record<string, string> = {
    indigo: 'from-indigo-500 to-indigo-600',
    emerald: 'from-emerald-500 to-teal-600',
    orange: 'from-orange-500 to-red-600',
    blue: 'from-blue-500 to-cyan-600',
  };
  
  const colorKey = color as keyof typeof gradients;
  const gradientClass = gradients[colorKey] || gradients.indigo;
  
  return (
    <div className="bg-white rounded-2xl p-6 shadow-lg border border-gray-100 hover:shadow-xl transition-all duration-300">
      <div className="flex items-center gap-4">
        <div className={`p-3 rounded-xl bg-gradient-to-br ${gradientClass}`}>
          <span className="text-2xl">{icon}</span>
        </div>
        <div>
          <p className="text-gray-600 text-sm font-medium">{title}</p>
          <p className="text-2xl font-bold text-gray-900">{value}</p>
        </div>
      </div>
    </div>
  );
};

export default function Dashboard() {
  const { data: session } = useSession();
  const [loading, setLoading] = useState(false);
  const [dashboardData, setDashboardData] = useState<any>({
    pending_items: [
      { id: 1, subject: 'Sample pending item', due_status: 'Pending', target_date: new Date().toISOString().split('T')[0], assigned_to: 1 },
    ],
    employees: [
      { employee_id: 1, first_name: 'Employee', department: 'Finance' },
    ],
  });
  const [filters, setFilters] = useState({
    dateRange: 'week',
    department: '',
    status: '',
  });

  // GraphQL query for dashboard data
  const GET_DASHBOARD_DATA = `
    query GetDashboardData {
      pending_items: common_pending_items {
        id
        subject
        due_status
        target_date
        assigned_to
        description
      }
      employees: hr_employee_t {
        employee_id
        first_name
        department
      }
    }
  `;

  // Fetch dashboard data
  useEffect(() => {
    const fetchData = async () => {
      if (!session?.user) return;
      
      setLoading(true);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000); // 8 second timeout
      
      try {
        const response = await fetch('/api/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: GET_DASHBOARD_DATA }),
          signal: controller.signal,
        });
        
        clearTimeout(timeoutId);
        
        const result = await response.json();
        if (result.data) {
          setDashboardData(result.data);
        } else {
          console.warn('No data returned from GraphQL query');
          setDashboardData({ pending_items: [], employees: [] });
        }
      } catch (error: any) {
        clearTimeout(timeoutId);
        if (error.name === 'AbortError') {
          console.error('Dashboard query timeout');
        } else {
          console.error('Failed to fetch dashboard data:', error);
        }
        setDashboardData({ pending_items: [], employees: [] });
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [session?.user]);

  // Calculate metrics - memoized to prevent unnecessary recalculations
  const metrics = useMemo(() => {
    if (!dashboardData?.pending_items) return {};

    const items = dashboardData.pending_items;
    const today = new Date().toISOString().split('T')[0];
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const todayItems = items.filter((item: any) => item.target_date === today).length;
    const weekItems = items.filter((item: any) => item.target_date >= weekAgo).length;

    const statuses = items.reduce((acc: any, item: any) => {
      acc[item.due_status] = (acc[item.due_status] || 0) + 1;
      return acc;
    }, {});

    return {
      totalToday: todayItems,
      totalWeek: weekItems,
      avgWeekly: Math.ceil(weekItems / 1),
      avgMonthly: Math.ceil(items.length / 4),
      overdue: statuses['Past Due'] || 0,
      statuses,
    };
  }, [dashboardData]);

  // Gauge data for communication channels - memoized
  const gaugeData = useMemo(() => [
    { label: 'eMails', value: 7, max: 20, icon: '✉️', color: 'from-blue-500 to-cyan-500' },
    { label: 'Calls', value: 6, max: 20, icon: '📞', color: 'from-green-500 to-emerald-500' },
    { label: 'WhatsApp', value: 0, max: 20, icon: '💬', color: 'from-purple-500 to-pink-500' },
    { label: 'Personal Visit', value: 0, max: 20, icon: '👤', color: 'from-orange-500 to-red-500' },
  ], []);

  // Modern gauge visualization - simplified to prevent re-render freeze
  const GaugeChart = useCallback(({ label, value, max, icon, color }: any) => {
    const percentage = (value / max) * 100;
    return (
      <div className="bg-white rounded-2xl p-6 shadow-lg border border-gray-100">
        <div className="flex flex-col items-center">
          <span className="text-2xl mb-2">{icon}</span>
          <p className="text-sm font-semibold text-gray-700 mb-3">{label}</p>
          
          <div className="w-full space-y-2">
            <div className="w-full bg-gray-200 rounded-full h-3">
              <div
                className={`bg-gradient-to-r ${color} h-3 rounded-full transition-all duration-500`}
                style={{ width: `${percentage}%` }}
              ></div>
            </div>
            <div className="text-center">
              <span className="text-lg font-bold text-gray-900">{value}</span>
              <span className="text-xs text-gray-500 ml-1">/ {max}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }, []);

  // Status badge for charts - memoized
  const StatusLegend = useCallback(() => (
    <div className="mt-6 grid grid-cols-3 gap-3">
      {[
        { label: 'Past Due', color: 'bg-red-100', textColor: 'text-red-700' },
        { label: 'Due Today', color: 'bg-orange-100', textColor: 'text-orange-700' },
        { label: 'Due in 3d', color: 'bg-yellow-100', textColor: 'text-yellow-700' },
        { label: 'Due After 3d', color: 'bg-green-100', textColor: 'text-green-700' },
        { label: 'Received <1d', color: 'bg-purple-100', textColor: 'text-purple-700' },
        { label: 'Received 3d', color: 'bg-blue-100', textColor: 'text-blue-700' },
      ].map((status) => (
        <div key={status.label} className={`${status.color} rounded-lg px-3 py-2 text-center`}>
          <span className={`text-xs font-semibold ${status.textColor}`}>{status.label}</span>
        </div>
      ))}
    </div>
  ), []);

  // Render dashboard content - memoized to prevent unnecessary re-renders
  const renderDashboardContent = useCallback(() => {
    return (
      <div className="space-y-6" key="dashboard-content">
        {/* Metrics Row */}
        <div>
          <h3 className="text-lg font-bold text-gray-900 mb-4">Key Metrics</h3>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <MetricCard label="Today" value={metrics.totalToday || 0} icon="📅" />
            <MetricCard label="This Week" value={metrics.totalWeek || 0} icon="📊" />
            <MetricCard label="Avg Weekly" value={metrics.avgWeekly || 0} icon="📈" />
            <MetricCard label="Avg Monthly" value={metrics.avgMonthly || 0} icon="📉" />
            <MetricCard label="Overdue" value={metrics.overdue || 0} trend={-5} icon="⚠️" />
          </div>
        </div>

        {/* Communication Channels */}
        <div>
          <h3 className="text-lg font-bold text-gray-900 mb-4">Communication Channels</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {gaugeData.map((gauge) => (
              <GaugeChart key={gauge.label} {...gauge} />
            ))}
          </div>
        </div>

        {/* Activity Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Your Pending Activities */}
          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
            <h3 className="text-lg font-bold text-gray-900 mb-6">Your Pending Activities</h3>
            <div className="space-y-3">
              {Object.entries(metrics.statuses || {}).slice(0, 5).map(([status, count]: any) => (
                <div key={status} className="flex items-center gap-4">
                  <span className="text-sm font-semibold text-gray-700 w-24 truncate">{status}</span>
                  <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-indigo-600 transition-all duration-500"
                      style={{ width: `${Math.min(count * 15, 100)}%` }}
                    ></div>
                  </div>
                  <span className="text-sm font-bold text-gray-900 w-8 text-right">{count}</span>
                </div>
              ))}
            </div>
            {StatusLegend()}
          </div>

          {/* Team Pending Activities */}
          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
            <h3 className="text-lg font-bold text-gray-900 mb-6">Team Activities</h3>
            <div className="space-y-3">
              {dashboardData?.employees?.slice(0, 5).map((emp: any) => {
                const empItems = dashboardData.pending_items?.filter(
                  (item: any) => item.assigned_to === emp.employee_id
                ).length || 0;
                const colors = ['from-blue-500 to-cyan-500', 'from-green-500 to-emerald-500', 'from-purple-500 to-pink-500', 'from-orange-500 to-red-500', 'from-indigo-500 to-purple-500'];
                const colorIndex = dashboardData.employees.indexOf(emp) % colors.length;
                
                return (
                  <div key={emp.employee_id} className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg bg-gradient-to-br ${colors[colorIndex]} text-white text-sm font-bold w-10 h-10 flex items-center justify-center flex-shrink-0`}>
                      {emp.first_name[0]}
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-gray-900">{emp.first_name}</p>
                      <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden mt-1">
                        <div
                          className={`h-full bg-gradient-to-r ${colors[colorIndex]} transition-all duration-500`}
                          style={{ width: `${Math.min(empItems * 15, 100)}%` }}
                        ></div>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-gray-900">{empItems}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }, [metrics, dashboardData, StatusLegend]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50">
      {/* Modern Header */}
      <header className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-gray-100 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-600 flex items-center justify-center text-white font-bold">
              K
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">KSV Dashboard</h1>
              <p className="text-xs text-gray-500">Analytics & Insights</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-600">
              <span className="font-semibold text-gray-900">{session?.user?.name || 'User'}</span>
            </span>
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-white font-bold text-sm">
              {(session?.user?.name || 'U')[0]}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area - Overview Dashboard */}
      <div className="p-6 md:p-8 w-full">
        {/* Page Title & Breadcrumb */}
        <div className="mb-8">
          <div className="flex items-center gap-2 text-sm text-gray-600 mb-2">
            <span>Dashboard</span>
            <span className="text-gray-400">/</span>
            <span className="font-semibold text-gray-900">Overview</span>
          </div>
          <h1 className="text-4xl font-bold text-gray-900 mb-2">Dashboard Overview</h1>
          <p className="text-gray-600">Real-time analytics and insights across your organization</p>
        </div>

        {/* Dashboard Filters */}
        <div className="bg-white rounded-2xl p-6 shadow-lg border border-gray-100 mb-8">
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Date Range</label>
              <FilterInput
                label="Date Range"
                value={filters.dateRange}
                onChange={(e: any) => setFilters({ ...filters, dateRange: e.target.value })}
                options={[
                  { label: 'Today', value: 'today' },
                  { label: 'This Week', value: 'week' },
                  { label: 'This Month', value: 'month' },
                  { label: 'This Year', value: 'year' },
                ]}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Department</label>
              <FilterInput
                label="Department"
                value={filters.department}
                onChange={(e: any) => setFilters({ ...filters, department: e.target.value })}
                options={
                  dashboardData?.employees?.reduce((acc: any, emp: any) => {
                    if (!acc.find((d: any) => d.value === emp.department)) {
                      acc.push({ label: emp.department, value: emp.department });
                    }
                    return acc;
                  }, []) || []
                }
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Status</label>
              <FilterInput
                label="Status"
                value={filters.status}
                onChange={(e: any) => setFilters({ ...filters, status: e.target.value })}
                options={[
                  { label: 'All', value: '' },
                  { label: 'Pending', value: 'pending' },
                  { label: 'Completed', value: 'completed' },
                  { label: 'Overdue', value: 'overdue' },
                ]}
              />
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="bg-white rounded-2xl p-12 shadow-lg border border-gray-100">
            <div className="text-center">
              <div className="inline-block">
                <div className="animate-spin rounded-full h-16 w-16 border-4 border-gray-200 border-t-indigo-500 mx-auto mb-6"></div>
                <p className="text-lg font-semibold text-gray-900">Fetching Dashboard Data</p>
                <p className="text-sm text-gray-500 mt-2">Loading your analytics and insights...</p>
                <div className="mt-4 space-y-2">
                  <div className="flex items-center gap-2 text-sm text-gray-600 justify-center">
                    <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse"></div>
                    <span>Pending items</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-gray-600 justify-center">
                    <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" style={{ animationDelay: '0.2s' }}></div>
                    <span>Team activities</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-gray-600 justify-center">
                    <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" style={{ animationDelay: '0.4s' }}></div>
                    <span>Communication metrics</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          renderDashboardContent()
        )}
      </div>
    </div>
  );
}
