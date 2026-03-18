import { useState, useCallback } from 'react';

interface Attachment {
  id: string;
  name: string;
  size: number;
  type: string;
  url?: string;
}

interface UseAttachmentHandlingResult {
  fetchAttachments: (messageId: string) => Promise<Attachment[]>;
  downloadAttachment: (messageId: string, attachmentId: string, fileName: string) => Promise<void>;
  downloadAll: (messageId: string) => Promise<void>;
  attachments: Attachment[];
  loading: boolean;
  error: string | null;
}

/**
 * Custom hook for handling mail attachments
 * Fetches attachment list and manages downloads
 */
export const useAttachmentHandling = (): UseAttachmentHandlingResult => {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAttachments = useCallback(async (messageId: string): Promise<Attachment[]> => {
    setLoading(true);
    setError(null);

    try {
      // Call the Flows webhook to get attachment list
      const response = await fetch('https://flows.ksvca.com/webhook/webhook-outlook', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: messageId }),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch attachments');
      }

      const data = await response.json();
      const attachmentList: Attachment[] = (data.attachments || []).map((att: any) => ({
        id: att.id,
        name: att.name || 'Unknown',
        size: att.size || 0,
        type: att.type || 'unknown',
      }));

      setAttachments(attachmentList);
      return attachmentList;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      console.error('Attachment fetch failed:', err);
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  const downloadAttachment = useCallback(
    async (messageId: string, attachmentId: string, fileName: string) => {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch('/api/files/download', {
          method: 'GET',
          headers: {
            'X-Message-ID': messageId,
            'X-Attachment-ID': attachmentId,
          },
        });

        if (!response.ok) {
          throw new Error('Failed to download attachment');
        }

        // Get blob and trigger download
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Unknown error';
        setError(errorMessage);
        console.error('Attachment download failed:', err);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const downloadAll = useCallback(async (messageId: string) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/files/download-all', {
        method: 'GET',
        headers: {
          'X-Message-ID': messageId,
        },
      });

      if (!response.ok) {
        throw new Error('Failed to download attachments');
      }

      // Get blob (should be zip) and trigger download
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `attachments-${messageId}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      console.error('Bulk download failed:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { fetchAttachments, downloadAttachment, downloadAll, attachments, loading, error };
};
