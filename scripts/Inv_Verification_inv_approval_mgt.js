export default {
	// newrow : [],
	async fetch_inv_records() {

		if (!client.selectedOptionValue) {
			showAlert("Please Select Client", 'error');
			return;
		}

		if (RadioGroup1.selectedOptionValue === 'D' && !GSTN.selectedOptionValue) {
			showAlert("Please Select GSTN", 'error');
			return;
		}

		let where = {
			inv_up_doc_t: {}
		};
   let where1 = {
		 _and:{}
	 }; 
		where.inv_up_doc_t.client_id = {
			_eq: Number(client.selectedOptionValue)
		};

		if (Bill_Type.selectedOptionValue) {
			where1._and.bill_type = 	where.inv_up_doc_t.gst_bill = {
				_eq: Bill_Type.selectedOptionValue
			};
		
		}

		if (GSTN.selectedOptionValue) {
		where1._and.gstn_reg_id = 	where.inv_up_doc_t.gstn_reg_id = {
				_eq: GSTN.selectedOptionValue
			};
		}

		if (Month.selectedOptionValue) {
			where1._and.period = 	where.inv_up_doc_t.period = {
				_eq: Month.selectedOptionValue
			};
		}

		if (processed.selectedOptionValue) {

			switch (processed.selectedOptionValue) {

				case 'NP':
					where.is_first_processed = { _eq: false };
					break;

				case 'V':
					where._and = [
						{ is_first_processed: { _eq: true } },
						{ is_processed: { _eq: false } }
					];
					break;

				case 'P':
					where._not = {
						is_processed: { _neq: true }
					};
					break;
			}
		}

		console.log("FINAL WHERE:", JSON.stringify(where, null, 2));

		const res = await inv_lst.run({where : where , where1 : where1 });

		const data = res?.data?.inv_processing_invoice_t || [];
		hsn_flag.setValue(res?.data?.inv_processing_inv_group_t[0]?.hsn_flag)
		if (data.length > 0) {

			if (RadioGroup1.selectedOptionValue === 'V') {
				verify_ct.setVisibility(true);
				download_ct.setVisibility(false);
				Form1.setVisibility(false);
			}

			if (RadioGroup1.selectedOptionValue === 'D') {
				verify_ct.setVisibility(false);
				download_ct.setVisibility(true);
				Form1.setVisibility(false);
			}
		}

		// return where;
	},



	async LoadToApprove()
	{
		if(multiple_approve.isSwitchedOn){
			return
		}
		if(!inv_details.selectedRows.length){
			showAlert("Please Select the Invoice.","warning")
			return
		}
		if(inv_details.selectedRows.length>1){
			let index=inv_details.selectedRowIndices[0]
			inv_details.setSelectedRowIndices([index])
		}
		if(!emp_id.text){
			showAlert("Please Contact the Audit Manager or IT Team to Assign Employee for Validate the Invoice.","error")
			return
		}
		let data = inv_details.selectedRow;
		let emp_no = session_validation.data.data.action.returning[0].response.emp_id
		let emp_role = session_validation.data.data.action.returning[0].response.role
		if(processed.selectedOptionValue!="NP" && (Number(emp_id.text)!=emp_no && emp_no != 1 && emp_role != 'Developer')){
			approveCl.setDisabled(true)
			approveNxt.setDisabled(true)
			showAlert("Permission Denied To Validate the Invoice","error");
		}
		await read_inv.run({fn:data.file_name});
		invoice_type.setSelectedOption(data.invoice_type?data.invoice_type : "");
		Seller_Name.setValue(data.supplier_name_extracted?data.supplier_name_extracted:"");
		Seller_gst_entered.setValue(data.supplier_gstin_entered?data.supplier_gstin_entered:"");
		Seller_gst.setValue(data.supplier_gstin_extracted?data.supplier_gstin_extracted:"");
		Buyer_Name.setValue(data.buyer_name_extracted?data.buyer_name_extracted:"");
		Buyer_gst.setValue(data.buyer_gstin_extracted?data.buyer_gstin_extracted:"");
		seller_state.setSelectedOption(data.supplier_pos_code?data.supplier_pos_code : "")
		Buyer_gstEntered.setValue(data.buyer_gstin_entered?data.buyer_gstin_entered:"");
		buyer_state.setSelectedOption(data.buyer_pos_code?data.buyer_pos_code:"")
		Seller_Address.setValue(data.supplier_address?data.supplier_address:"");
		Buyer_Address.setValue(data.buyer_address?data.buyer_address:"");
		error.setText(`Validation Result: ${data.errors}`);
		Invoice_No.setValue(data.invoice_no?data.invoice_no:"");
		Invoice_dt.setValue(data.invoice_date?data.invoice_date:"");
		Invoice_total.setValue(data.total_value?data.total_value:"");
		Invoice_type.setValue(data.bill_type?data.bill_type:"");
		Ref_inv_No.setValue(data.ref_invoice_no?data.ref_invoice_no:"");
		Ref_Invoice_dt.setValue(data.ref_invoice_date?data.ref_invoice_date:"");
			if(Bill_Type.selectedOptionValue === 'Sales'){
			Seller_gst.setVisibility(false)
			Buyer_gstEntered.setVisibility(false)
			Seller_gst_entered.setDisabled(true)
			Seller_gst_entered.setVisibility(true)
			Buyer_gst.setVisibility(true)
			Buyer_gstEntered.setDisabled(false)
			seller_state.setDisabled(true)
			buyer_state.setDisabled(false)
			buyer_gst_btn.setVisibility(true)
			seller_gst_btn.setVisibility(false)
		}else{
			Seller_gst_entered.setVisibility(false)
			Buyer_gst.setVisibility(false)
			Buyer_gstEntered.setDisabled(true)
			Seller_gst.setVisibility(true)
			Buyer_gstEntered.setVisibility(true)
			Seller_gst_entered.setDisabled(false)
			seller_state.setDisabled(false)
			buyer_state.setDisabled(true)
			buyer_gst_btn.setVisibility(false)
			seller_gst_btn.setVisibility(true)
		}
		DocumentViewer2.setVisibility(true);
		DocumentViewer2.setURL(read_inv.data[0].signedUrl)
		inv_line_mgt.initTable();
		Invoice_id.setValue(data.invoice_id);
		verify_ct.setVisibility(false)
		Form1.setVisibility(true);
	},

	async approvetoDB(mode) {
		const org_data = inv_details.selectedRow;
		const isEmpty = (val) => val === null || val === undefined || val === "";
		const invoiceNoVal = Invoice_No.text;
		const invoiceDateVal = Invoice_dt.selectedDate;
		const invoiceTotalVal = Invoice_total.text;
		const invoiceTypeVal = invoice_type.selectedOptionValue;
		const buyerState = buyer_state.selectedOptionValue;
		
		const sellerState = seller_state.selectedOptionValue;
		if (
			isEmpty(invoiceNoVal) ||
			isEmpty(invoiceDateVal) ||
			isEmpty(invoiceTotalVal) ||
			isEmpty(invoiceTypeVal) ||
			isEmpty(buyerState) ||
			isEmpty(sellerState)
		) {
			showAlert("Invoice No, Invoice Date, Invoice Total, Invoice Type, Buyer State and Seller State cannot be null", "error");
			return;
		}
		
		if(Bill_Type.selectedOptionValue == 'Sales' && Buyer_gst.text){
			let check = helper.isValidGSTIN(Buyer_gst.text);
			if(!check){
				showAlert('Buyer GST No. is not in the valid format or Invalid State Code.','error');
				return
			}
		}
		else if(Bill_Type.selectedOptionValue === 'Purchase' && Seller_gst.text){
			let check = helper.isValidGSTIN(Seller_gst.text);
			if(!check){
				showAlert('Seller GST No. is not in the valid format or Invalid State Code.','error');
				return
			}
		}
		let allItems = [...invoice_details.tableData];
let updates = invoice_details.updatedRows || [];

if (updates.length > 0) {
  updates.forEach(u => {
    let index = allItems.findIndex(
      item => item.item_id === u.item_id
    );

    if (index !== -1) {
      allItems[index] = {
        ...allItems[index],
        ...u.allFields
      };
    }
  });
}

let invalidHSNItems = allItems.filter(
  item => !item.hsn_code || item.hsn_code.trim() === ""
);

if (invalidHSNItems.length > 0) {
let isAllowed = await helper.hsnCheckFlag();

if (!isAllowed) {
  return;  // stop execution
}
  
}
		let changes = {};
		if(invoice_type.selectedOptionValue !== org_data.invoice_type) {
			changes.invoice_type = invoice_type.selectedOptionValue;
		} 
		if ((Seller_Name.text || null) !== (org_data.supplier_name_extracted || null)) {
			changes.supplier_name_extracted = Seller_Name.text;
		} 

		if((Seller_gst_entered.text?.trim() ||null) !== (org_data.supplier_gstin_entered || null)){
			changes.supplier_gstin_entered = Seller_gst_entered.text?.tim() || null;

		}

		if ((Seller_gst.text?.trim() || null) !== (org_data.supplier_gstin_extracted || null)) {
			changes.supplier_gstin_extracted = Seller_gst.text?.trim() || null;
		}

		if ((Buyer_Name.text || null) !== (org_data.buyer_name_extracted || null)) {
			changes.buyer_name_extracted = Buyer_Name.text;
		}

		// if ((Buyer_gst.text || null) !== (org_data.buyer_gstin_extracted || null)) {
			// changes.buyer_gstin_extracted = Buyer_gst.text?.trim()==''?null:Buyer_gst.text.trim();
		// }
		if ((Buyer_gstEntered.text?.trim() || null) !== (org_data.buyer_gstin_entered ?? null)) {
			changes.buyer_gstin_entered = Buyer_gstEntered.text?.trim() || null;
		}
		if ((Buyer_gst.text?.trim() || null) !== (org_data.buyer_gstin_extracted ?? null)) {
    changes.buyer_gstin_extracted = Buyer_gst.text?.trim() || null;
}

		if ((Invoice_No.text || null) !== (org_data.invoice_no || null)) {
			changes.invoice_no = Invoice_No.text;
		}

		if ((Seller_Address.text || null) !== (org_data.supplier_address || null)) {
			changes.supplier_address = Seller_Address.text;
		}  
		if ((Buyer_Address.text || null) !== (org_data.buyer_address || null)) {
			changes.buyer_address = Buyer_Address.text;
		}  
    if((buyer_state.selectedOptionValue || null)!== (org_data.buyer_pos_code || null)){
			changes.buyer_pos_code = buyer_state.selectedOptionValue
		}
		
		if((seller_state.selectedOptionValue || null)!== (org_data.supplier_pos_code || null)){
			changes.supplier_pos_code = seller_state.selectedOptionValue
		}
		const orgInvoiceDate = org_data.invoice_date
		? moment(org_data.invoice_date).format("YYYY-MM-DD")
		: null;
		const widgetInvoiceDate = Invoice_dt.selectedDate
		? moment(Invoice_dt.selectedDate).format("YYYY-MM-DD")
		: null;
		if (widgetInvoiceDate !== orgInvoiceDate) {
			changes.invoice_date = widgetInvoiceDate;
		}

		if ((Invoice_total.text || null) !== (org_data.total_value || null)) {
			changes.total_value = Invoice_total.text;
		}

		if ((Invoice_type.text || null) !== (org_data.bill_type || null)) {
			changes.bill_type = Invoice_type.text;
		}

		if ((Ref_inv_No.text || null) !== (org_data.ref_invoice_no || null)) {
			changes.ref_invoice_no = Ref_inv_No.text;
		}

		const orgRefInvoiceDate = org_data.ref_invoice_date
		? moment(org_data.ref_invoice_date).format("YYYY-MM-DD")
		: null;
		const widgetRefInvoiceDate = Ref_Invoice_dt.selectedDate
		? moment(Ref_Invoice_dt.selectedDate).format("YYYY-MM-DD")
		: null;

		if (widgetRefInvoiceDate !== orgRefInvoiceDate) {
			changes.ref_invoice_date = widgetRefInvoiceDate;
		}

		changes.invoice_id = org_data.invoice_id;

		// if (invoice_details?.updatedRows?.length>0){
		// changes.invoice_lines = invoice_details.updatedRows.map(obj => ({
		// item_id: obj.item_id,
		// updatedFields: obj.updatedFields
		// }))};
		const newInvLine = [];
		const updatedInvoiceIds = [];
		if (invoice_details?.updatedRows?.length > 0) {
			invoice_details.updatedRows.forEach(obj => {
				if (obj.item_id == null) {
					newInvLine.push(obj.allFields);
					updatedInvoiceIds.push(obj.allFields.sno_in_invoice);
				} else {
					if (!changes.invoice_lines) changes.invoice_lines = [];
					changes.invoice_lines.push({
						item_id: obj.item_id,
						updatedFields: obj.updatedFields
					});
				}
			});

		}
		invoice_details.tableData.forEach(row => {
			if (!updatedInvoiceIds.includes(row.sno_in_invoice) && row.item_id == null) {
				newInvLine.push(row);
			}
		});

		console.log("New Object",newInvLine);
		changes.newInvLine = newInvLine;
		if(processed.selectedOptionValue=="NP"){
			changes.is_first_processed = true
			changes.is_first_process_by = appsmith.store.user_id
		}else{
			if(Object.keys(changes).length > 2){
				changes.change = true
			};
			changes.is_processed = true
		}

		console.log("Updates Object",changes);
		// return
		
		await call_fn.run({
			object: {
				"user_id": appsmith.store.user_id,
				"obj_name":"inv_processing.approve_invoices",
				"request": changes}})
		showAlert(call_fn.data.data.action.returning[0].response.msg,'success')

		if (call_fn.data.data.action.returning.length>0)
		{
			await this.close();
			if(mode==='C'){
				Form1.setVisibility(false);
				download_ct.setVisibility(false);
				await resetWidget('inv_details',true)
				await this.fetch_inv_records();
				if (!inv_details.tableData.length){
					console.log(mode);
					mode_id.setText('T')
						await helper.popupYes();
					// await helper.popup('All Invoices are Verified Do you want to close a task ?','T')
					// await helper.tasksync();
				}
				inv_details.setSelectedRowIndices([])
				verify_ct.setVisibility(true);
				return
			}
			if(mode==='N'){
				let nxt_row = inv_details.selectedRowIndices[0]+1
				let tot_rec = inv_details.tableData.length
				if (nxt_row<tot_rec )
				{await inv_details.setSelectedRowIndices([nxt_row]);
				 await this.LoadToApprove()
				 showAlert('The next Row is loaded for Verification','success')}
				else {
					showAlert('You have successfully Processed all the records','info')
					Form1.setVisibility(false);
					download_ct.setVisibility(false);

					await resetWidget('inv_details',true)
					await this.fetch_inv_records()
					if (!inv_details.tableData.length){
						console.log("Prakhar")
						// await helper.popup('All Invoices are Verified Do you want to close a task ?','T')
						mode_id.setText('T')
						await helper.popupYes();
						// await helper.tasksync();
					}
					inv_details.setSelectedRowIndices([])
					verify_ct.setVisibility(true);

				}
			}
		}
		// return changes;
	},
async	addRow() {
		if (!invoice_details.newRow) return;

		const object = { ...invoice_details.newRow };
		const length = inv_details.selectedRow.invoice_item_ts.length;
		const invoiceId = inv_details.selectedRow.invoice_id;

		object.invoice_id = invoiceId;
		object.sno_in_invoice = length + 1;

		const requiredFields = [
			"description",
			// "hsn_code",
			"quantity",
			"rate",
			"tax_rate",
			"taxable_value"
		];
		let isAllowed = await helper.hsnCheckFlag();

		if (!isAllowed) {
 			requiredFields.push('hsn_code') 
		}
		// if(hsn_flag.isSwitchedOn){
			// 
		// }
		const missingFields = requiredFields.filter(
			key =>
			!(key in object) ||
			object[key] === null ||
			object[key] === undefined ||
			object[key] === ""
		);

		if (missingFields.length > 0) {
			showAlert(`Please fill in the following fields: ${missingFields.join(", ")}`, "warning");
			return;
		}

		const quantity = parseFloat(object.quantity);
		const rate = parseFloat(object.rate);
		const taxRate = parseFloat(object.tax_rate);
		if ([quantity, rate, taxRate, ].some(val => isNaN(val))) {
			showAlert("Invalid number in quantity, rate, or tax rate.", "error");
			return;
		}

		const taxableValue = quantity * rate;

		let igst = 0.0, cgst = 0.0, sgst = 0.0;

		const firstItem = inv_details.selectedRow.invoice_item_ts[0];
		const isIGST = firstItem?.igst && parseFloat(firstItem.igst) > 0;

		if (isIGST) {
			igst = (taxableValue * taxRate) / 100;
		} else {
			cgst = (taxableValue * (taxRate / 2)) / 100;
			sgst = (taxableValue * (taxRate / 2)) / 100;
		}

		const format = num => isNaN(num) ? "0.0" : num.toFixed(1);

		object.quantity = format(quantity);
		object.rate = format(rate);
		object.tax_rate = format(taxRate);
		object.taxable_value = format(taxableValue);
		object.igst = format(igst);
		object.cgst = format(cgst);
		object.sgst = format(sgst);

		if (igst > 0 && (cgst > 0 || sgst > 0)) {
			showAlert("Invalid tax logic: Cannot have both IGST and CGST/SGST.", "error");
			return;
		}

		if (igst === 0 && (cgst === 0 || sgst === 0)) {
			showAlert("Either IGST or both CGST and SGST must be non-zero.", "error");
			return;
		}

		if (cgst !== sgst) {
			showAlert("CGST and SGST must be equal.", "error");
			return;
		}

		// this.newrow.push(object);
		inv_details.selectedRow.invoice_item_ts.push(object);
		// invoice_details.tableData.push(object)

		// this.LoadToApprove();
		inv_line_mgt.initTable();

		console.log("Row added successfully:", object);
	},

	close(){
		resetWidget('Form1',true);
		resetWidget('container1',true);
		inv_tot.setData([]);
		invoice_details.setData([]);
		approveCl.setDisabled(false)
		approveNxt.setDisabled(false)
	}

}
