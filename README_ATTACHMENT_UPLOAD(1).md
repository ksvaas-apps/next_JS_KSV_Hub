# README - Attachment Upload

## Overview

This application includes a comprehensive file attachment system with upload, download, delete, and attach capabilities.

## File Structure

```
app/
├── api/
│   ├── files/
│   │   ├── attach/
│   │   ├── delete/
│   │   ├── download/
│   │   ├── list/
│   │   └── upload/
│   ├── graphql/
│   └── jwt-webhook/
├── components/
│   ├── FileUploadExample.tsx
│   └── FileUploadExamples.ts
├── hooks/
│   ├── useAttachmentHandling.ts
│   ├── useAttachmentUpload.ts
│   ├── useFileUpload.ts
│   ├── useFlowsApi.ts
│   ├── useLOV.ts
│   └── useTaskManagement.ts
└── mails/
    ├── components/
    │   ├── AttachmentManager.tsx
    │   ├── FileUploadWorkflow.tsx
    │   ├── MailDetailView.tsx
    │   └── TaskModal.tsx
    └── page.tsx
```

## API Endpoints

### Upload
- **POST** `/api/files/upload` - Upload a file

### Attach
- **POST** `/api/files/attach` - Attach file to entity
- **GET** `/api/files/attach` - List attached files

### Delete
- **DELETE** `/api/files/delete` - Delete a file

### Download
- **GET** `/api/files/download` - Download a file

### List
- **GET** `/api/files/list` - Get list of files

## Hooks

### useFileUpload
Upload a single file with validation.

### useAttachmentUpload
Upload and attach multiple files to an entity.

### useAttachmentHandling
Manage attachments (fetch, delete).

### useFlowsApi
Execute GraphQL queries.

### useLOV
Fetch and cache List of Values.

### useTaskManagement
Manage tasks (CRUD operations).

## Usage Examples

### Basic File Upload

```typescript
import { useFileUpload } from '@/app/hooks';

export default function MyComponent() {
  const { uploadFile, isLoading } = useFileUpload();

  const handleUpload = async (file: File) => {
    try {
      await uploadFile(file);
      alert('File uploaded!');
    } catch (error) {
      alert('Upload failed: ' + error.message);
    }
  };

  return (
    <input
      type="file"
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) handleUpload(file);
      }}
      disabled={isLoading}
    />
  );
}
```

### Upload and Attach to Entity

```typescript
import { useAttachmentUpload } from '@/app/hooks';

export default function MyComponent() {
  const { uploadedFiles, uploadAttachment, attachFiles } = useAttachmentUpload();

  const handleAttach = async (file: File) => {
    await uploadAttachment(file);
    await attachFiles('mailId', 'EMAIL');
  };

  return (
    // UI here
  );
}
```

### Managing Attachments

```typescript
import { useAttachmentHandling } from '@/app/hooks';

export default function MyComponent() {
  const { attachments, fetchAttachments, deleteAttachment } = useAttachmentHandling();

  useEffect(() => {
    fetchAttachments('mailId', 'EMAIL');
  }, []);

  return (
    // Display attachments
  );
}
```
