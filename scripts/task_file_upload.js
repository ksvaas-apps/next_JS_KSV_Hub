export default {
  async up_file(id, table) {
    try {
      // Ensure attachments is defined and contains files
      if (!attachments?.tableData || attachments.tableData.length === 0) {
        throw new Error("No file selected. Please select a file to upload.");
      }

      // Process each attachment
      for (const file of attachments.tableData) {
        const typ_id = file.Doc_Type;
        const cleanName = file.Doc_Data.name.replace(/[^a-zA-Z0-9.-]/g, "");
        const s3_in_path = `${id}/${cleanName}`;
        const s3_doc = file.Doc_Data;

        // Upload the attachment
        await up_attachment.run({ path: s3_in_path, file: s3_doc });

        // Ensure signed URL is available
        const signedUrl = up_attachment.data?.signedUrl;
        if (!signedUrl) {
          throw new Error("Failed to retrieve the signed URL.");
        }

        // Extract URL details
        const url = signedUrl.split("?")[0];
        const s3_bucket = url.split("/")[3];
        const s3_path = url.split(`${s3_bucket}/`)[1];

        // Insert attachment details
        await AttachmentIns.run({
          object: {
            ref_id: id,
            ref_table: table,
            attach_bkt: s3_bucket,
            attach_path: s3_path,
            attach_url: url,
            attachment_type_id: typ_id,
            added_by: appsmith.store.userid || null
          }
        });
      }
    } catch (error) {
      return { error: error.message };
    }
  }
};
