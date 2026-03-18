/**
 * QUICK REFERENCE - useAttachmentUpload Hook Usage Patterns
 * 
 * Copy and paste these examples into your components
 */

// ============================================
// EXAMPLE 1: Basic Upload (Minimal)
// ============================================
import { useAttachmentUpload } from '@/app/hooks/useAttachmentUpload';
import { useRef, useState } from 'react';

function BasicUploadExample() {
  const { upload, loading } = useAttachmentUpload();
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return;

    const result = await upload({
      file,
      ref_id: 'doc_123',
      ref_table: 'documents',
      attachment_type: 'INVOICE',
      user_id: 'emp_001',
      bucket: 'documents',
    });

    if (result.success) {
      console.log('Uploaded! Attachment ID:', result.attachment_id);
    }
  };

  return (
    <>
      <input ref={fileRef} type="file" />
      <button onClick={handleUpload} disabled={loading}>
        {loading ? 'Uploading...' : 'Upload'}
      </button>
    </>
  );
}

// ============================================
// EXAMPLE 2: With Custom Filename
// ============================================
function CustomFilenameExample() {
  const { upload, loading } = useAttachmentUpload();
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return;

    const result = await upload({
      file,
      ref_id: 'user_123',
      ref_table: 'users',
      attachment_type: 'PROFILE_PHOTO',
      user_id: 'emp_001',
      bucket: 'user-attachments',
      file_name: 'profile_picture', // Custom name (will add extension automatically)
    });

    if (result.success) {
      console.log('File saved as:', result.file_name);
    }
  };

  return (
    <>
      <input ref={fileRef} type="file" />
      <button onClick={handleUpload} disabled={loading}>Upload</button>
    </>
  );
}

// ============================================
// EXAMPLE 3: With Custom Path
// ============================================
function CustomPathExample() {
  const { upload, loading } = useAttachmentUpload();
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return;

    const result = await upload({
      file,
      ref_id: 'emp_001',
      ref_table: 'employees',
      attachment_type: 'EMPLOYEE_PHOTO',
      user_id: 'admin',
      bucket: 'employee-files',
      filePath: 'employees/emp_001/photos', // Folder structure
    });

    if (result.success) {
      // File stored at: employees/emp_001/photos/filename.jpg
      console.log('File stored at:', result.filePath);
    }
  };

  return (
    <>
      <input ref={fileRef} type="file" />
      <button onClick={handleUpload} disabled={loading}>Upload</button>
    </>
  );
}

// ============================================
// EXAMPLE 4: With All Options
// ============================================
function FullFeaturedExample() {
  const { upload, loading, error, progress, currentStep } = useAttachmentUpload();
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return;

    const result = await upload({
      file,
      ref_id: 'proj_123',
      ref_table: 'projects',
      attachment_type: 'PROJECT_DOCUMENT',
      user_id: 'emp_001',
      bucket: 'project-files',
      file_name: 'project_proposal', // Custom filename
      filePath: 'projects/proj_123/documents', // Custom path
    });

    if (result.success) {
      console.log('✅ Upload successful!', {
        id: result.attachment_id,
        name: result.file_name,
        path: result.filePath,
        url: result.url,
      });
    } else {
      console.error('❌ Upload failed:', result.error);
    }
  };

  return (
    <>
      <input ref={fileRef} type="file" />
      <button onClick={handleUpload} disabled={loading}>
        {loading ? `Uploading... ${progress}%` : 'Upload'}
      </button>
      {loading && <p>Step {currentStep}: Processing...</p>}
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
    </>
  );
}

// ============================================
// EXAMPLE 5: Multiple Different Upload Types
// ============================================
function MultiTypeUploadExample() {
  const { upload, loading } = useAttachmentUpload();
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadConfigs = {
    passport: {
      ref_table: 'users',
      attachment_type: 'PASSPORT',
      bucket: 'user-documents',
      filePath: 'users/documents/passport',
    },
    aadhar: {
      ref_table: 'users',
      attachment_type: 'AADHAR',
      bucket: 'user-documents',
      filePath: 'users/documents/aadhar',
    },
    invoice: {
      ref_table: 'invoices',
      attachment_type: 'INVOICE',
      bucket: 'financial-documents',
      filePath: 'invoices/2024',
    },
  };

  const handleUpload = async (type: keyof typeof uploadConfigs) => {
    const file = fileRef.current?.files?.[0];
    if (!file) return;

    const config = uploadConfigs[type];
    const result = await upload({
      file,
      ref_id: `ref_${Date.now()}`,
      user_id: 'current_user',
      file_name: `${type}_${Date.now()}`,
      ...config,
    });

    if (result.success) {
      console.log(`✅ ${type} uploaded:`, result.attachment_id);
    }
  };

  return (
    <>
      <input ref={fileRef} type="file" />
      <div style={{ display: 'flex', gap: '10px' }}>
        {Object.keys(uploadConfigs).map((type) => (
          <button 
            key={type}
            onClick={() => handleUpload(type as keyof typeof uploadConfigs)}
            disabled={loading}
          >
            Upload {type}
          </button>
        ))}
      </div>
    </>
  );
}

