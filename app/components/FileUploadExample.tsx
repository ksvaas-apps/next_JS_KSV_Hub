'use client';

import { useState, useRef } from 'react';
import { useAttachmentUpload } from '@/app/hooks/useAttachmentUpload';

/**
 * Example Component: How to use useAttachmentUpload Hook
 * 
 * This component demonstrates a complete implementation of the file upload hook
 * with proper error handling, user feedback, and state management.
 */
export default function FileUploadExample() {
  const { upload, loading, error, progress, currentStep, stepMessage } = useAttachmentUpload();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadResult, setUploadResult] = useState<any>(null);

  /**
   * Handle file selection from input
   */
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      console.log('File selected:', file.name, `(${(file.size / 1024).toFixed(2)} KB)`);
    }
  };

  /**
   * Handle file upload with all required parameters
   */
  const handleUpload = async () => {
    if (!selectedFile) {
      alert('Please select a file first');
      return;
    }

    // Configuration object with all required parameters
    const uploadConfig = {
      file: selectedFile,
      ref_id: 'user_001',              // Required: Reference ID
      ref_table: 'users',              // Required: Table name
      attachment_type: 'PROFILE_PHOTO', // Required: Attachment type from LOV
      user_id: 'emp_123',              // Required: User ID for audit trail
      bucket: 'user-attachments',      // Required: S3 bucket name
      file_name: 'profile_photo',      // Optional: Custom filename without extension
      filePath: 'employees/emp_001',   // Optional: Folder structure in S3
    };

    console.log('Starting upload with config:', uploadConfig);

    const result = await upload(uploadConfig);

    // Handle result
    if (result.success) {
      console.log('✅ Upload successful!', result);
      setUploadResult(result);
      
      // You can now use the attachment_id to save to your database
      console.log('Attachment ID to save in DB:', result.attachment_id);
      
      // Reset file input
      resetUpload();
    } else {
      console.error('❌ Upload failed:', result.error);
      setUploadResult(result);
    }
  };

  /**
   * Reset form and state
   */
  const resetUpload = () => {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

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

  return (
    <div style={{ maxWidth: '600px', margin: '0 auto', padding: '20px' }}>
      <h2>📤 File Upload Example</h2>

      {/* File Input */}
      <div style={{ marginBottom: '20px' }}>
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileChange}
          disabled={loading}
          style={{ display: 'block', marginBottom: '10px' }}
        />
        {selectedFile && (
          <p style={{ fontSize: '14px', color: '#666' }}>
            Selected: <strong>{selectedFile.name}</strong> ({(selectedFile.size / 1024).toFixed(2)} KB)
          </p>
        )}
      </div>

      {/* Upload Button */}
      <button
        onClick={handleUpload}
        disabled={loading || !selectedFile}
        style={{
          padding: '10px 20px',
          backgroundColor: loading ? '#ccc' : '#007bff',
          color: 'white',
          border: 'none',
          borderRadius: '4px',
          cursor: loading || !selectedFile ? 'not-allowed' : 'pointer',
          marginBottom: '20px',
        }}
      >
        {loading ? `Uploading... ${progress}%` : 'Upload File'}
      </button>

      {/* Progress Section */}
      {loading && (
        <div style={{ marginBottom: '20px', padding: '15px', backgroundColor: '#e7f3ff', borderRadius: '4px' }}>
          <div style={{ marginBottom: '10px' }}>
            <div style={{ fontSize: '14px', marginBottom: '5px' }}>Progress: {progress}%</div>
            <div style={{ width: '100%', height: '20px', backgroundColor: '#ccc', borderRadius: '10px' }}>
              <div
                style={{
                  width: `${progress}%`,
                  height: '100%',
                  backgroundColor: '#28a745',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
          </div>
          <p style={{ margin: '10px 0 0 0' }}>
            Step {currentStep}/8: {steps[currentStep - 1]} - {stepMessage}
          </p>
        </div>
      )}

      {/* Error Display */}
      {error && (
        <div style={{ marginBottom: '20px', padding: '15px', backgroundColor: '#f8d7da', borderRadius: '4px', color: '#721c24' }}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {/* Success Result */}
      {uploadResult?.success && (
        <div style={{ marginBottom: '20px', padding: '15px', backgroundColor: '#d4edda', borderRadius: '4px', color: '#155724' }}>
          <strong>✅ Upload Success!</strong>
          <ul style={{ marginTop: '10px' }}>
            <li>Attachment ID: <code>{uploadResult.attachment_id}</code></li>
            <li>File Name: <code>{uploadResult.file_name}</code></li>
            <li>Bucket: <code>{uploadResult.bucket}</code></li>
            <li>Path: <code>{uploadResult.filePath || '(root)'}</code></li>
            <li>URL: <code style={{ fontSize: '12px' }}>{uploadResult.url}</code></li>
          </ul>
        </div>
      )}
    </div>
  );
}
