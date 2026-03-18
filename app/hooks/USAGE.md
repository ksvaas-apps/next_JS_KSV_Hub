## useLOV Hook - Usage Guide

A custom React hook for fetching List of Values (LOV) from the GraphQL API. This hook is designed to be reusable across all pages that need to fetch dropdown options or similar data.

### Installation

The hook is already created at: `app/hooks/useLOV.ts`

### Basic Usage

```tsx
import { useLOV } from "@/app/hooks/useLOV";

export default function MyPage() {
  // Define fallback values for when API fails
  const lovFallbacks = {
    "Blood Group": [
      { label: "A+", value: "A+" },
      { label: "B+", value: "B+" }
    ],
    "Gender": [
      { label: "Male", value: "M" },
      { label: "Female", value: "F" }
    ]
  };

  // Fetch LOV data
  const { data: lovData, loading, error } = useLOV(
    ["Blood Group", "Gender"],  // Field names to fetch
    lovFallbacks                  // Optional fallback values
  );

  // Get specific field data
  const bloodGroups = lovData["Blood Group"] || lovFallbacks["Blood Group"];
  const genders = lovData["Gender"] || lovFallbacks["Gender"];

  if (loading) return <div>Loading...</div>;
  if (error) console.warn("LOV Error:", error);

  return (
    <select>
      {bloodGroups.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
```

### Parameters

- **fieldNames** (string[]): Array of field names to fetch from the GraphQL API
  - Example: `["Blood Group", "Gender", "Marital Status"]`

- **fallbackValues** (optional): Object with fallback data in case the API fails
  - Structure: `{ fieldName: [{ label: string, value: string }, ...] }`

### Return Value

Returns an object with:
- **data**: `Record<string, LOVItem[]>` - Grouped LOV data by field name
- **loading**: `boolean` - True while fetching data
- **error**: `string | null` - Error message if fetch fails

### Data Format

The hook automatically formats the response to:
```js
{
  "Blood Group": [
    { label: "A+", value: "lov_id_123" },
    { label: "B+", value: "lov_id_456" }
  ],
  "Gender": [
    { label: "Male", value: "M" },
    { label: "Female", value: "F" }
  ]
}
```

### Error Handling

The hook:
1. Fetches from the GraphQL API
2. Groups results by field_name
3. Formats each item as `{ label: value, value: lov_id }`
4. Falls back to provided fallbackValues if API fails
5. Logs errors to console for debugging

### Example in Component

```tsx
const { data: lovData } = useLOV(
  ["Blood Group", "Marital Status"],
  {
    "Blood Group": [
      { label: "A+", value: "A+" },
      { label: "O+", value: "O+" }
    ],
    "Marital Status": [
      { label: "Single", value: "Single" },
      { label: "Married", value: "Married" }
    ]
  }
);

// Use in form
<select value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })}>
  <option value=""></option>
  {lovData["Blood Group"]?.map((option) => (
    <option key={option.value} value={option.value}>
      {option.label}
    </option>
  ))}
</select>
```

### Key Benefits

✅ Eliminates code duplication across pages
✅ Centralized LOV fetching logic
✅ Built-in error handling and fallbacks
✅ Automatic data formatting
✅ TypeScript support
✅ Reusable for any field names
