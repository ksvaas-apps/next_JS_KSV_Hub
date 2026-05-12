"use client";
import { useState, useEffect } from "react";
import { gql } from "@/app/lib/gql";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";

interface LOVItem {
  label: string;
  value: string;
  addl_value1?: string;
  [key: string]: any;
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
  const { status } = useSession();

  useEffect(() => {
    // Wait for the session to be confirmed before hitting the API.
    // The middleware protects /api/* routes; firing before auth is ready yields 401.
    if (status !== "authenticated") return;
    const fetchLOV = async () => {
      setLoading(true);
      setError(null);

      try {
        const fieldNamesString = fieldNames.map(f => `"${f}"`).join(",");
        const query = `
query GetLOV {
  common_lov_t(where: {field_name: {_in: [${fieldNamesString}]}}) {
    field_name
    lov_id
    value
    addl_value1
  }
}
        `;

        const responseData = await gql(query);

        if (responseData && Array.isArray(responseData.common_lov_t)) {
          const groupedData: Record<string, LOVItem[]> = {};
          fieldNames.forEach((fieldName) => {
            const filteredItems = responseData.common_lov_t.filter(
              (item: any) => item.field_name === fieldName
            );
            groupedData[fieldName] = filteredItems.map((item: any) => ({
              label: item.value,
              value: item.lov_id,
              addl_value1: item.addl_value1 || null,
              lov_id: item.lov_id,
              field_name: item.field_name,
            }));
          });
          setData(groupedData);
        } else {
          throw new Error("Unexpected GraphQL response shape: missing data.common_lov_t");
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Unknown error";
        setError(errorMessage);
        // Suppress expected auth-race noise (fires before session resolves then retries)
        if (errorMessage !== "Unauthorised" && errorMessage !== "Forbidden: no access to this form") {
          console.error("LOV fetch failed:", err);
        }
      } finally {
        setLoading(false);
      }
    };

    if (fieldNames.length > 0) {
      fetchLOV();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(fieldNames) + "|" + status]);

  return { data, loading, error };
};
