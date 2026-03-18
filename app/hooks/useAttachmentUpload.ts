import { useState, useCallback } from "react";

interface UseAttachmentUploadReturn {
  upload: (config: AttachmentUploadConfig) => Promise<AttachmentUploadResult>;
  loading: boolean;
  error: string | null;
  progress: number;
  currentStep: number;
  stepMessage: string;
}

interface AttachmentUploadConfig {
  file: File;
  ref_id: string;
  ref_table: string;
  attachment_type: string;
  user_id: string;
  bucket: string;
  file_name?: string;
  filePath?: string;  // Optional: e.g., "emp/photo" - will store as "emp/photo/<filename>"
}

interface AttachmentUploadResult {
  success: boolean;
  attachment_id?: string;
  bucket?: string;
  path?: string;
  file_name?: string;
  url?: string;
  error?: string;
}

/**
 * Custom hook for uploading files with automatic attachment record creation
 * 
 * Implements complete workflow:
 * Step 1: Validate file exists in file picker
 * Step 2: Validate all required information
 * Step 3: Remove spaces and special characters from filename and path
 * Step 4: Upload file to Minio
 * Step 5: Split URL and extract bucket, path, and filename
 * Step 6: Get LOV id of attachment type
 * Step 7: Build object for insertion
 * Step 8: Run insert mutation and get attachment_id
 * 
 * Usage:
 * ```tsx
 * const { upload, loading, error, progress, currentStep, stepMessage } = useAttachmentUpload();
 * 
 * const handleUpload = async () => {
 *   const result = await upload({
 *     file: selectedFile,
 *     ref_id: "123",
 *     ref_table: "users",
 *     attachment_type: "PROFILE_PHOTO",
 *     user_id: "user_456",
 *     bucket: "user-attachments",
 *     file_name: "custom-filename" // Optional - if omitted, uses original file name
 *   });
 *   
 *   if (result.success) {
 *     console.log("Upload successful:", {
 *       attachment_id: result.attachment_id,
 *       bucket: result.bucket,
 *       path: result.path,
 *       file_name: result.file_name
 *     });
 *   }
 * };
 * ```
 */
