# Dashboard GraphQL Integration Guide

## Current Status

The dashboard is ready for integration with your actual GraphQL backend. This guide explains how to connect it to your real data sources.

## Step 1: Update the GraphQL Query

Current placeholder query in `app/dashboard/page.tsx` (lines 73-94):

```graphql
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
```

### Options to Customize

#### Option A: Using Your Actual Tables
Replace table names if they're different in your schema:

```tsx
// Before
pending_items: common_pending_items {

// After
pending_items: your_actual_table_name {
```

Common schema names to check:
- `fin_acct_t` - Financial accounts
- `hr_employee_t` - Employees
- `task_management_t` - Tasks
- `mail_t` - Mails/Communications

#### Option B: Add Filters to Query
Make the query dynamic based on user filters:

```graphql
query GetDashboardData($dateFrom: String, $dept: String, $status: String) {
  pending_items(
    where: {
      target_date: { _gte: $dateFrom }
      department: { _eq: $dept }
      due_status: { _eq: $status }
    }
  ) {
    id
    subject
    due_status
    target_date
    assigned_to
    description
  }
}
```

## Step 2: Update the Fetch Function

Current implementation (lines 103-120):

```tsx
useEffect(() => {
  const fetchData = async () => {
    if (!session?.user) return;
    
    setLoading(true);
    try {
      const response = await fetch('/api/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: GET_DASHBOARD_DATA }),
      });
      
      const result = await response.json();
      if (result.data) {
        setDashboardData(result.data);
      }
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  fetchData();
}, [session]);
```

### To Add Filter Support

Replace the effect with:

