"use client";

import { useState } from "react";
import { useFlowsApi } from "@/app/hooks";

interface Attachment {
  name: string;
  base64: string;
  size: number;
}

export default function FlowsApiTest() {
  const { call, loading, error, data } = useFlowsApi();
  const [endpoint, setEndpoint] = useState("send-email");
  const [method, setMethod] = useState<"GET" | "POST" | "PUT" | "DELETE">("POST");
  const [body, setBody] = useState(JSON.stringify({
    to: "apps.ksv@gmail.com",
    subject: "test",
    mail_body: "test mail"
  }, null, 2));
  const [responseData, setResponseData] = useState<any>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.currentTarget.files;
    if (!files) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const reader = new FileReader();

      reader.onload = () => {
        const base64 = (reader.result as string).split(',')[1]; // Remove data:image/png;base64, prefix
        setAttachments(prev => [...prev, {
          name: file.name,
          base64,
          size: file.size
        }]);
      };

      reader.readAsDataURL(file);
    }
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const handleCall = async () => {
    try {
      const parsedBody = body ? JSON.parse(body) : {};
      
      // Add attachments to body if any
      if (attachments.length > 0) {
        parsedBody.attachments = attachments.map(att => ({
          filename: att.name,
          data: att.base64,
          contentType: getContentType(att.name)
        }));
      }

      const result = await call(endpoint, {
        method,
        body: method !== "GET" ? parsedBody : undefined,
      });
      setResponseData(result);
    } catch (err) {
      console.error("Failed to parse body:", err);
    }
  };

  const getContentType = (filename: string): string => {
    const ext = filename.split('.').pop()?.toLowerCase();
    const mimeTypes: Record<string, string> = {
      'pdf': 'application/pdf',
      'doc': 'application/msword',
      'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'xls': 'application/vnd.ms-excel',
      'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'txt': 'text/plain',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'gif': 'image/gif',
      'zip': 'application/zip',
    };
    return mimeTypes[ext || ''] || 'application/octet-stream';
  };

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="max-w-4xl mx-auto bg-white rounded-lg shadow-lg p-8">
        <h1 className="text-3xl font-bold text-gray-800 mb-8">Flows API Tester</h1>

        <div className="space-y-6">
          {/* Endpoint Input */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Endpoint
            </label>
            <input
              type="text"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="e.g., send-email"
            />
          </div>

          {/* Method Selection */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Method
            </label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as any)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
            </select>
          </div>

          {/* Body Input */}
          {method !== "GET" && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Body (JSON)
              </label>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono"
                rows={6}
                placeholder='{"key": "value"}'
              />
            </div>
          )}

          {/* File Attachments */}
          {method !== "GET" && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Attachments (Optional - Base64 Encoded)
              </label>
              <input
                type="file"
                multiple
                onChange={handleFileSelect}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              
              {/* Attached Files List */}
              {attachments.length > 0 && (
                <div className="mt-3 bg-blue-50 rounded-lg p-3">
                  <p className="text-sm font-semibold text-blue-900 mb-2">
                    Attached Files ({attachments.length}):
                  </p>
                  <div className="space-y-2">
                    {attachments.map((att, idx) => (
                      <div key={idx} className="flex justify-between items-center bg-white p-2 rounded border border-blue-200">
                        <div className="flex-1">
                          <p className="text-sm font-medium text-gray-700">{att.name}</p>
                          <p className="text-xs text-gray-500">
                            {(att.size / 1024).toFixed(2)} KB
                          </p>
                        </div>
                        <button
                          onClick={() => removeAttachment(idx)}
                          className="ml-2 px-2 py-1 text-sm bg-red-100 hover:bg-red-200 text-red-700 rounded"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Call Button */}
          <button
            onClick={handleCall}
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white font-semibold py-2 px-4 rounded-lg transition"
          >
            {loading ? "Loading..." : "Call API"}
          </button>

          {/* Error Display */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <h3 className="text-red-800 font-semibold mb-2">Error</h3>
              <p className="text-red-700 font-mono text-sm">{error}</p>
            </div>
          )}

          {/* Response Display */}
          {(responseData || data) && (
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <h3 className="text-green-800 font-semibold mb-2">Response</h3>
              {(responseData?.url || data?.url) && (
                <div className="mb-3 pb-3 border-b border-green-200">
                  <p className="text-sm text-green-700">
                    <span className="font-semibold">URL Called:</span>
                  </p>
                  <p className="text-xs bg-white rounded px-2 py-1 mt-1 break-all font-mono text-green-800">
                    {responseData?.url || data?.url}
                  </p>
                </div>
              )}
              <pre className="bg-white p-3 rounded border border-green-200 overflow-auto max-h-96 text-sm font-mono">
                {JSON.stringify(responseData || data, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {/* Info Panel */}
        <div className="mt-8 bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h3 className="text-blue-800 font-semibold mb-2">Configuration</h3>
          <ul className="text-blue-700 text-sm space-y-1 mb-4">
            <li>• API Route: <code className="bg-white px-2 py-1 rounded">/api/jwt-webhook</code></li>
            <li>• Auth: JWT (HS256)</li>
            <li>• Secret: FLOWS_JWT_SECRET (from env)</li>
            <li>• Base URL: FLOWS_URL (from env)</li>
          </ul>
          
          <h3 className="text-blue-800 font-semibold mb-2 mt-4">How to use:</h3>
          <div className="text-blue-700 text-sm space-y-2">
            <p><strong>Option 1: Using endpoint (auto-prefixed with FLOWS_URL)</strong></p>
            <p className="ml-2 bg-white px-2 py-1 rounded font-mono text-xs">Endpoint: "send-email" → Calls: https://flows.ksvca.com/webhook/send-email</p>
            
            <p className="mt-2"><strong>Option 2: Using full URL</strong></p>
            <p className="ml-2 bg-white px-2 py-1 rounded font-mono text-xs">Endpoint: "https://api.example.com/webhook" → Calls that URL directly</p>
            
            <p className="mt-2"><strong>Option 3: Attachments (Base64)</strong></p>
            <p className="ml-2 text-blue-700">Files are automatically converted to base64 and included in the JSON body:</p>
            <p className="ml-4 bg-white px-2 py-1 rounded font-mono text-xs">
              {'{'}
              <br/>
              &nbsp;&nbsp;"to": "...",<br/>
              &nbsp;&nbsp;"subject": "...",<br/>
              &nbsp;&nbsp;"attachments": [{'{'}
              <br/>
              &nbsp;&nbsp;&nbsp;&nbsp;"filename": "document.pdf",<br/>
              &nbsp;&nbsp;&nbsp;&nbsp;"data": "JVBERi0xLjQK...",<br/>
              &nbsp;&nbsp;&nbsp;&nbsp;"contentType": "application/pdf"<br/>
              &nbsp;&nbsp;{'}'}
              <br/>
              {']'}
              <br/>
              {'}'}
            </p>
            
            <p className="mt-2 text-red-600"><strong>404 Error:</strong> The endpoint doesn't exist. Check your FLOWS_URL configuration or ensure the endpoint is correct.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
