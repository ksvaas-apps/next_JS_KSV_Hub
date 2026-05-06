export default {
  addAttachmentsToTable() {
    // Get existing table data
    let currentData = attachments.tableData || [];

    // Loop through selected files and add to table
    let newRows = documents.files.map(file => ({
      Doc_Type: att_type.selectedOptionValue, // Matches "Doc Type"
      Doc_Desc: att_desc.text, // Matches "Doc Desc"
      Doc_Name: file.name, // Matches "Doc Name"
      Doc_Data: file, // Matches "Doc File" (Storing raw file object)
    }));

    // Update the Table Widget with new data
    attachments.setData([...currentData, ...newRows]);
		resetWidget("att_type",true);
		resetWidget("att_desc",true);
		resetWidget("documents",true)
  },
	// test(){
		// attachments.tableData
	// },

  async showFile(bkt,path) {
    
		await read_file.run({bkt:bkt,path:path})
		let url = read_file.data[0].signedUrl
		// Remove query parameters
 		 let cleanUrl = url.split('?')[0];

  // Extract file extension
 		 let extension = cleanUrl.split('.').pop().toLowerCase();

    const imageExtensions = ["jpg", "jpeg", "png", "gif"];
    const docExtensions = ["pdf", "doc", "docx", "xls", "xlsx"];

    if (imageExtensions.includes(extension)) {
      img_viewer_ct.setVisibility(true);
      doc_viewer_ct.setVisibility(false); 
      img_wid.setImage(url);
			DocViw.setURL('');
    } 
    else if (docExtensions.includes(extension)) {
      img_viewer_ct.setVisibility(false);
      doc_viewer_ct.setVisibility(true);
			img_wid.setImage('');
      DocViw.setURL(url);
    } 
    else {
      img_viewer_ct.setVisibility(false);
      doc_viewer_ct.setVisibility(false);
      showAlert("Unsupported file type it will be downloaded or opened in New Window!", "warning");
			navigateTo(url,'NEW_WINDOW');
    }
  }
}