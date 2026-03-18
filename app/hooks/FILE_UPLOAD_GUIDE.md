# File Upload Hook - Complete Implementation Guide

## Overview
The `useAttachmentUpload` hook provides a complete, reusable workflow for uploading files to Minio and registering them in the database via GraphQL. It implements 8 sequential steps with validation, progress tracking, and error handling.

## Hook Features

### ✅ Complete Workflow (8 Steps)
1. **Validate file** - Ensure file exists in file picker widget
2. **Validate information** - Check all required fields (ref_id, ref_table, attachment_type, user_id)
3. **Sanitize filename** - Remove spaces and special characters
4. **Upload to Minio** - Upload file to cloud storage
5. **Parse response** - Extract bucket, path, and URL
6. **Get attachment type** - Fetch LOV id from database
7. **Build object** - Prepare data for insertion
8. **Insert record** - Store attachment metadata in database

### 📊 State Management
- `loading` - Upload in progress
- `error` - Error message (if any)
- `progress` - Progress percentage (0-100)
- `currentStep` - Current step number (1-8)
- `stepMessage` - Descriptive message for current step

### 🔄 Return Value
```typescript
{
  success: boolean;
  attachment_id?: string;      // Database ID
  bucket?: string;             // S3 bucket name
  path?: string;               // File path in bucket
  file_name?: string;          // Sanitized filename
  url?: string;                // Unsigned S3 URL
  error?: string;              // Error message if failed
}
```

## Usage Examples

### Basic Usage
```tsx
import { useAttachmentUpload } from "@/app/hooks/useAttachmentUpload";

export default function FileUploadComponent() {
  const { upload, loading, error, progress, currentStep, stepMessage } = useAttachmentUpload();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async () => {
    const file = fileInputRef.current?.files?.[0];
    if (!file) return;

    const result = await upload({
      file,
      ref_id: "user_123",
      ref_table: "users",
      attachment_type: "PROFILE_PHOTO",
      user_id: "current_user_id",
      bucket: "user-attachments"
      // file_name is optional - if omitted, uses original filename
    });

    if (result.success) {
      console.log("✅ Upload complete!", {
        attachment_id: result.attachment_id,
        file_name: result.file_name,
        url: result.url
      });
    } else {
      console.error("❌ Upload failed:", result.error);
    }
  };

  return (
    <div>
      <input 
        ref={fileInputRef} 
        type="file" 
        disabled={loading}
      />
      <button onClick={handleUpload} disabled={loading}>
        {loading ? `Uploading... ${progress}%` : "Upload File"}
      </button>
      
      {loading && <p>Step {currentStep}: {stepMessage}</p>}
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
    </div>
  );
}
```

### Advanced Usage with Progress Display
```tsx
import { useAttachmentUpload } from "@/app/hooks/useAttachmentUpload";

export default function AdvancedUpload() {
  const { upload, loading, error, progress, currentStep, stepMessage } = useAttachmentUpload();
  const [file, setFile] = useState<File | null>(null);
  const [uploadResult, setUploadResult] = useState(null);

  const handleUpload = async () => {
    if (!file) {
      toast.error("Please select a file");
      return;
    }

    const result = await upload({
      file,
      ref_id: "document_456",
      ref_table: "documents",
      attachment_type: "INVOICE",
      user_id: "emp_789",
      bucket: "documents"
    });

    setUploadResult(result);

    if (result.success) {
      toast.success("File uploaded successfully");
      setFile(null);
      // Use result.attachment_id to save to your database
    } else {
      toast.error(result.error || "Upload failed");
    }
  };

  const steps = [
    "Validating file",
    "Checking information",
    "Sanitizing filename",
    "Uploading to storage",
    "Processing response",
    "Fetching metadata",
    "Building record",
    "Saving to database"
  ];

  return (
    <div className="upload-container">
      <div className="file-input">
        <input
          type="file"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          disabled={loading}
          accept="*/*"
        />
        {file && <p>Selected: {file.name}</p>}
      </div>

      <button onClick={handleUpload} disabled={loading || !file}>
        {loading ? "Uploading..." : "Upload File"}
      </button>

      {loading && (
        <div className="progress-section">
          <ProgressBar value={progress} max={100} />
          <p className="step-info">
            Step {currentStep}/8: {stepMessage}
          </p>
        </div>
      )}

      {error && (
        <div className="error-box">
          <p><strong>Error at Step {currentStep}:</strong></p>
          <p>{error}</p>
        </div>
      )}

      {uploadResult?.success && (
        <div className="success-box">
          <p><strong>Upload Successful!</strong></p>
          <ul>
            <li>Attachment ID: {uploadResult.attachment_id}</li>
            <li>File Name: {uploadResult.file_name}</li>
            <li>Bucket: {uploadResult.bucket}</li>
            <li>Path: {uploadResult.path}</li>
          </ul>
          <button onClick={() => {/* Use attachment_id */}}>
            Save to Database
          </button>
        </div>
      )}
    </div>
  );
}
```

