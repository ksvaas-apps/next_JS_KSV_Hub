import { useState, useEffect } from "react";

interface LOVItem {
  label: string;
  value: string;
}

interface UseLOVResult {
  data: Record<string, LOVItem[]>;
  loading: boolean;
  error: string | null;
}

/**
 * Custom hook to fetch List of Values (LOV) from GraphQL API
 * @param fieldNames - Array of field names to fetch LOV for
 * @returns Object containing data, loading state, and error
 */
export const useLOV = (
  fieldNames: string[]
): UseLOVResult => {
  const [data, setData] = useState<Record<string, LOVItem[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchLOV = async () => {
      setLoading(true);
      setError(null);

      try {
        // Build GraphQL query with dynamic field names
        const fieldNamesString = fieldNames.map(f => `"${f}"`).join(",");
        const query = `
query GetLOV {
  common_lov_t(where: {field_name: {_in: [${fieldNamesString}]}}) {
    field_name
    lov_id
    value
  }
}
        `;

        const res = await fetch("/api/graphql", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
        });

        const responseData = await res.json();

        if (responseData.data?.common_lov_t) {
          // Group and format the response by field_name
          const groupedData: Record<string, LOVItem[]> = {};

          fieldNames.forEach((fieldName) => {
            const filteredItems = responseData.data.common_lov_t.filter(
              (item: any) => item.field_name === fieldName
            );
            groupedData[fieldName] = filteredItems.map((item: any) => ({
              label: item.value,
              value: item.lov_id,
            }));
          });

          setData(groupedData);
        } else {
          throw new Error("Failed to fetch LOV data");
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Unknown error";
        setError(errorMessage);
        console.error("LOV fetch failed:", err);
        // Don't use fallback values - let the error bubble up
      } finally {
        setLoading(false);
      }
    };

    if (fieldNames.length > 0) {
      fetchLOV();
    }
    // Use JSON.stringify to create a stable dependency since fieldNames is a new array each render
  }, [JSON.stringify(fieldNames)]);

  return { data, loading, error };
};
