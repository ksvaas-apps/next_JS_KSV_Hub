import { useState, useCallback } from "react";
import { encrypt, decrypt } from "@/app/lib/crypto";

interface UseFlowsApiOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  body?: Record<string, any>;
}

interface UseFlowsApiResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  call: (endpoint: string, options?: UseFlowsApiOptions) => Promise<T | null>;
}

/**
 * Custom hook for making JWT-authenticated API requests to Flows API
 * Routes requests through Next.js API route to handle JWT generation and CORS
 * Uses HS256 (HMAC-SHA256) signing with passphrase from server environment
 * 
 * Configuration (via environment variables):
 * - FLOWS_URL: Base URL for Flows webhooks
 * - FLOWS_JWT_SECRET: Secret key for JWT signing
 * 
 * Usage:
 * ```tsx
 * const { call, loading, error, data } = useFlowsApi();
 * 
 * const handleCall = async () => {
 *   const result = await call("send-email", {
 *     method: "POST",
 *     body: { email: "user@example.com" }
 *   });
 * };
 * ```
 */
export const useFlowsApi = <T = any>(): UseFlowsApiResult<T> => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<T | null>(null);

  const call = useCallback(
    async (endpoint: string, options?: UseFlowsApiOptions): Promise<T | null> => {
      setLoading(true);
      setError(null);

      try {
        const requestInit: RequestInit = {
          method: "POST",
          headers: {
            "Content-Type": "text/plain",
          },
          body: await encrypt(JSON.stringify({
            endpoint,
            method: options?.method || "GET",
            payload: options?.body || {},
          })),
        };

        const response = await fetch("/api/jwt-webhook", requestInit);
        const text = await response.text();
        let result: any = {};
        try {
          result = text ? JSON.parse(await decrypt(text)) : {};
        } catch {
          if (!response.ok) throw new Error(`API Error: ${response.status}`);
        }

        if (!response.ok) {
          const errorMsg = result.error || result.details || `API Error: ${response.status}`;
          throw new Error(String(errorMsg));
        }

        if (result.success) {
          setData(result.data);
          return result.data;
        } else {
          throw new Error(result.error || "API request failed");
        }
      } catch (err) {
        let errorMessage = "Unknown error occurred";

        if (err instanceof Error) {
          errorMessage = err.message;
        } else if (typeof err === "string") {
          errorMessage = err;
        } else {
          errorMessage = String(err);
        }

        setError(errorMessage);
        console.error("Flows API Error:", errorMessage);
        return null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return { data, loading, error, call };
};