### Multiple File Types
```tsx
export default function MultiFileUpload() {
  const { upload, loading, error, progress } = useAttachmentUpload();

  const uploadConfig = {
    PROFILE_PHOTO: {
      ref_table: "users",
      attachment_type: "PROFILE_PHOTO",
      bucket: "user-attachments"
    },
    DOCUMENT: {
      ref_table: "documents",
      attachment_type: "DOCUMENT",
      bucket: "documents"
    },
    INVOICE: {
      ref_table: "invoices",
      attachment_type: "INVOICE",
      bucket: "invoices"
    }
  };

  const handleUpload = async (fileType: keyof typeof uploadConfig, file: File, customName?: string) => {
    const config = uploadConfig[fileType];
    const result = await upload({
      file,
      ref_id: "ref_" + Date.now(),
      ref_table: config.ref_table,
      attachment_type: config.attachment_type,
      user_id: getCurrentUserId(),
      bucket: config.bucket,
      file_name: customName  // Optional custom filename
    });

    return result;
  };

  return (
    <div>
      {/* Upload UI for different file types */}
    </div>
  );
}
```

## Required Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `file` | File | ✅ | File object from input element |
| `ref_id` | string | ✅ | Reference ID (e.g., user_id, document_id) |
| `ref_table` | string | ✅ | Table name being referenced |
| `attachment_type` | string | ✅ | Type from LOV (e.g., PROFILE_PHOTO, INVOICE) |
| `user_id` | string | ✅ | User ID for audit trail |
| `bucket` | string | ✅ | S3 bucket name (required) |
| `file_name` | string | ❌ | Custom filename (if omitted, uses original filename) |

## Error Handling

Each step provides detailed error messages with the step number:

```typescript
const result = await upload(config);

if (!result.success) {
  // Parse error to determine which step failed
  if (result.error?.includes("Step 1")) {
    // File validation failed
  } else if (result.error?.includes("Step 2")) {
    // Missing required information
  } else if (result.error?.includes("Step 6")) {
    // Invalid attachment type
  }
  // ... handle specific steps
}
```

## Filename Handling

The hook provides flexible filename handling:

### Option 1: Use Original Filename
If `file_name` is not provided, the hook uses the original filename from the file input:

```tsx
const result = await upload({
  file,  // MyDocument.pdf
  ref_id: "doc_123",
  ref_table: "documents",
  attachment_type: "INVOICE",
  user_id: "user_456",
  bucket: "documents"
  // Skipping file_name - will use "MyDocument.pdf"
});

// Result: file_name = "MyDocument.pdf"
```

### Option 2: Provide Custom Filename
If `file_name` is provided, the hook uses it instead:

```tsx
const result = await upload({
  file,  // MyDocument.pdf (original name ignored)
  ref_id: "doc_123",
  ref_table: "documents",
  attachment_type: "INVOICE",
  user_id: "user_456",
  bucket: "documents",
  file_name: "Invoice_2024_03"
});

// Result: file_name = "Invoice_2024_03.pdf"
```

