# Dashboard Visual Architecture & Quick Start

## 🎯 Quick Start (5 minutes)

### 1. Access Dashboard
```
URL: http://localhost:3000/dashboard
Requires: NextAuth session (Microsoft Entra ID login)
```

### 2. Expected Default View
```
┌────────────────────────────────────────────────────────────────┐
│  KSV  │  Logged in as: John Smith  │  CA                        │
├────────────────────────────────────────────────────────────────┤
│                                                                  │
│  Dashboard                                                       │
│  Welcome to your analytics dashboard                            │
│                                                                  │
│  [Filters Section]                                              │
│  Date Range: [Today ▼]  Dept: [All ▼]  Status: [Pending ▼]  │
│                                                                  │
│  ┌──Overview Finance GST Task Client Admin Communication Utils ┐
│  │                                                              │
│  └─ Metrics Row (5 cards) ───────────────────────────────────┘
│  │                                                              │
│  │  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐  │
│  │  │Today   │ │Week    │ │Avg Wk  │ │Avg Mad │ │Overdue │  │
│  │  │  12    │ │  45    │ │  23    │ │   87   │ │   4    │  │
│  │  └────────┘ └────────┘ └────────┘ └────────┘ └────────┘  │
│  │                                                              │
│  └─ Communication Channels (4 Gauges) ──────────────────────┘
│  │                                                              │
│  │  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐      │
│  │  │ eMails  │  │  Calls  │  │WhatsApp │  │ Personal│      │
│  │  │   ◯     │  │   ◯     │  │   ◯     │  │   ◯     │      │
│  │  │   7     │  │   6     │  │   0     │  │   0     │      │
│  │  │ 35% cap │  │ 30% cap │  │  0% cap │  │  0% cap │      │
│  │  └─────────┘  └─────────┘  └─────────┘  └─────────┘      │
│  │                                                              │
│  └─ Activity Charts (2 columns) ────────────────────────────┘
│  │  ┌─────────────────────┐  ┌─────────────────────┐          │
│  │  │ Your Pending        │  │ Team Pending        │          │
│  │  │ ▓▓▓                 │  │ John      [████ 5]  │          │
│  │  │ ▓▓▓▓▓▓▓▓            │  │ Sarah     [██ 2]    │          │
│  │  │ ▓▓▓▓                │  │ Mike      [██████ 7]│          │
│  │  │ ▓                   │  │ Lisa      [█ 1]     │          │
│  │  │ ■ Past Due          │  │ Tom       [███ 3]   │          │
│  │  │ ■ Due Today         │  │                     │          │
│  │  └─────────────────────┘  └─────────────────────┘          │
│                                                                  │
└────────────────────────────────────────────────────────────────┘
```

---

## 🏗️ Component Architecture

```
Dashboard (Main Component)
├── Header (Sticky)
│   ├── KSV Logo
│   ├── User Session Display
│   └── CA Logo
│
├── Page Title Section
│   ├── "Dashboard" heading
│   └── Subtitle
│
├── Filter Panel
│   ├── FloatingSelect: Date Range
│   ├── FloatingSelect: Department
│   └── FloatingSelect: Status
│
├── Tab Navigation
│   ├── Overview (active)
│   ├── Finance
│   ├── GST
│   ├── Task
│   ├── Client
│   ├── Admin
│   ├── Communication
│   └── Utilities
│
└── Tab Content (Conditional)
    ├── Overview Tab Content
    │   ├── Metrics Grid (5 cards)
    │   │   ├── MetricCard: Total Today
    │   │   ├── MetricCard: Total Week
    │   │   ├── MetricCard: Avg Weekly
    │   │   ├── MetricCard: Avg Monthly
    │   │   └── MetricCard: Total Overdue
    │   │
    │   ├── Communication Section
    │   │   └── Grid (4 columns)
    │   │       ├── GaugeChart: eMails
    │   │       ├── GaugeChart: Calls
    │   │       ├── GaugeChart: WhatsApp
    │   │       └── GaugeChart: Personal Visit
    │   │
    │   └── Charts Row
    │       ├── Pending Activities Column
    │       │   ├── Title
    │       │   ├── Bar Chart SVG
    │       │   └── StatusLegend
    │       │
    │       └── Team Activities Column
    │           ├── Title
    │           ├── Employee List
    │           └── Progress Bars
    │
    ├── Finance Tab Content
    ├── GST Tab Content
    ├── Task Tab Content
    └── ... other tabs
```

