# useAttachmentUpload Hook - Quick Start Guide

## 📥 Import the Hook

```typescript
import { useAttachmentUpload } from '@/app/hooks/useAttachmentUpload';
```

## 🚀 Simple Usage (Copy & Paste)

```tsx
'use client';

import { useRef } from 'react';
import { useAttachmentUpload } from '@/app/hooks/useAttachmentUpload';

export default function MyUploadComponent() {
  const { upload, loading, error, progress } = useAttachmentUpload();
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
    });

    if (result.success) {
      console.log('✅ Upload successful! ID:', result.attachment_id);
    } else {
      console.error('❌ Failed:', result.error);
    }
  };

  return (
    <>
      <input ref={fileRef} type="file" />
      <button onClick={handleUpload} disabled={loading}>
        {loading ? `Uploading... ${progress}%` : 'Upload'}
      </button>
      {error && <p style={{ color: 'red' }}>{error}</p>}
    </>
  );
}
```

## 📋 Configuration Parameters

### Required Parameters

```typescript
{
  file: File;               // From <input type="file" />
  ref_id: string;          // e.g., 'user_123', 'doc_456'
  ref_table: string;       // e.g., 'users', 'documents'
  attachment_type: string; // e.g., 'PROFILE_PHOTO', 'INVOICE'
  user_id: string;         // Current user ID for audit trail
  bucket: string;          // S3 bucket name e.g., 'attachments'
}
```

### Optional Parameters

```typescript
{
  file_name?: string;      // Custom filename without extension
  filePath?: string;       // Folder structure e.g., 'emp/photo/2024'
}
```

## 💾 Return Value

```typescript
{
  success: boolean;         // true if upload successful
  attachment_id?: string;   // Database ID (save this!)
  file_name?: string;       // Final sanitized filename
  path?: string;            // File path in storage
  bucket?: string;          // Bucket name
  url?: string;             // Full URL to file
  error?: string;           // Error message if failed
}
```

## 🎯 Common Examples

### Example 1: Upload with Custom Filename

```tsx
const result = await upload({
  file,
  ref_id: 'invoice_123',
  ref_table: 'invoices',
  attachment_type: 'INVOICE',
  user_id: 'emp_001',
  bucket: 'financial',
  file_name: 'Invoice_March_2024', // Will become: Invoice_March_2024.pdf
});
```

### Example 2: Upload with Folder Structure

```tsx
const result = await upload({
  file,
  ref_id: 'emp_001',
  ref_table: 'employees',
  attachment_type: 'EMPLOYEE_PHOTO',
  user_id: 'admin',
  bucket: 'employee-files',
  filePath: 'employees/emp_001/photos', // Stored at: employees/emp_001/photos/filename.jpg
});
```

### Example 3: Upload with Both Options

```tsx
const result = await upload({
  file,
  ref_id: 'proj_123',
  ref_table: 'projects',
  attachment_type: 'PROJECT_DOCUMENT',
  user_id: 'emp_001',
  bucket: 'projects',
  file_name: 'project_proposal_v2', // Custom name
  filePath: 'projects/proj_123/docs', // Custom path
  // Result: Stored at projects/proj_123/docs/project_proposal_v2.pdf
});
```

## 📊 Hook Return Values

```typescript
const {
  upload,        // Function to call for upload
  loading,       // Boolean: true while uploading
  error,         // String: error message if failed
  progress,      // Number: 0-100 progress percentage
  currentStep,   // Number: current step (1-8)
  stepMessage,   // String: description of current step
} = useAttachmentUpload();
```

## 🔄 8-Step Upload Process

The hook automatically executes these steps:

1. **Validate file** - Check if file exists
2. **Validate information** - Check all required fields
3. **Sanitize filename & path** - Remove spaces and special chars
4. **Upload to Minio** - Upload file to storage
5. **Parse response** - Extract bucket and path
6. **Get LOV ID** - Fetch attachment type from database
7. **Build insertion object** - Prepare data for database
8. **Insert record** - Save to database and get attachment_id

## 🛡️ Sanitization Rules

### Filename Sanitization
- ❌ Removes: spaces, special characters
- ✅ Preserves: letters, numbers, hyphen (-), dot (.)
- Example: `My Invoice (2024).pdf` → `My_Invoice_2024.pdf`

### Path Sanitization
- ❌ Removes: spaces, special characters
- ✅ Preserves: letters, numbers, hyphen (-), dot (.), forward slash (/)
- Example: `emp/photo with spaces` → `emp/photo_with_spaces`

## 🗂️ Filename & Path Examples

| Input Type | Input | Output |
|-----------|-------|--------|
| Filename | `My Document.pdf` | `My_Document.pdf` |
| Filename | `Invoice-2024#March.pdf` | `Invoice-2024March.pdf` |
| Path | `emp/photo test` | `emp/photo_test` |
| Path | `2024/Q1/invoices` | `2024/Q1/invoices` |
| File+Path | `emp/photo/My File.pdf` | `emp/photo/My_File.pdf` |

## 💡 Best Practices

