import { useState, useCallback } from 'react';

interface FileUploadConfig {
  files: File[];
  client_id: number;
  doc_type: string;
  period?: string;
  statement_from?: string;
  statement_to?: string;
  bucket: string;
  file_path: string;
  upload_type: 'statement' | 'invoice';
}

interface UploadedFile {
  fileName: string;
  bucket: string;
  path: string;
  url: string;
  size: number;
}

interface UseFileUploadResult {
  upload: (config: FileUploadConfig) => Promise<UploadedFile[]>;
  loading: boolean;
  error: string | null;
  progress: number;
  successCount: number;
}

/**
 * Custom hook for handling file uploads (statements, invoices, etc.)
 * Uploads to Minio and stores metadata in database
 */
export const useFileUpload = (): UseFileUploadResult => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [successCount, setSuccessCount] = useState(0);

  const upload = useCallback(async (config: FileUploadConfig): Promise<UploadedFile[]> => {
    setLoading(true);
    setError(null);
    setProgress(0);
    setSuccessCount(0);

    try {
      const uploadedFiles: UploadedFile[] = [];

      for (let i = 0; i < config.files.length; i++) {
        const file = config.files[i];

        // Sanitize filename
        const sanitizedName = file.name.replace(/[^\w\-\.]/g, '_');
        const filepath = `${config.file_path}/${sanitizedName}`;

        // Create FormData for multipart upload
        const formData = new FormData();
        formData.append('file', file);
        formData.append('bucket', config.bucket);
        formData.append('path', filepath);

        try {
          const response = await fetch('/api/files/upload', {
            method: 'POST',
            body: formData,
          });

          if (!response.ok) {
            throw new Error(`Failed to upload ${file.name}`);
          }

          const result = await response.json();

          if (result.success) {
            uploadedFiles.push({
              fileName: sanitizedName,
              bucket: config.bucket,
              path: filepath,
              url: result.url,
              size: file.size,
            });

            setSuccessCount(prev => prev + 1);
          }

          setProgress(Math.round(((i + 1) / config.files.length) * 100));
        } catch (fileErr) {
          console.error(`Failed to upload ${file.name}:`, fileErr);
        }
      }

      if (uploadedFiles.length === 0) {
        throw new Error('No files were uploaded successfully');
      }

      // Insert records into database based on upload type
      if (config.upload_type === 'statement') {
        await insertStatementRecords(config, uploadedFiles);
      } else if (config.upload_type === 'invoice') {
        await insertInvoiceRecords(config, uploadedFiles);
      }

      return uploadedFiles;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      console.error('File upload failed:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { upload, loading, error, progress, successCount };
};

async function insertStatementRecords(config: FileUploadConfig, uploadedFiles: UploadedFile[]) {
  const mutation = `
mutation InsertFileUpload($objects: [file_file_upload_t_insert_input!]!) {
  insert_file_file_upload_t(objects: $objects) {
    returning {
      doc_id
    }
  }
}
  `;

  const objects = uploadedFiles.map(file => ({
    client_id: config.client_id,
    document_typ_id: parseInt(config.doc_type),
    fin_year: config.period,
    stmt_frm: config.statement_from,
    stmt_to: config.statement_to,
    doc_name: file.fileName,
    doc_path: file.path,
    doc_bucket: file.bucket,
    doc_url: file.url,
    created_by: 1,
    last_updated_by: 1,
  }));

  const response = await fetch('/api/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: mutation,
      variables: { objects },
    }),
  });

  const result = await response.json();

  if (result.errors) {
    throw new Error(result.errors[0]?.message || 'Failed to insert statement records');
  }
}

async function insertInvoiceRecords(config: FileUploadConfig, uploadedFiles: UploadedFile[]) {
  const mutation = `
mutation InsertInvoiceUpload($objects: [inv_processing_inv_up_doc_t_insert_input!]!) {
  insert_inv_processing_inv_up_doc_t(objects: $objects) {
    returning {
      doc_id
    }
  }
}
  `;

  const objects = uploadedFiles.map(file => ({
    client_id: config.client_id,
    gst_bill: config.doc_type,
    period: config.period,
    doc_name: file.fileName,
    doc_path: file.path,
    doc_bucket: file.bucket,
    doc_url: file.url,
    processed: false,
    created_by: 1,
    last_updated_by: 1,
  }));

  const response = await fetch('/api/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: mutation,
      variables: { objects },
    }),
  });

  const result = await response.json();

  if (result.errors) {
    throw new Error(result.errors[0]?.message || 'Failed to insert invoice records');
  }
}