### Sanitization
Regardless of source (original or custom), the filename is sanitized in Step 3:
- Spaces are replaced with underscores
- Special characters (except hyphen and dot) are removed
- File extension is preserved

**Example transformations:**
| Input | Output |
|-------|--------|
| `My Document.pdf` | `My_Document.pdf` |
| `Invoice@2024#03.docx` | `Invoice202403.docx` |
| `file (copy).xlsx` | `file_copy.xlsx` |

## Step-by-Step Breakdown

### Step 1: File Validation
- Checks if file exists
- Validates file type if needed
- Progress: 10%

### Step 2: Information Validation
- Validates ref_id, ref_table, attachment_type, user_id, and bucket
- Confirms all required parameters are provided
- Progress: 15%

### Step 3: Filename Sanitization
- Removes spaces and special characters
- Preserves file extension
- Creates clean file path
- Progress: 20%

### Step 4: Minio Upload
- Uploads file to S3-compatible storage
- Receives signed URL
- Progress: 35%

### Step 5: URL Parsing
- Extracts unsigned URL
- Gets bucket name
- Extracts file path
- Progress: 50%

### Step 6: LOV Lookup
- Queries common_lov_t table
- Matches attachment_type value
- Retrieves lov_id
- Progress: 60%

### Step 7: Object Building
- Creates insert object with all fields
- Validates all required data
- Prepares for mutation
- Progress: 75%

### Step 8: Database Insert
- Executes insert_common_attachment_t mutation
- Returns attachment_id
- Completes transaction
- Progress: 100%

## Common Issues & Solutions

### Issue: "Invalid attachment type"
**Cause:** Attachment type not found in LOV table
**Solution:** 
- Verify value exists in common_lov_t
- Check field_name = "Attachment Type"
- Ensure active_flag = true

### Issue: "Step 4: Failed to upload to Minio"
**Cause:** File upload/bucket issue
**Solution:**
- Verify bucket exists and is accessible
- Check file size limits
- Ensure proper permissions

### Issue: "Missing required fields"
**Cause:** One or more required parameters not provided
**Solution:**
- Ensure user_id is included
- Check ref_id and ref_table are strings
- Verify attachment_type matches LOV
- Provide bucket name (required)

## Integration Checklist

- [ ] Import hook: `import { useAttachmentUpload } from "@/app/hooks/useAttachmentUpload"`
- [ ] Add file input element
- [ ] Get current user_id for audit trail
- [ ] Define ref_table and ref_id
- [ ] Verify attachment types in LOV table
- [ ] Test with progress UI
- [ ] Handle success/error cases
- [ ] Save attachment_id to your database
- [ ] Display upload progress to users

## TypeScript Support

Full type definitions included:

```typescript
import type { AttachmentUploadConfig, AttachmentUploadResult } from "@/app/hooks/useAttachmentUpload";

const config: AttachmentUploadConfig = {
  file: selectedFile,
  ref_id: "123",
  ref_table: "users",
  attachment_type: "PROFILE_PHOTO",
  user_id: "456"
};

const result: AttachmentUploadResult = await upload(config);
```

## Performance Notes

- **Large Files**: Hook includes progress tracking
- **Network Speed**: Progress reflects actual upload progress
- **Concurrent Uploads**: Create multiple hook instances for parallel uploads
- **Error Recovery**: Failed uploads can be retried immediately

## Best Practices

1. **User Feedback**: Display current step and progress percentage
2. **File Validation**: Validate file size/type before calling hook
3. **Error Messages**: Show user-friendly error messages
4. **Cleanup**: Reset file input after successful upload
5. **Audit Trail**: Always provide user_id for tracking
6. **Bucket Organization**: Use logical bucket names (e.g., user-attachments, documents)
7. **Test Coverage**: Test each LOV value before production

---

For more information, see the hook implementation at: [useAttachmentUpload.ts](./useAttachmentUpload.ts)
