# File Attachment Upload API

A complete API solution for uploading files to Minio and automatically creating attachment records in the database.

## Overview

The attachment upload system handles the following workflow:
1. ✅ Validate file and metadata
2. ✅ Upload file to Minio S3
3. ✅ Fetch attachment type ID from LOV table
4. ✅ Insert attachment record into database via GraphQL
5. ✅ Return attachment details

## API Route

### POST `/api/files/attach`

Handles complete file upload and attachment creation workflow.

#### Request

**Content-Type**: `multipart/form-data`

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `file` | File | ✓ | The file to upload |
| `ref_id` | string | ✓ | Reference ID (e.g., user ID, order ID) |
| `ref_table` | string | ✓ | Table name to reference (e.g., "users", "orders") |
| `attachment_type` | string | ✓ | Attachment type from LOV (e.g., "PROFILE_PHOTO", "DOCUMENT") |
| `bucket` | string | ✗ | Minio bucket name (default: "attachments") |

#### Response

**Success (200):**
```json
{
  "success": true,
  "message": "File uploaded and attachment record created successfully",
  "attachment": {
    "attachment_id": "uuid-123",
    "ref_id": "user-123",
    "ref_table": "users",
    "url": "https://minio.example.com/attachments/users/user-123/PROFILE_PHOTO.jpg",
    "bucket": "attachments",
    "path": "users/user-123/PROFILE_PHOTO.jpg"
  }
}
```

**Error (400/500):**
```json
{
  "success": false,
  "error": "Error message describing what went wrong"
}
```

## Hook Usage

### `useAttachmentUpload()`

Custom React hook for uploading attachments with progress tracking.

#### Basic Usage

```tsx
import { useAttachmentUpload } from "@/app/hooks";

export default function UserProfile() {
  const { upload, loading, error, progress } = useAttachmentUpload();
  const [file, setFile] = useState<File | null>(null);

  const handleUpload = async () => {
    if (!file) return;

    const result = await upload({
      file,
      ref_id: userId,
      ref_table: "users",
      attachment_type: "PROFILE_PHOTO",
      bucket: "user-attachments"
    });

    if (result.success) {
      console.log("Attachment uploaded:", result.attachment);
      // Update UI, redirect, etc.
    } else {
      console.error("Upload failed:", result.error);
    }
  };

  return (
    <div>
      <input 
        type="file" 
        onChange={(e) => setFile(e.target.files?.[0] || null)} 
      />
      <button onClick={handleUpload} disabled={loading}>
        {loading ? `Uploading... ${progress}%` : "Upload Profile Photo"}
      </button>
      {error && <p style={{ color: "red" }}>{error}</p>}
    </div>
  );
}
```

#### Complete Example with Status

```tsx
import { useAttachmentUpload } from "@/app/hooks";

export function DocumentUpload({ userId }: { userId: string }) {
  const { upload, loading, error, progress } = useAttachmentUpload();
  const [uploadedAttachment, setUploadedAttachment] = useState(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const result = await upload({
      file,
      ref_id: userId,
      ref_table: "users",
      attachment_type: "IDENTITY_DOCUMENT",
      bucket: "documents"
    });

    if (result.success) {
      setUploadedAttachment(result.attachment);
      // Show success message
    }
  };

  return (
    <div>
      {!uploadedAttachment ? (
        <>
          <input 
            type="file" 
            onChange={handleFileChange}
            disabled={loading}
          />
          {loading && <div>Progress: {progress}%</div>}
          {error && <div style={{ color: "red" }}>Error: {error}</div>}
        </>
      ) : (
        <div>
          <p>✓ Document uploaded successfully</p>
          <a href={uploadedAttachment.url} target="_blank">
            View Document
          </a>
        </div>
      )}
    </div>
  );
}
```

## Direct API Call

If you prefer not to use the hook:

```tsx
async function uploadAttachment(file: File, userId: string) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("ref_id", userId);
  formData.append("ref_table", "users");
  formData.append("attachment_type", "PROFILE_PHOTO");

  const response = await fetch("/api/files/attach", {
    method: "POST",
    body: formData,
  });

  const result = await response.json();
  
  if (result.success) {
    console.log("Attachment uploaded:", result.attachment);
  } else {
    console.error("Upload error:", result.error);
  }
}
```

## Database Schema

The function expects the following GraphQL mutation to exist:

```graphql
mutation InsertAttachment($object: common_attachment_t_insert_input!) {
  action: insert_common_attachment_t(objects: [$object]) {
    returning {
      attachment_id
      ref_id
      ref_table
      attachment_type_id
      attach_url
    }
  }
}
```

## Environment Variables

Ensure these are configured:
- `NEXT_PUBLIC_APP_URL` - Base URL of your application (for internal requests)
- `GQL_URL` - GraphQL endpoint URL (configured in `/api/graphql`)
- `GQL_PWD` - GraphQL admin secret (configured in `/api/graphql`)
- Minio credentials (configured in `/api/files/upload`)

## Error Handling

The API provides detailed error messages for:
- ✗ Missing required fields
- ✗ File upload failure
- ✗ Invalid attachment type
- ✗ Database insertion failure
- ✗ LOV lookup issues

All errors are logged to console for debugging.

## Security Considerations

1. **Validate file types** before upload if needed
2. **Check file size limits** before sending to API
3. **Use ref_id and ref_table** to ensure files are associated with correct records
4. **Implement authentication** to verify user can upload files
5. **LOG all uploads** for audit trails

## Example: Complete File Upload Component

```tsx
import { useAttachmentUpload } from "@/app/hooks";
import { useState } from "react";

export function AdvancedFileUpload({ userId, onSuccess }: any) {
  const { upload, loading, error, progress } = useAttachmentUpload();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<any[]>([]);

  const handleUpload = async (attachmentType: string) => {
    if (!selectedFile) {
      alert("Please select a file");
      return;
    }

    const result = await upload({
      file: selectedFile,
      ref_id: userId,
      ref_table: "users",
      attachment_type: attachmentType,
    });

    if (result.success) {
      setUploadedFiles([...uploadedFiles, result.attachment]);
      setSelectedFile(null);
      onSuccess?.(result.attachment);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <input
          type="file"
          onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
          disabled={loading}
        />
      </div>

      {selected File && (
        <div className="flex gap-2">
          <button onClick={() => handleUpload("PROFILE_PHOTO")} disabled={loading}>
            {loading ? `Uploading... ${progress}%` : "Upload Photo"}
          </button>
          <button onClick={() => handleUpload("DOCUMENT")} disabled={loading}>
            {loading ? `Uploading... ${progress}%` : "Upload Document"}
          </button>
        </div>
      )}

      {error && <div className="text-red-600">{error}</div>}

      {uploadedFiles.length > 0 && (
        <div>
          <h3>Uploaded Files:</h3>
          <ul>
            {uploadedFiles.map((file) => (
              <li key={file.attachment_id}>
                <a href={file.url} target="_blank" rel="noopener noreferrer">
                  {file.path} ↗
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
```

## Troubleshooting

| Issue | Solution |
|-------|----------|
| "Missing required fields" | Ensure all required parameters are provided |
| "Invalid attachment type" | Verify attachment type exists in `common_lov_t` table |
| "File upload failed" | Check Minio configuration and bucket permissions |
| "Failed to insert attachment" | Verify database schema and GraphQL mutation |
| "CORS errors" | Check API route is accessible and headers are correct |