```tsx
useEffect(() => {
  const fetchData = async () => {
    if (!session?.user) return;
    
    setLoading(true);
    try {
      const query = `
        query GetDashboardData($dateFrom: String!, $dept: String, $status: String) {
          pending_items: common_pending_items(
            where: {
              target_date: { _gte: $dateFrom }
              ${filters.department ? `department: { _eq: "${filters.department}" }` : ''}
              ${filters.status ? `due_status: { _eq: "${filters.status}" }` : ''}
            }
          ) {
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

      const response = await fetch('/api/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          query,
          variables: {
            dateFrom: getDateFromFilter(filters.dateRange)
          }
        }),
      });
      
      const result = await response.json();
      if (result.data) {
        setDashboardData(result.data);
      }
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  fetchData();
}, [session, filters]); // Re-fetch when filters change
```

Helper function to add in the component:

```tsx
const getDateFromFilter = (dateRange: string): string => {
  const today = new Date();
  let date = new Date();
  
  switch (dateRange) {
    case 'today':
      break;
    case 'week':
      date.setDate(today.getDate() - 7);
      break;
    case 'month':
      date.setMonth(today.getMonth() - 1);
      break;
    case 'year':
      date.setFullYear(today.getFullYear() - 1);
      break;
  }
  
  return date.toISOString().split('T')[0];
};
```

## Step 3: Update Metric Calculations

Current `calculateMetrics` function (lines 122-149):

```tsx
const calculateMetrics = useCallback(() => {
  if (!dashboardData?.pending_items) return {};

  const items = dashboardData.pending_items;
  const today = new Date().toISOString().split('T')[0];
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];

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
```

### Customize for Your Data

If your status values are different (e.g., `OVERDUE` instead of `Past Due`):

```tsx
return {
  totalToday: todayItems,
  totalWeek: weekItems,
  avgWeekly: Math.ceil(weekItems / 1),
  avgMonthly: Math.ceil(items.length / 4),
  overdue: statuses['OVERDUE'] || 0,  // Update status key
  statuses,
};
```

If you need to count different things:

```tsx
return {
  totalToday: todayItems,
  totalWeek: weekItems,
  avgWeekly: Math.ceil(weekItems / 1),
  avgMonthly: Math.ceil(items.length / 4),
  overdue: statuses['Past Due'] || 0,
  completionRate: Math.ceil((completedItems / items.length) * 100),  // Add
  statuses,
};
```

## Step 4: Update Gauge Charts

Current gauges (lines 259-262):

```tsx
const gaugeData = [
  { label: 'eMails', value: 7, max: 20 },
  { label: 'Calls', value: 6, max: 20 },
  { label: 'WhatsApp', value: 0, max: 20 },
  { label: 'Personal Visit', value: 0, max: 20 },
];
```

### To Calculate from Data

Replace with dynamic calculation:

```tsx
const gaugeData = useMemo(() => {
  if (!dashboardData?.pending_items) return [];
  
  const items = dashboardData.pending_items;
  const channels = {};
  
  items.forEach((item: any) => {
    // Assuming item.channel field exists
    const channel = item.channel || 'Unknown';
    channels[channel] = (channels[channel] || 0) + 1;
  });
  
  return [
    { label: 'eMails', value: channels['email'] || 0, max: 20 },
    { label: 'Calls', value: channels['call'] || 0, max: 20 },
    { label: 'WhatsApp', value: channels['whatsapp'] || 0, max: 20 },
    { label: 'Personal Visit', value: channels['visit'] || 0, max: 20 },
  ];
}, [dashboardData]);
```

Remember to add `useMemo` import:

```tsx
import { useState, useCallback, useEffect, useMemo } from 'react';
```

## Step 5: Update Team Data Display

Current team activities (lines 421-439):

```tsx
dashboardData?.employees?.slice(0, 5).map((emp: any) => {
  const empItems = dashboardData.pending_items?.filter(
    (item: any) => item.assigned_to === emp.employee_id
  ).length || 0;
  
  return (
    <div key={emp.employee_id} className="...">
      <span>{emp.first_name}</span>
      <span>{empItems}</span>
    </div>
  );
})
```

### To Filter by Current User

If you only want to show the current user's team:

```tsx
dashboardData?.employees
  ?.filter((emp: any) => emp.department === userDepartment)
  .slice(0, 5)
  .map((emp: any) => { ... })
```

## Step 6: Test Integration

### Testing Checklist

1. ✅ Dashboard loads without errors
2. ✅ Metrics display correct numbers
3. ✅ Gauges update with data
4. ✅ Team list shows employees
5. ✅ Filters work (if implemented)
6. ✅ Loading state appears while fetching
7. ✅ Error handling works if query fails

### Debugging

Check browser console for:
- GraphQL query errors in Network tab
- JavaScript errors in Console tab
- Component state in React DevTools

Sample failing query response (Network tab):
```json
{
  "errors": [
    {
      "message": "Cannot query field 'pending_items' on type 'Query'"
    }
  ]
}
```

This means the table name doesn't exist. Update the query to match your schema.

## Step 7: Deploy

Once testing is complete:

```bash
npm run build  # Check for build errors
npm start      # Test in production mode locally
git add .
git commit -m "feat: add dashboard with real data integration"
git push
```

## Common Issues & Solutions

### Issue: "No data displaying on gauges"
**Solution**: Check that your items have a `channel` or `type` field that categorizes them

### Issue: "Team section shows 'Unassigned'"
**Solution**: Verify `assigned_to` field matches `employee_id` values

### Issue: "Filters don't affect displayed data"
**Solution**: Add `filters` to useEffect dependency array and update the query with where clauses

### Issue: "Average calculations wrong"
**Solution**: Check the division logic in `calculateMetrics` - may need to adjust for your data

### Issue: "Status colors don't match Appsmith"
**Solution**: Update status names in `renderTabContent` to match your data's due_status values

## Performance Optimization Tips

1. **Add Pagination** if many items:
   ```graphql
   pending_items(limit: 1000, offset: 0)
   ```

2. **Reduce Query Fields** to only needed data:
   ```graphql
   pending_items {
     id     # Only fetch needed fields
     due_status
     assigned_to
   }
   ```

3. **Add Caching** to prevent repeated fetches:
   ```tsx
   const [lastFetch, setLastFetch] = useState(0);
   if (Date.now() - lastFetch < 60000) return; // Cache 60s
   ```

4. **Use React Query** for advanced caching:
   ```tsx
   import { useQuery } from '@tanstack/react-query';
   const { data } = useQuery(['dashboard'], fetchData);
   ```

## Next Steps

1. Update GraphQL query with actual table/field names
2. Test with real data
3. Connect filter state to queries
4. Add any additional metrics specific to your use case
5. Deploy and monitor performance

For questions about your specific schema, check:
- Hasura GraphQL console at `/graphql`
- Database schema documentation
- Previous query examples in `app/hooks/` or `app/mails/page.tsx`