// ============================================
// EXAMPLE 6: With Database Integration
// ============================================
async function uploadAndSaveToDatabase(
  file: File,
  doc_type: string,
  doc_id: string
) {
  const { upload } = useAttachmentUpload();

  const result = await upload({
    file,
    ref_id: doc_id,
    ref_table: 'documents',
    attachment_type: doc_type,
    user_id: getCurrentUserId(),
    bucket: 'documents',
    filePath: `documents/${doc_type}/${doc_id}`,
  });

  if (result.success) {
    // Save attachment info to your database
    const response = await fetch('/api/attachments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attachment_id: result.attachment_id,
        document_id: doc_id,
        file_name: result.file_name,
        bucket: result.bucket,
        path: result.filePath,
        url: result.url,
        created_at: new Date(),
        created_by: getCurrentUserId(),
      }),
    });

    return response.json();
  } else {
    throw new Error(result.error);
  }
}

// ============================================
// EXAMPLE 7: Progressive Upload Handler
// ============================================
function ProgressiveUploadExample() {
  const { upload, loading, progress, currentStep, stepMessage } = useAttachmentUpload();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadStatus, setUploadStatus] = useState('');

  const steps = [
    'Validating file',
    'Checking information',
    'Sanitizing filename',
    'Uploading to storage',
    'Processing response',
    'Fetching metadata',
    'Building record',
    'Saving to database',
  ];

  const handleUpload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return;

    try {
      setUploadStatus('Starting upload...');

      const result = await upload({
        file,
        ref_id: 'ref_001',
        ref_table: 'table_001',
        attachment_type: 'DOCUMENT',
        user_id: 'emp_001',
        bucket: 'documents',
      });

      if (result.success) {
        setUploadStatus('✅ Upload completed successfully!');
      } else {
        setUploadStatus(`❌ Upload failed: ${result.error}`);
      }
    } catch (err) {
      setUploadStatus(`❌ Error: ${err}`);
    }
  };

  return (
    <>
      <input ref={fileRef} type="file" />
      <button onClick={handleUpload} disabled={loading}>Upload</button>
      
      {loading && (
        <div>
          <p>{uploadStatus}</p>
          <div style={{ width: '100%', height: '20px', backgroundColor: '#e9ecef' }}>
            <div
              style={{
                width: `${progress}%`,
                height: '100%',
                backgroundColor: '#28a745',
              }}
            />
          </div>
          <p>Step {currentStep}/8: {steps[currentStep - 1]}</p>
          <p>{stepMessage}</p>
        </div>
      )}
    </>
  );
}

// ============================================
// EXAMPLE 8: Error Handling & Retry
// ============================================
function ErrorHandlingExample() {
  const { upload, loading, error } = useAttachmentUpload();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const handleUpload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setUploadError('Please select a file');
      return;
    }

    try {
      const result = await upload({
        file,
        ref_id: 'ref_001',
        ref_table: 'table_001',
        attachment_type: 'DOCUMENT',
        user_id: 'emp_001',
        bucket: 'documents',
      });

      if (result.success) {
        setUploadError(null);
        setRetryCount(0);
        console.log('✅ Upload successful');
      } else {
        throw new Error(result.error);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setUploadError(message);

      // Show retry button if step 1-4 failed
      if (message.includes('Step 4') || message.includes('Step 5')) {
        setRetryCount(retryCount + 1);
      }
    }
  };

  return (
    <>
      <input ref={fileRef} type="file" />
      <button onClick={handleUpload} disabled={loading}>
        {loading ? 'Uploading...' : 'Upload'}
      </button>

      {uploadError && (
        <div style={{ color: 'red', marginTop: '10px' }}>
          <strong>Error:</strong> {uploadError}
          {retryCount < 3 && (
            <button onClick={handleUpload} style={{ marginLeft: '10px' }}>
              Retry ({retryCount}/3)
            </button>
          )}
        </div>
      )}
    </>
  );
}

// ============================================
// Helper function to get current user
// ============================================
function getCurrentUserId(): string {
  // Replace with your actual implementation
  return 'emp_' + localStorage.getItem('userId') || 'guest';
}

export {
  BasicUploadExample,
  CustomFilenameExample,
  CustomPathExample,
  FullFeaturedExample,
  MultiTypeUploadExample,
  uploadAndSaveToDatabase,
  ProgressiveUploadExample,
  ErrorHandlingExample,
};