---

## 📐 Responsive Grid Layout

### Mobile (< 768px)
```
Single Column Layout
┌──────────────┐
│  Metric 1    │ ← 1 column, full width
│  Metric 2    │
│  Metric 3    │
│  Metric 4    │
│  Metric 5    │
├──────────────┤
│  Gauge 1     │ ← 1 column, full width
│  Gauge 2     │
│  Gauge 3     │
│  Gauge 4     │
├──────────────┤
│  Chart 1     │ ← 1 column, stacked
│  Chart 2     │
└──────────────┘
```

### Tablet (768px - 1024px)
```
Two/Three Column Layout
┌──────────┬──────────┬──────────┐
│ Metric 1 │ Metric 2 │ Metric 3 │ ← 3 columns
├──────────┼──────────┼──────────┤
│ Metric 4 │ Metric 5 │          │
├──────────┬──────────┬──────────┤
│ Gauge 1  │ Gauge 2  │ Gauge 3  │ ← 3 columns
├──────────┼──────────┴──────────┤
│ Gauge 4  │                      │
├──────────┴──────────┬───────────┤
│  Chart 1            │ Chart 2   │ ← 2 columns
└─────────────────────┴───────────┘
```

### Desktop (> 1024px)
```
Five/Four Column Layout
┌────┬────┬────┬────┬────┐
│ M1 │ M2 │ M3 │ M4 │ M5 │ ← 5 columns (full metrics)
├────┬────┬────┬────┐
│ G1 │ G2 │ G3 │ G4 │     ← 4 columns (gauges)
├────────────┬─────────────┤
│  Chart 1   │  Chart 2    │ ← 2 columns (activities)
└────────────┴─────────────┘
```

---

## 🎨 Color Scheme Code Reference

### Primary Colors
```tsx
// Background (Page)
className="bg-emerald-100"

// Cards & Content
className="bg-emerald-50 rounded-3xl shadow-md border-2 border-gray-200"

// Text (Primary)
className="text-indigo-900 font-semibold"

// Buttons (Primary)
className="bg-indigo-900 text-white hover:bg-indigo-800"

// Buttons (Secondary)
className="bg-emerald-100 text-indigo-900 hover:bg-emerald-200"

// Status Colors
// - Past Due: bg-red-200
// - Due Today: bg-orange-200
// - Due in 3 Days: bg-yellow-200
// - Due After 3 Days: bg-green-200
// - Received Today: bg-blue-200
// - Received < 1 day: bg-purple-200
```

---

## 🔄 Data & State Flow Diagram

```
Component Mount
    ↓
┌─────────────────────────┐
│ useEffect triggered     │
│ (session changed)       │
└─────────────────────────┘
    ↓
┌─────────────────────────┐
│ Check if session exists │
└─────────────────────────┘
    ↓
┌─────────────────────────┐
│ setLoading(true)        │
└─────────────────────────┘
    ↓
┌──────────────────────────────────┐
│ Fetch /api/graphql               │
│ POST: { query: GET_DASHBOARD... } │
└──────────────────────────────────┘
    ↓
┌─────────────────────────┐
│ Response received       │
│ setDashboardData(...)   │
└─────────────────────────┘
    ↓
┌─────────────────────────┐
│ setLoading(false)       │
└─────────────────────────┘
    ↓
┌─────────────────────────────────┐
│ Re-render with data             │
│ calculateMetrics() returns {...} │
└─────────────────────────────────┘
    ↓
┌─────────────────────────┐
│ Display Metrics, Gauges,│
│ Charts with real values │
└─────────────────────────┘
```

