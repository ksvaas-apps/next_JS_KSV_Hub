'use client';

import { useState, useRef } from 'react';
import { useAttachmentUpload } from '@/app/hooks/useAttachmentUpload';

export default function FileUploadTestPage() {
  const { upload, loading, error, progress, currentStep, stepMessage } = useAttachmentUpload();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form state
  const [formData, setFormData] = useState({
    ref_id: 'user_123',
    ref_table: 'users',
    attachment_type: 'PROFILE_PHOTO',
    user_id: 'emp_001',
    bucket: 'attachments',
    file_name: '', // Optional
    filePath: '', // Optional - e.g., "emp/photo"
  });

  const [uploadResult, setUploadResult] = useState<any>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      alert('Please select a file');
      return;
    }

    if (!formData.ref_id || !formData.ref_table || !formData.attachment_type || !formData.user_id || !formData.bucket) {
      alert('Please fill in all required fields');
      return;
    }

    const config = {
      file: selectedFile,
      ref_id: formData.ref_id,
      ref_table: formData.ref_table,
      attachment_type: formData.attachment_type,
      user_id: formData.user_id,
      bucket: formData.bucket,
      ...(formData.file_name && { file_name: formData.file_name }),
      ...(formData.filePath && { filePath: formData.filePath }),
    };

    const result = await upload(config);
    setUploadResult(result);
  };

  const handleReset = () => {
    setFormData({
      ref_id: 'user_123',
      ref_table: 'users',
      attachment_type: 'PROFILE_PHOTO',
      user_id: 'emp_001',
      bucket: 'attachments',
      file_name: '',
      filePath: '',
    });
    setSelectedFile(null);
    setUploadResult(null);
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
    <div style={{ maxWidth: '900px', margin: '0 auto', padding: '20px', fontFamily: 'Arial, sans-serif' }}>
      <h1>📤 File Upload Hook Test</h1>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
        {/* Form Section */}
        <div style={{ borderRight: '1px solid #ddd', paddingRight: '20px' }}>
          <h2>Upload Configuration</h2>

          {/* File Input */}
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              📁 Select File *
            </label>
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFileChange}
              disabled={loading}
              style={{
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                width: '100%',
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            />
            {selectedFile && (
              <p style={{ fontSize: '14px', color: '#666', marginTop: '5px' }}>
                Selected: <strong>{selectedFile.name}</strong> ({(selectedFile.size / 1024).toFixed(2)} KB)
              </p>
            )}
          </div>

          {/* Reference ID */}
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              Ref ID *
            </label>
            <input
              type="text"
              name="ref_id"
              value={formData.ref_id}
              onChange={handleInputChange}
              disabled={loading}
              style={{
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                width: '100%',
                cursor: loading ? 'not-allowed' : 'text',
              }}
              placeholder="e.g., user_123"
            />
          </div>

          {/* Reference Table */}
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              Ref Table *
            </label>
            <input
              type="text"
              name="ref_table"
              value={formData.ref_table}
              onChange={handleInputChange}
              disabled={loading}
              style={{
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                width: '100%',
                cursor: loading ? 'not-allowed' : 'text',
              }}
              placeholder="e.g., users"
            />
          </div>

          {/* Attachment Type */}
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              Attachment Type *
            </label>
            <input
              type="text"
              name="attachment_type"
              value={formData.attachment_type}
              onChange={handleInputChange}
              disabled={loading}
              style={{
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                width: '100%',
                cursor: loading ? 'not-allowed' : 'text',
              }}
              placeholder="e.g., PROFILE_PHOTO"
            />
          </div>

          {/* User ID */}
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              User ID *
            </label>
            <input
              type="text"
              name="user_id"
              value={formData.user_id}
              onChange={handleInputChange}
              disabled={loading}
              style={{
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                width: '100%',
                cursor: loading ? 'not-allowed' : 'text',
              }}
              placeholder="e.g., emp_001"
            />
          </div>

          {/* Bucket */}
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              Bucket *
            </label>
            <input
              type="text"
              name="bucket"
              value={formData.bucket}
              onChange={handleInputChange}
              disabled={loading}
              style={{
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                width: '100%',
                cursor: loading ? 'not-allowed' : 'text',
              }}
              placeholder="e.g., attachments"
            />
          </div>

          {/* Optional: File Name */}
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              Custom File Name (Optional)
            </label>
            <input
              type="text"
              name="file_name"
              value={formData.file_name}
              onChange={handleInputChange}
              disabled={loading}
              style={{
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                width: '100%',
                cursor: loading ? 'not-allowed' : 'text',
              }}
              placeholder="Leave empty to use original filename"
            />
            <p style={{ fontSize: '12px', color: '#999', marginTop: '5px' }}>
              If empty, original filename will be used
            </p>
          </div>

          {/* Optional: File Path */}
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              File Path (Optional)
            </label>
            <input
              type="text"
              name="filePath"
              value={formData.filePath}
              onChange={handleInputChange}
              disabled={loading}
              style={{
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                width: '100%',
                cursor: loading ? 'not-allowed' : 'text',
              }}
              placeholder="e.g., emp/photo or documents/invoices"
            />
            <p style={{ fontSize: '12px', color: '#999', marginTop: '5px' }}>
              Folder structure in S3: will store as filePath/filename
            </p>
          </div>

          {/* Buttons */}
          <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
            <button
              onClick={handleUpload}
              disabled={loading || !selectedFile}
              style={{
                flex: 1,
                padding: '10px',
                backgroundColor: loading ? '#ccc' : '#007bff',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: loading || !selectedFile ? 'not-allowed' : 'pointer',
                fontWeight: 'bold',
                fontSize: '14px',
              }}
            >
              {loading ? '⏳ Uploading...' : '🚀 Upload File'}
            </button>
            <button
              onClick={handleReset}
              disabled={loading}
              style={{
                padding: '10px 20px',
                backgroundColor: '#6c757d',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: loading ? 'not-allowed' : 'pointer',
                fontWeight: 'bold',
              }}
            >
              Reset
            </button>
          </div>
        </div>

        {/* Status Section */}
        <div style={{ paddingLeft: '20px' }}>
          <h2>Upload Status</h2>

          {/* Progress Bar */}
          {loading && (
            <div style={{ marginBottom: '20px' }}>
              <div style={{ marginBottom: '10px' }}>
                <div style={{ fontSize: '14px', marginBottom: '5px' }}>
                  Progress: <strong>{progress}%</strong>
                </div>
                <div
                  style={{
                    width: '100%',
                    height: '20px',
                    backgroundColor: '#e9ecef',
                    borderRadius: '10px',
                    overflow: 'hidden',
                  }}
                >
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
            </div>
          )}

          {/* Current Step */}
          {loading && (
            <div style={{ backgroundColor: '#e7f3ff', padding: '15px', borderRadius: '4px', marginBottom: '20px' }}>
              <div style={{ marginBottom: '10px' }}>
                <strong>Step {currentStep}/8: {steps[currentStep - 1] || 'Initializing'}</strong>
              </div>
              <p style={{ margin: 0, fontSize: '14px', color: '#0066cc' }}>
                {stepMessage}
              </p>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div
              style={{
                backgroundColor: '#f8d7da',
                border: '1px solid #f5c6cb',
                color: '#721c24',
                padding: '15px',
                borderRadius: '4px',
                marginBottom: '20px',
              }}
            >
              <strong>❌ Error:</strong>
              <p style={{ margin: '10px 0 0 0', fontSize: '14px' }}>{error}</p>
            </div>
          )}

          {/* Success Result */}
          {uploadResult?.success && (
            <div
              style={{
                backgroundColor: '#d4edda',
                border: '1px solid #c3e6cb',
                color: '#155724',
                padding: '15px',
                borderRadius: '4px',
                marginBottom: '20px',
              }}
            >
              <strong>✅ Upload Successful!</strong>

              <div style={{ marginTop: '15px', fontSize: '14px' }}>
                <div style={{ marginBottom: '10px' }}>
                  <strong>Attachment ID:</strong>
                  <code
                    style={{
                      display: 'block',
                      backgroundColor: 'rgba(0,0,0,0.05)',
                      padding: '8px',
                      borderRadius: '3px',
                      marginTop: '5px',
                      wordBreak: 'break-all',
                    }}
                  >
                    {uploadResult.attachment_id}
                  </code>
                </div>

                <div style={{ marginBottom: '10px' }}>
                  <strong>File Name:</strong>
                  <code
                    style={{
                      display: 'block',
                      backgroundColor: 'rgba(0,0,0,0.05)',
                      padding: '8px',
                      borderRadius: '3px',
                      marginTop: '5px',
                      wordBreak: 'break-all',
                    }}
                  >
                    {uploadResult.file_name}
                  </code>
                </div>

                <div style={{ marginBottom: '10px' }}>
                  <strong>File Path:</strong>
                  <code
                    style={{
                      display: 'block',
                      backgroundColor: 'rgba(0,0,0,0.05)',
                      padding: '8px',
                      borderRadius: '3px',
                      marginTop: '5px',
                      wordBreak: 'break-all',
                    }}
                  >
                    {uploadResult.filePath || '(root)'}
                  </code>
                </div>

                <div style={{ marginBottom: '10px' }}>
                  <strong>Bucket:</strong>
                  <code
                    style={{
                      display: 'block',
                      backgroundColor: 'rgba(0,0,0,0.05)',
                      padding: '8px',
                      borderRadius: '3px',
                      marginTop: '5px',
                      wordBreak: 'break-all',
                    }}
                  >
                    {uploadResult.bucket}
                  </code>
                </div>

                <div style={{ marginBottom: '10px' }}>
                  <strong>Path:</strong>
                  <code
                    style={{
                      display: 'block',
                      backgroundColor: 'rgba(0,0,0,0.05)',
                      padding: '8px',
                      borderRadius: '3px',
                      marginTop: '5px',
                      wordBreak: 'break-all',
                    }}
                  >
                    {uploadResult.path}
                  </code>
                </div>

                <div style={{ marginBottom: '10px' }}>
                  <strong>URL:</strong>
                  <code
                    style={{
                      display: 'block',
                      backgroundColor: 'rgba(0,0,0,0.05)',
                      padding: '8px',
                      borderRadius: '3px',
                      marginTop: '5px',
                      wordBreak: 'break-all',
                      fontSize: '12px',
                    }}
                  >
                    {uploadResult.url}
                  </code>
                </div>
              </div>

              {/* JSON View */}
              <details style={{ marginTop: '15px' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 'bold', color: '#155724' }}>
                  View Raw JSON
                </summary>
                <pre
                  style={{
                    backgroundColor: 'rgba(0,0,0,0.05)',
                    padding: '10px',
                    borderRadius: '3px',
                    margin: '10px 0 0 0',
                    fontSize: '12px',
                    overflow: 'auto',
                  }}
                >
                  {JSON.stringify(uploadResult, null, 2)}
                </pre>
              </details>
            </div>
          )}

          {/* Failed Result */}
          {uploadResult?.success === false && (
            <div
              style={{
                backgroundColor: '#f8d7da',
                border: '1px solid #f5c6cb',
                color: '#721c24',
                padding: '15px',
                borderRadius: '4px',
                marginBottom: '20px',
              }}
            >
              <strong>❌ Upload Failed</strong>
              <p style={{ margin: '10px 0 0 0', fontSize: '14px' }}>{uploadResult.error}</p>
            </div>
          )}

          {/* Info Box */}
          {!loading && !uploadResult && (
            <div
              style={{
                backgroundColor: '#d1ecf1',
                border: '1px solid #bee5eb',
                color: '#0c5460',
                padding: '15px',
                borderRadius: '4px',
              }}
            >
              <strong>ℹ️ Instructions:</strong>
              <ol style={{ marginTop: '10px', paddingLeft: '20px' }}>
                <li>Select a file from your computer</li>
                <li>Fill in all required fields (marked with *)</li>
                <li>Optionally provide a custom file name</li>
                <li>Click "Upload File" to start the upload</li>
                <li>Monitor progress and status in real-time</li>
              </ol>
            </div>
          )}
        </div>
      </div>

      {/* Steps Reference */}
      <div style={{ marginTop: '40px', padding: '20px', backgroundColor: '#f5f5f5', borderRadius: '4px' }}>
        <h3>📋 8-Step Upload Workflow</h3>
        <ol style={{ columnCount: 2, gap: '20px' }}>
          <li>Validate file exists</li>
          <li>Validate all information</li>
          <li>Sanitize filename</li>
          <li>Upload file to Minio</li>
          <li>Parse response & extract bucket</li>
          <li>Get LOV id of attachment type</li>
          <li>Build insertion object</li>
          <li>Insert record to database</li>
        </ol>
      </div>
    </div>
  );
}
