export default {
	payload:{},
	ins_record : {},
async populateData(){
	if(!appsmith.URL.queryParams.gst_reg_id){
		return
	}
	GSTN.setSelectedOption(Number(appsmith.URL.queryParams.gst_reg_id))
	Bill_Type.setSelectedOption(appsmith.URL.queryParams.bill_type)
},

async processAndInsertFiles() {
  try {

    await full_doc_validation.run();
    const chck_doc = full_doc_validation.data.data.inv_processing_inv_group_t
    if (chck_doc.length > 0) {
      showAlert(
        `Permission Denied! ${client.selectedOptionLabel} of ${Month.selectedOptionValue} already has full documents uploaded.`,
        "warning"
      );
      return;
    }
  
const isMissing =
  !client?.selectedOptionValue ||
  !Month?.selectedOptionValue ||
  !Bill_Type?.selectedOptionLabel ||
  !GSTN?.selectedOptionValue ||
  split_pages?.selectedOptionValue == null ||
  split_pages?.selectedOptionValue === "" ||
  !invoice_file?.files?.length ||
  (full_doc.isSwitchedOn ? !expected_docs.text : false);

if (isMissing) {
  showAlert("All fields are required!", "error");
  return;
}

if (
    split_pages?.selectedOptionValue > 0 &&
    invoice_file?.files?.length > 1
) {
    showAlert("Only one file can be uploaded when split mode is enabled.", "error");
    return;
}
  
    const sanitizedFiles = invoice_file.files.map(file => ({
      ...file,
      name: file.name.replace(/[^a-zA-Z0-9._-]/g, ""),
      meta: {
        ...file.meta,
        name: file.meta.name.replace(/[^a-zA-Z0-9._-]/g, "")
      }
    }));

    let recordsToInsert = [];
    let skippedFiles = [];

   		const batchHashSet = new Set();
    for (const file of sanitizedFiles) {

      
      if (file.name.endsWith(".pdf") && split_pages.selectedOptionValue === "") {
        showAlert(`Split pages required for PDF: ${file.name}`, "error");
        continue;
      }

      
      await hash.run({ file: file.data });

      if (hash.data?.errors) {
        showAlert(`Duplicate check failed for ${file.name}`, "error");
        continue;
      }

      if (!hash.data.status) {
        skippedFiles.push(file.name);
        continue;
      }

			const currentHash = hash.data.sha256_hash;

if (batchHashSet.has(currentHash)) {
  skippedFiles.push(file.name);
  continue;
}

    batchHashSet.add(currentHash);
			const group = gst_clnt_lst.data.data.party_client_t.find(item => item.client_id == client.selectedOptionValue).group_id;
      const basePath = `${group}/${client.selectedOptionValue}/${Month.selectedOptionValue}/${Bill_Type.selectedOptionLabel}/${file.name}`;

      // const uploadResponse = 
						await up_attachment.run({
        files: file,
        path: basePath
      });

      if (!up_attachment?.data?.url) {
        showAlert(`Upload failed for ${file.name}`, "error");
        continue;
      }

      /* Parse URL safely */
      const url = up_attachment.data.url;
      
if (!url) {
  showAlert(`Upload failed for ${file.name}`, "error");
  continue;
}

const withoutProtocol = url.split("://")[1];
const pathParts = withoutProtocol.split("/").slice(1);

const fileDetails = {
  bucket: pathParts[0],
  path: pathParts.slice(1, -1).join("/"),
  fileName: pathParts[pathParts.length - 1],
  doc_url: url
};


      /* Prepare DB Record */
      let record = {
        client_id: client.selectedOptionValue,
        gst_bill: Bill_Type.selectedOptionLabel,
        period: Month.selectedOptionValue,
        gstn_reg_id: GSTN.selectedOptionValue,
        // full_doc_up: full_doc.isSwitchedOn,
        doc_name: fileDetails.fileName,
        doc_path: `${fileDetails.path}/${fileDetails.fileName}`,
        doc_bucket: fileDetails.bucket,
        doc_url: fileDetails.doc_url,
        doc_hash: hash.data.sha256_hash,
				cancelled_bill_flag:cancel_bill.isSwitchedOn,
        created_by: appsmith.store.user_id || null,
        last_updated_by: appsmith.store.user_id || null,
				instant_processing:false
      };

      if (file.name.endsWith(".pdf")) {
        record.inv_split_count = split_pages.selectedOptionValue;
      }

      recordsToInsert.push(record);
    }
		 if (skippedFiles.length) {
      showAlert(
        `Upload completed. Skipped duplicate files: ${skippedFiles.join(", ")}`,
        "warning"
      );
    }

    if (!recordsToInsert.length) {
      showAlert("Nothing to Insert.", "warning");
			this.resetStoreValue();
      return;
    }
		console.log(recordsToInsert);
	
    /* ---------------- Step 6: Excel Processing ---------------- */
    // for (const doc of insertedDocs) {
      // if (!doc.doc_name.endsWith(".pdf")) {
        // await excel_process.run({ doc_id: doc.doc_id });
      // }
    // }
			if (full_doc.isSwitchedOn) {
				this.ins_record = recordsToInsert
				await this.popup('Do You Want To Upload Full Documents And Close The Task ?','T')
				return
						// let requestBody1 = {
							// object: {
								// user_id: appsmith.store.user_id,
								// obj_name: "inv_processing.complete_gst_group",
								// request: {
									// client_id:client.selectedOptionValue,
									// bill_type:Bill_Type.selectedOptionValue,
									// gstn_reg_id:GSTN.selectedOptionValue,
									// period:Month.selectedOptionValue,
									// expected_docs : expected_docs.text
								// }
							// }
						// };
// 
						// await call_fn.run(requestBody1);
// 
						// if (call_fn.data.data.action.returning[0].response.status=='error') {
							// showAlert(call_fn.data.data.action.returning[0].response.message+". Please Contact IT Team.", "error");
							// return;
						// }
					
					}
	
			await Invoiceup_ins.run({ objects: recordsToInsert });

		if(Invoiceup_ins.data.errors){
			showAlert("Invoice Document uploadation Failed","error");
			return
		}

      showAlert("All files uploaded successfully!", "success");

    this.resetStoreValue();

  } catch (error) {
    showAlert(`Error: ${error.message}`, "error");
  }
},

async fulldoc(){
	if (
	!this.ins_record ||
	typeof this.ins_record !== "object" ||
	Object.keys(this.ins_record).length === 0
) {
	showAlert("Invoices Data Not Available Try Again Or Contact To IT Team ", "error");
	return;
}

	let requestBody1 = {
							object: {
								user_id: appsmith.store.user_id,
								obj_name: "inv_processing.complete_gst_group",
								request: {
									client_id:client.selectedOptionValue,
									bill_type:Bill_Type.selectedOptionValue,
									gstn_reg_id:GSTN.selectedOptionValue,
									period:Month.selectedOptionValue,
									expected_docs : expected_docs.text
								}
							}
						};

						await call_fn.run(requestBody1);

						if (call_fn.data.data.action.returning[0].response.status=='error') {
							showAlert(call_fn.data.data.action.returning[0].response.message+". Please Contact IT Team.", "error");
							return;
						}
				this.payload = requestBody1.object.request
				await Invoiceup_ins.run({ objects: this.ins_record });

		if(Invoiceup_ins.data.errors){
			showAlert("Invoice Document uploadation Failed","error");
			return
		}

      showAlert("All files uploaded successfully!", "success");
			  this.resetStoreValue();
},
	
	async fetch_upload () {
		if (
			client.selectedOptionValue !== '' || 
			Month.selectedOptionValue !== '' 
		) {
			let where = {
				where: {
					_and: [
						client.selectedOptionValue ? { client_id: { _eq: client.selectedOptionValue } } : null,
						Month.selectedOptionValue ? { period: { _eq: Month.selectedOptionValue } } : null,
						Bill_Type.selectedOptionValue ? { gst_bill: { _eq: Bill_Type.selectedOptionValue } } : null,
						GSTN.selectedOptionValue ? { gstn_reg_id: { _eq: GSTN.selectedOptionValue } } : null
					].filter(Boolean)
				}
			};

			console.log(where);
			// await fetch_group_t.run(where)
			await fetch_up_invoices.run(where) 
			const up_inv = fetch_up_invoices.data?.data?.inv_processing_inv_up_doc_t || [];

			if (up_inv.length > 0) {
				const flat_up_inv = up_inv.map(item => ({
					client_id:item.client_id,
					trade_name: item.client_t?.trade_name,
					gst_bill:item.gst_bill,
					period: item.period,
					gstn:item.gstn_reg_id,
					processed: item.processed

				}));
				srh_rslt.setData([]);
				srh_rslt.setVisibility(false);
				srh_rslt1.setData(flat_up_inv);
				srh_rslt1.setVisibility(true);
			}
			else{
				showAlert("No File Found","error");
				srh_rslt1.setData([]);
				srh_rslt1.setVisibility(false);
				srh_rslt.setData([]);
				srh_rslt.setVisibility(false);
			}
			
		} else {
			showAlert('Please select either Client or Period', 'error');
		}
	},

	async fetch_files(mode) {
  const isF = mode === "F";

  const data = isF ? srh_rslt.triggeredRow : srh_rslt1.selectedRow;
  if(srh_rslt.triggeredRowIndex == -1 && srh_rslt1.selectedRowIndex == -1){
		showAlert()
	}
  let where = {
    period: { _eq: data.period }
  };

  if (isF) {
    where.gstn_reg_id = { _eq: data.gstn_reg_id };
		where.gst_bill = { _eq: data.bill_type }
  } else {
    where.client_id = { _eq: data.client_id };
    where.processed = { _eq: data.processed };
		where.gst_bill = { _eq: data.gst_bill }
  }

  await up_files.run({ where });

  showModal(Modal2.name);
},

	resetStoreValue() {

    if(full_doc.isSwitchedOn){
		resetWidget("Group", true)
		resetWidget("client", true);
		resetWidget("full_doc",true);
		}		
    resetWidget("Bill_Type", true);
		resetWidget("Month", true);
		resetWidget("invoice_file", true);
	},
	
	async fetch_inv_group() {
		if (
			GSTN.selectedOptionValue !== '' || 
			Month.selectedOptionValue !== '' 
		) {
			let where = {
				where: {
					_and: [
						Month.selectedOptionValue ? { period: { _eq: Month.selectedOptionValue } } : null,
						Bill_Type.selectedOptionValue ? { bill_type: { _eq: Bill_Type.selectedOptionValue } } : null,
						GSTN.selectedOptionValue ? { gstn_reg_id: { _eq: GSTN.selectedOptionValue } } : null
					].filter(Boolean)
				}
			};

			console.log(where);
			await fetch_group_t.run(where)
			const up_inv = fetch_group_t.data?.data?.inv_processing_inv_group_t || [];

			if (up_inv.length > 0) {
		
				srh_rslt1.setData([]);
				srh_rslt1.setVisibility(false);
				srh_rslt.setData(up_inv);
				srh_rslt.setVisibility(true);
				
			}
			else{
				showAlert("Full Documents of this Period Not Available.","error");
				srh_rslt.setData([]);
				srh_rslt.setVisibility(false);
				srh_rslt1.setData([]);
				srh_rslt1.setVisibility(false);
			}			
		} else {
			showAlert('Please select either GST or Period', 'error');
		}
	},
	async saveDocCount(){
		let data = srh_rslt.updatedRow
		if(!data.expected_docs || data.expected_docs <= 0){
			showAlert('Please Update the Postive Value',"error");
			return
		}
			let requestBody1 = {
							object: {
								user_id: appsmith.store.user_id,
								obj_name: "inv_processing.complete_gst_group",
								request: {
									client_id:data['Client Name'],
									bill_type:data.bill_type,
									gstn_reg_id:data.gstn_reg_id,
									period:data.period,
									expected_docs : data.expected_docs
								}
							}
						};

						await call_fn.run(requestBody1);

						if (call_fn.data.data.action.returning[0].response.status=='error') {
							showAlert(call_fn.data.data.action.returning[0].response.message+". Please Contact IT Team.", "error");
							return;
						}
				  this.payload = requestBody1.object.request
		  		// await this.tasksync('AT');
		// await this.popup('Do You Want To Update & Close The Task ?','T',requestBody1.object.request)
		await this.fetch_inv_group()
		showAlert("Updated Successfully","success");
					},
	async saveButton(){
		let row = srh_rslt.updatedRow
		if(row.state === 'count_not_match'){
			// await this.saveDocCount();
			await this.popup('Do You Want To Update Invoice Count and Close The Task ?','DocCount')
			return
		}
		if(row.hsn_flag === false && row.state === 'verified'){
		 await	fetch_assign.run({client_id : row['Client Name']})
			if(fetch_assign.data.errors){
				showAlert('Fetch Client Assign Accountant Failed . Contact IT Team','error');
				return
			}
			let emp_data = fetch_assign.data.data.task_client_assignment_t
			if(!emp_data.length){
				showAlert('Client Not Assign To Accountant. Contact IT Team','error');
				srh_rslt.setData(fetch_group_t.data.data.inv_processing_inv_group_t)
				return
			}
			let emp_id = session_validation.data.data.action.returning[0].response.emp_id;
			let emp_role = session_validation.data.data.action.returning[0].response.role;
			let employee_id = emp_data[0].employee_t.employee_id;
			if (
					!(emp_id === 1 || emp_role === 'Developer' || employee_id === emp_id)
			) {
					showAlert(
							`Permission Denied! Contact to ${emp_data[0].employee_t.first_name} for update HSN Flag of this Client`,
							'warning'
					);
				
					await srh_rslt.setData(fetch_group_t.data.data.inv_processing_inv_group_t);
					return;
			}
			await this.popup('HSN flag cannot be re-enabled once turned off. Continue?', 'H');
		}
	},
	async saveSplit(){
		let data = Table1.updatedRow
		let info = (srh_rslt1.selectedRow && Object.keys(srh_rslt1.selectedRow).length > 0)
    ? srh_rslt1.selectedRow
    : srh_rslt.triggeredRow;
	let requestBody1 = {
							object: {
								user_id: appsmith.store.user_id,
								obj_name: "inv_processing.complete_gst_group",
								request: {
									client_id:info.client_id || info['Client Name'],
									bill_type:info.gst_bill || info.bill_type,
									gstn_reg_id:info.gstn || info.gstn_reg_id,
									period:info.period,
									doc_id : data.doc_id,
									inv_split_count : data.inv_split_count
								}
							}
						};

						await call_fn.run(requestBody1);

						if (call_fn.data.data.action.returning[0].response.status=='error') {
							showAlert(call_fn.data.data.action.returning[0].response.message+". Please Contact IT Team.", "error");
							return;
						}
		  this.payload = requestBody1.object.request
		 // await this.tasksync('AT');
		// await this.popup('Do You Want To Update & Close The Task ?','T',requestBody1.object.request)
	if (srh_rslt1.selectedRow) {
  await this.fetch_files();
} else if (srh_rslt.triggeredRow) {
  await this.fetch_files('F');
}
		resetWidget('Modal2')
		showModal(Modal2.name)
		
		showAlert("Updated Successfully","success");
		
	},
	
	async popup(text,modeid){
		await resetWidget('TextModal')
		// this.payload = payload
		text_box.setText(text);
		mode_id.setText(modeid);
		showModal(TextModal.name)
	},
async	popYes(){
	if(mode_id.text == 'T' || mode_id.text === 'DocCount' || mode_id.text === 'Split'){
	closeModal(TextModal.name);
	resetWidget('TaskModal')
	showModal(TaskModal.name);	
	return
	}
	if(mode_id.text == 'H'){
		closeModal(TextModal.name);
		let row = srh_rslt.updatedRow 
		if(!row.id){
			showAlert("Please retry to Update the HSN Flag.","error");
			return
		}
		const now = new Date();
const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
	.toISOString()
	.slice(0, 19)
	.replace('T', ' ');
		await updt_group_t.run({_eq:row.id,_set:{hsn_flag : row.hsn_flag,
						last_updated_by : appsmith.store.user_id,
						last_updated_date : local}})
	 				if (updt_group_t.data.errors){
						showAlert('HSN Flag Updation Failed','error');
						return
					}
		await this.fetch_inv_group();
		showAlert("HSN Flag Updated Successfully.","success");		
	}	 	
	},
async popNo(){
	if(mode_id.text === 'Split'){
		await this.saveSplit();

	}
	if(mode_id.text === 'DocCount'){
		await this.saveDocCount();

	}
	if(mode_id.text === 'T'){
		await this.fulldoc();

	}
	closeModal(TextModal.name)
	closeModal(TaskModal.name)
},	
async tasksync() {
	const desc = (task_desc.text || "").trim();
	let sub = (task_sub.text || "").trim();
	let time = time_spent.text;
  // if(m=='AT'){
		// sub = 'Task Update';
		// time = 3;
	// }
	console.log(time)
	if (!desc && !sub) {
		showAlert("Enter Task Description or Task Subject", "warning");
		return;
	}
	if ( isNaN(time) || time < -1) {
		showAlert("Enter valid Time Spent", "warning");
		return;
	}
	  if(mode_id.text === 'DocCount'){
			await this.saveDocCount();
		}
		if(mode_id.text === 'Split'){
		await	this.saveSplit();
		}
		if(mode_id.text === 'T'){
			await this.fulldoc();
		}
	if (
	!this.payload ||
	typeof this.payload !== "object" ||
	Object.keys(this.payload).length === 0
) {
	showAlert("Invalid payload data", "error");
	return;
}
	
	const requestBody1 = {
		object: {
			user_id: appsmith.store.user_id,
			obj_name: "task.complete_gst_task",
			request: {
				...this.payload,
				u_sub: sub || null,
				u_desc: desc || null,
				time_spent: Number(time) || 0
			}
		}
	};
	await call_fn.run(requestBody1);
	let api_res = call_fn.data.data.action.returning[0].response
	if (api_res.status === "error") {
		showAlert(api_res?.message || "Task completion failed", "error");
		return;
	}

	showAlert("Task Closed successfully", "success");
	closeModal(TaskModal.name)
}

};
