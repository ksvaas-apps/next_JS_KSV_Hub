## Quick Reference - File Attachment Upload

### Files Created

1. **[`/api/files/attach/route.ts`](route.ts)** - Backend API endpoint
   - Handles file upload to Minio
   - Fetches attachment type from LOV
   - Inserts attachment record via GraphQL
   
2. **[`/hooks/useAttachmentUpload.ts`](../useAttachmentUpload.ts)** - React Hook
   - Provides `upload()` function
   - Tracks `loading`, `error`, `progress` states

## Quick Start

### 1. Using the Hook (Recommended)

```tsx
import { useAttachmentUpload } from "@/app/hooks";

export function MyComponent() {
  const { upload, loading, error, progress } = useAttachmentUpload();

  const handleUpload = async (file: File) => {
    const result = await upload({
      file,
      ref_id: "123",
      ref_table: "users",
      attachment_type: "PROFILE_PHOTO"
    });
    
    if (result.success) {
      console.log("URL:", result.attachment.url);
    }
  };

  return (
    <>
      <input type="file" onChange={e => handleUpload(e.target.files[0])} />
      {loading && <p>Uploading... {progress}%</p>}
      {error && <p style={{color: 'red'}}>{error}</p>}
    </>
  );
}
```

### 2. Direct API Call

```tsx
const response = await fetch("/api/files/attach", {
  method: "POST",
  body: formData // contains: file, ref_id, ref_table, attachment_type
});

const result = await response.json();
```

## How It Works

```
┌─────────────────────────────────────────────────────┐
│  1. Client sends file + metadata to /api/files/attach │
├─────────────────────────────────────────────────────┤
│  2. API uploads file to Minio   ──→   Minio         │
├─────────────────────────────────────────────────────┤
│  3. Fetch attachment type ID from LOV via /api/graphql │
├─────────────────────────────────────────────────────┤
│  4. Insert attachment record via GraphQL mutation   │
├─────────────────────────────────────────────────────┤
│  5. Return attachment details to client             │
└─────────────────────────────────────────────────────┘
```

## Key Differences from Manual Workflow

| Step | Before (Manual) | After (Using API) |
|------|---|---|
| Upload to S3 | Call `/api/files/upload` separately | Handled by API |
| Get LOV ID | Query GraphQL manually | Automatic |
| Insert record | Call GraphQL mutation manually | Automatic |
| Error handling | Multiple try-catch blocks | Single error handling |
| Code lines | ~40+ lines | ~5 lines |

## Validation

The API validates:
- ✓ File is selected
- ✓ ref_id, ref_table, attachment_type are provided
- ✓ Attachment type exists in LOV table
- ✓ File uploads successfully
- ✓ Database record inserts successfully

If any validation fails, it throws an error and does NOT return partial results.

## Response Structure

### Success Response
```json
{
  "success": true,
  "message": "...",
  "attachment": {
    "attachment_id": "uuid",
    "ref_id": "123",
    "ref_table": "users",
    "url": "https://minio.../users/123/PHOTO.jpg",
    "bucket": "attachments",
    "path": "users/123/PHOTO.jpg"
  }
}
```

### Error Response
```json
{
  "success": false,
  "error": "Error message here"
}
```

## Common Use Cases

### Profile Photo Upload
```tsx
const result = await upload({
  file: selectedFile,
  ref_id: userId,
  ref_table: "users",
  attachment_type: "PROFILE_PHOTO"
});
```

### Document Upload
```tsx
const result = await upload({
  file: selectedFile,
  ref_id: applicationId,
  ref_table: "applications",
  attachment_type: "IDENTITY_DOCUMENT"
});
```

### Order Receipt
```tsx
const result = await upload({
  file: selectedFile,
  ref_id: orderId,
  ref_table: "orders",
  attachment_type: "RECEIPT"
});
```

## Important Notes

1. **Atomic Operation**: All 4 steps (upload, query, insert, cleanup) succeed or fail together
2. **No Fallbacks**: Data integrity is maintained - no partial uploads
3. **Automatic Cleanup**: Temporary stored values are cleared automatically
4. **Progress Tracking**: Hook provides progress updates (0%, 25%, 75%, 100%)
5. **Detailed Logging**: All steps are logged to console for debugging

## Migration from Appsmith

If migrating from Appsmith:
- Replace Appsmith's `up_file()` with this API
- No need to manage file paths manually
- No need to call separate GraphQL queries
- No need to manage stored values