---

## 🧩 Component Usage Examples

### MetricCard
```tsx
<MetricCard 
  label="Total Today"
  value={metrics.totalToday || 0}
/>

// Output:
┌─────────────────┐
│ Total Today     │
│ 12              │
└─────────────────┘
```

### GaugeChart
```tsx
<GaugeChart 
  label="eMails"
  value={7}
  max={20}
/>

// Output:
┌───────────────┐
│   eMails      │
│      ◯        │ ← SVG gauge filled 35%
│      7        │
│  35% of cap   │
└───────────────┘
```

### FloatingSelect
```tsx
<FloatingSelect 
  label="Date Range"
  value={filters.dateRange}
  onChange={(e) => setFilters({...filters, dateRange: e.target.value})}
  options={[
    { label: 'Today', value: 'today' },
    { label: 'This Week', value: 'week' },
  ]}
/>

// Output: Animated label rises when select is focused/filled
```

---

## 📊 How to Modify Key Elements

### Change Metric Card Count
```tsx
// Current: 5 metrics in grid-cols-1 md:grid-cols-5

// To use 4 metrics:
<div className="grid grid-cols-1 md:grid-cols-4 gap-4">

// To use 6 metrics:
<div className="grid grid-cols-1 md:grid-cols-6 gap-4">
```

### Change Gauge Count
```tsx
// Current: 4 gauges in grid-cols-2 md:grid-cols-4

// To use 3 gauges:
<div className="grid grid-cols-2 md:grid-cols-3 gap-6">

// To use 2 gauges:
<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
```

### Change Layout Order
```tsx
// Tab content renders in this order:
1. Metrics
2. Gauges
3. Charts

// To reorder, move sections in renderTabContent() function
// Search for "metrics row" and move div blocks
```

### Change Color Scheme
```tsx
// Find and replace (for light theme):
bg-emerald-100  → bg-blue-100
bg-emerald-50   → bg-blue-50
text-indigo-900 → text-purple-900
bg-indigo-900   → bg-purple-900
```

---

## 🔗 File & Function Quick Reference

| Location | Purpose |
|----------|---------|
| Line 1-5 | Imports |
| Line 8-13 | FloatingInput component |
| Line 15-31 | FloatingSelect component |
| Line 34-50 | MetricCard component |
| Line 52-61 | InfoBox component |
| Line 64-100 | GaugeChart component SVG |
| Line 102-113 | Dashboard main component start |
| Line 115-148 | State hooks & GraphQL query |
| Line 150-174 | Fetch data useEffect |
| Line 176-205 | calculateMetrics function |
| Line 207-216 | gaugeData static array |
| Line 218-241 | GaugeChart render component |
| Line 243-260 | StatusLegend component |
| Line 262-450 | renderTabContent switch statement |
| Line 452-580 | JSX render (header, filters, tabs, etc.) |

---

## 🚀 Deployment Checklist

- [ ] Verify TypeScript compilation: `npx tsc --noEmit`
- [ ] Update GraphQL query with real table names
- [ ] Test with real data in development
- [ ] Check all tabs render without errors
- [ ] Test filters (if implemented)
- [ ] Test on mobile devices
- [ ] Run Lighthouse performance audit
- [ ] Check accessibility with axe DevTools
- [ ] Deploy to production
- [ ] Monitor error logs

---

## 📱 Mobile Optimization Tips

1. **Increase touch targets**: Change button padding from `p-2` to `p-3`
2. **Stack more items**: Use `grid-cols-1` for mobile by default
3. **Hide less important sections**: Use `hidden md:block` class
4. **Larger text**: Use `text-lg md:text-2xl` for headings
5. **Full-width inputs**: Don  't constrain max-width on mobile

---

**Version**: 1.0.0  
**Last Updated**: January 2025  
**Status**: Production Ready