export const useAttachmentUpload = (): UseAttachmentUploadReturn => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState(0);
  const [stepMessage, setStepMessage] = useState("");

  /**
   * Sanitize filename and path by removing spaces and special characters
   */
  const sanitizeFileName = (fileName: string): string => {
    return fileName
      .replace(/\s+/g, "_") // Replace spaces with underscores
      .replace(/[^\w\-\.]/g, ""); // Remove special characters except hyphen and dot
  };

  /**
   * Sanitize file path - allows "/" for folder structure, removes other special chars
   */
  const sanitizeFilePath = (filePath: string): string => {
    return filePath
      .replace(/\s+/g, "_") // Replace spaces with underscores
      .replace(/[^\w\-\.\/]/g, ""); // Remove special characters except hyphen, dot, and forward slash
  };

  const upload = useCallback(
    async (config: AttachmentUploadConfig): Promise<AttachmentUploadResult> => {
      setLoading(true);
      setError(null);
      setProgress(0);

      try {
        // Step 1: Validate file exists in file picker
        setCurrentStep(1);
        setStepMessage("Validating file...");
        setProgress(10);

        if (!config.file) {
          throw new Error("Step 1 Failed: No file selected. Please select a file to upload.");
        }

        console.log(`[File Upload] Step 1 - File validated: ${config.file.name}`);

        // Step 2: Validate all required information
        setCurrentStep(2);
        setStepMessage("Validating required information...");
        setProgress(15);

        if (!config.ref_id || !config.ref_table || !config.attachment_type || !config.user_id || !config.bucket) {
          throw new Error(
            "Step 2 Failed: Missing required fields. Must provide: ref_id, ref_table, attachment_type, user_id, and bucket"
          );
        }

        console.log(`[File Upload] Step 2 - All information validated`);

        // Step 3: Remove spaces and special characters from filename and path
        setCurrentStep(3);
        setStepMessage("Sanitizing filename and path...");
        setProgress(20);

        const fileExtension = config.file.name.split(".").pop() || "bin";
        
        // Use provided file_name if given, otherwise use the original file name
        const fileNameBase = config.file_name || config.file.name.split(".").slice(0, -1).join(".");
        const sanitizedFileName = sanitizeFileName(fileNameBase);
        const finalFileName = `${sanitizedFileName}.${fileExtension}`;
        
        // Sanitize filePath - allows "/" for folder structure
        const sanitizedFilePath = config.filePath ? sanitizeFilePath(config.filePath) : "";

        console.log(`[File Upload] Step 3 - Filename sanitized: ${finalFileName}`);
        console.log(`[File Upload] Step 3 - Path sanitized: ${sanitizedFilePath}`);

        // Step 4: Upload file to Minio
        setCurrentStep(4);
        setStepMessage("Uploading file to Minio...");
        setProgress(35);

        const uploadFormData = new FormData();
        uploadFormData.append("file", config.file);
        uploadFormData.append("bucket", config.bucket);
        uploadFormData.append("fileName", finalFileName);
        if (sanitizedFilePath) {
          uploadFormData.append("filePath", sanitizedFilePath);
        }

        const uploadResponse = await fetch("/api/files/upload", {
          method: "POST",
          body: uploadFormData,
        });

        if (!uploadResponse.ok) {
          const uploadError = await uploadResponse.json();
          throw new Error(
            `Step 4 Failed: File upload to Minio failed - ${uploadError.error || "Unknown error"}`
          );
        }

        const uploadData = await uploadResponse.json();

        if (!uploadData.success || !uploadData.url) {
          throw new Error("Step 4 Failed: Failed to retrieve signed URL after upload");
        }

        console.log(`[File Upload] Step 4 - File uploaded: ${uploadData.fileName}`);

        // Step 5: Split URL and extract bucket, path, and filename
        setCurrentStep(5);
        setStepMessage("Processing upload response...");
        setProgress(50);

        const s3_url = uploadData.url.split("?")[0]; // Remove signed URL params
        const urlParts = s3_url.split("/");
        const s3_bucket = urlParts[3]; // Extract bucket name
        const s3_path = s3_url.split(`${s3_bucket}/`)[1]; // Extract path after bucket

        if (!s3_bucket || !s3_path) {
          throw new Error("Step 5 Failed: Could not extract bucket and path from URL");
        }

        console.log(`[File Upload] Step 5 - URL parsed - Bucket: ${s3_bucket}, Path: ${s3_path}`);

        // Step 6: Get LOV id of attachment type
        setCurrentStep(6);
        setStepMessage("Fetching attachment type...");
        setProgress(60);

        const lovQuery = `
          query GetAttachmentType($value: String!) {
            common_lov_t(
              where: {
                field_name: { _eq: "Attachment Type" }
                value: { _eq: $value }
                active_flag: { _eq: true }
              }
              limit: 1
            ) {
              lov_id
              value
            }
          }
        `;

        const lovResponse = await fetch("/api/graphql", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: lovQuery,
            variables: { value: config.attachment_type },
          }),
        });

        if (!lovResponse.ok) {
          throw new Error("Step 6 Failed: Failed to fetch attachment type from LOV");
        }

        const lovData = await lovResponse.json();

        if (!lovData.data?.common_lov_t || lovData.data.common_lov_t.length === 0) {
          throw new Error(`Step 6 Failed: Invalid attachment type: ${config.attachment_type}`);
        }

        const attachment_type_id = lovData.data.common_lov_t[0].lov_id;
        console.log(`[File Upload] Step 6 - Attachment type ID: ${attachment_type_id}`);

        // Step 7: Build object for insertion
        setCurrentStep(7);
        setStepMessage("Building insertion object...");
        setProgress(75);

        const insertObject = {
          ref_id: config.ref_id,
          ref_table: config.ref_table,
          attach_bkt: s3_bucket,
          attach_path: s3_path,
          attach_url: s3_url,
          attachment_type_id,
          added_by: config.user_id,
        };

        // Validate all required data before insertion
        if (!insertObject.ref_id || !insertObject.ref_table || !insertObject.attachment_type_id || 
            !insertObject.attach_bkt || !insertObject.attach_path || !insertObject.attach_url) {
          throw new Error("Step 7 Failed: Missing required data for attachment insertion");
        }

        console.log(`[File Upload] Step 7 - Insertion object built`);

        // Step 8: Run insert mutation
        setCurrentStep(8);
        setStepMessage("Inserting attachment record...");
        setProgress(90);

        const insertMutation = `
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
        `;

        const insertResponse = await fetch("/api/graphql", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: insertMutation,
            variables: { object: insertObject },
          }),
        });

        if (!insertResponse.ok) {
          throw new Error("Step 8 Failed: Failed to insert attachment record into database");
        }

        const insertData = await insertResponse.json();

        if (insertData.errors) {
          throw new Error(`Step 8 Failed: GraphQL Error - ${JSON.stringify(insertData.errors)}`);
        }

        if (!insertData.data?.action?.returning || insertData.data.action.returning.length === 0) {
          throw new Error("Step 8 Failed: Failed to insert attachment record");
        }

        const attachmentRecord = insertData.data.action.returning[0];

        console.log(`[File Upload] Step 8 - Attachment inserted: ${attachmentRecord.attachment_id}`);

        setProgress(100);
        setCurrentStep(8);
        setStepMessage("Upload complete!");

        return {
          success: true,
          attachment_id: attachmentRecord.attachment_id,
          bucket: s3_bucket,
          path: s3_path,
          file_name: finalFileName,
          url: s3_url,
        };
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : "Unknown error occurred";
        setError(errorMessage);
        setProgress(0);
        setCurrentStep(0);
        setStepMessage("");

        return {
          success: false,
          error: errorMessage,
        };
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return {
    upload,
    loading,
    error,
    progress,
    currentStep,
    stepMessage,
  };
};