1. **Always provide user_id** for audit trail
2. **Use meaningful ref_table & ref_id** for database linking
3. **Save attachment_id** returned by the hook to your database
4. **Verify bucket exists** before uploading
5. **Validate file size** before calling upload
6. **Use filePath** to organize files logically
7. **Provide custom file_name** if original name contains special chars

## 🔍 Error Handling

```tsx
const result = await upload(config);

if (!result.success) {
  // Parse which step failed
  if (result.error?.includes('Step 1')) {
    console.log('File validation failed');
  } else if (result.error?.includes('Step 2')) {
    console.log('Missing required fields');
  } else if (result.error?.includes('Step 6')) {
    console.log('Invalid attachment type');
  } else if (result.error?.includes('Step 8')) {
    console.log('Database insertion failed');
  }
}
```

## 📝 Complete Component Example

```tsx
'use client';

import { useState, useRef } from 'react';
import { useAttachmentUpload } from '@/app/hooks/useAttachmentUpload';

export default function CompleteUploadComponent() {
  const { upload, loading, error, progress, currentStep, stepMessage } = useAttachmentUpload();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadResult, setUploadResult] = useState<any>(null);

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
    if (!file) {
      alert('Please select a file');
      return;
    }

    const result = await upload({
      file,
      ref_id: 'emp_001',
      ref_table: 'employees',
      attachment_type: 'EMPLOYEE_PHOTO',
      user_id: 'admin',
      bucket: 'employee-files',
      filePath: 'employees/photos',
    });

    setUploadResult(result);
  };

  return (
    <div style={{ maxWidth: '500px', margin: '0 auto', padding: '20px' }}>
      <h2>Upload File</h2>

      {/* File Input */}
      <input 
        ref={fileRef} 
        type="file" 
        disabled={loading}
        style={{ marginBottom: '10px' }}
      />

      {/* Upload Button */}
      <button 
        onClick={handleUpload} 
        disabled={loading || !fileRef.current?.files?.length}
        style={{
          padding: '10px 20px',
          backgroundColor: loading ? '#ccc' : '#007bff',
          color: 'white',
          border: 'none',
          borderRadius: '4px',
          cursor: loading ? 'not-allowed' : 'pointer',
        }}
      >
        {loading ? `Uploading... ${progress}%` : 'Upload File'}
      </button>

      {/* Progress Display */}
      {loading && (
        <div style={{ marginTop: '20px', padding: '15px', backgroundColor: '#e7f3ff', borderRadius: '4px' }}>
          <p>
            <strong>Step {currentStep}/8:</strong> {steps[currentStep - 1]}
          </p>
          <p style={{ fontSize: '14px', color: '#0066cc' }}>{stepMessage}</p>
          <div style={{ 
            width: '100%', 
            height: '20px', 
            backgroundColor: '#ccc', 
            borderRadius: '10px',
            marginTop: '10px'
          }}>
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
      )}

      {/* Error Display */}
      {error && (
        <div style={{ marginTop: '20px', padding: '15px', backgroundColor: '#f8d7da', color: '#721c24', borderRadius: '4px' }}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {/* Success Display */}
      {uploadResult?.success && (
        <div style={{ marginTop: '20px', padding: '15px', backgroundColor: '#d4edda', color: '#155724', borderRadius: '4px' }}>
          <strong>✅ Upload Successful!</strong>
          <ul style={{ marginTop: '10px' }}>
            <li>ID: <code>{uploadResult.attachment_id}</code></li>
            <li>File: <code>{uploadResult.file_name}</code></li>
            <li>URL: <code style={{ fontSize: '12px' }}>{uploadResult.url}</code></li>
          </ul>
        </div>
      )}
    </div>
  );
}
```

## 🔗 Integration with Database

After successful upload, save the attachment record:

```typescript
if (result.success) {
  // Save to your database
  const response = await fetch('/api/attachments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      attachment_id: result.attachment_id,  // ← Save this!
      document_id: doc_id,
      file_name: result.file_name,
      bucket: result.bucket,
      path: result.filePath,
      url: result.url,
      uploaded_by: user_id,
      uploaded_at: new Date(),
    }),
  });
}
```

## 📚 Related Files

- Hook Implementation: [useAttachmentUpload.ts](./useAttachmentUpload.ts)
- Upload Endpoint: [/api/files/upload/route.ts](../api/files/upload/route.ts)
- Test Page: [/file-upload-test/page.tsx](../file-upload-test/page.tsx)
- Example Component: [FileUploadExample.tsx](../components/FileUploadExample.tsx)

## ❓ FAQ

**Q: Do I need to sanitize the filename before passing it?**
A: No! The hook does it automatically in Step 3.

**Q: Can I upload multiple files?**
A: Create multiple hook instances or upload files one by one.

**Q: How do I use this in a form?**
A: Include it in your form submit handler.

**Q: Can I customize the attachment type?**
A: Yes, but must exist in LOV table (field_name = "Attachment Type").

**Q: Is the attachment_id required for database?**
A: Yes, save it to link the file to your database records.

---

That's it! You're ready to use the hook. Check the examples folder for more patterns. 🎉
