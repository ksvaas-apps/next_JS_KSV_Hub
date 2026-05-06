export default {
   initTable() {
    //await invoice_item.run();
    const invoiceData = inv_details.selectedRow.invoice_item_ts || [];
    invoice_details.setData(invoiceData); // Show with total rows
		inv_tot.setData(this.totals(invoiceData))
  },
	applyUpdates() {
    let org_data = inv_details.selectedRow.invoice_item_ts || [];

    let up_data = invoice_details.updatedRows.map(obj => ({
      item_id: obj.item_id,
      updatedFields: obj.updatedFields
    }));

    // Build a quick lookup map
    const updateMap = {};
    up_data.forEach(update => {
      updateMap[update.item_id] = update.updatedFields;
    });

    // Apply updates to the original data
    const updatedData = org_data.map(item => {
      if (updateMap[item.item_id]) {
        return { ...item, ...updateMap[item.item_id] };
      }
      return item;
    });

    // Compute totals and send to inv_tot
    this.totals(updatedData);
  },

  totals(dataArray) {
    let totalQuantity = dataArray.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
    let totalTaxableValue = dataArray.reduce((sum, row) => sum + Number(row.taxable_value || 0), 0);
    let totalIGST = dataArray.reduce((sum, row) => sum + Number(row.igst || 0), 0);
    let totalCGST = dataArray.reduce((sum, row) => sum + Number(row.cgst || 0), 0);
    let totalSGST = dataArray.reduce((sum, row) => sum + Number(row.sgst || 0), 0);

    const totalRow = [{
      description: "Total",
      quantity: totalQuantity,
      taxable_value: totalTaxableValue,
      igst: totalIGST,
      cgst: totalCGST,
      sgst: totalSGST
    }];

    // Set the total in your table or store
    inv_tot.setData(totalRow);

    return totalRow;
  },
	// error_chk () {
		// 
	// },
  // async validateTaxValues() {
		// const invoice_item_ts = inv_details.selectedRow.invoice_item_ts;
    // const tolerance = 1;
    // const issues = [];
// 
    // const correctedItems = invoice_item_ts.map((item, index) => {
      // const taxable = parseFloat(item.taxable_value);
      // const rate = parseFloat(item.tax_rate);
      // const line = index + 1;
// 
      // const expectedIgst = +(taxable * rate / 100).toFixed(2);
      // const expectedHalfTax = +(taxable * (rate / 2) / 100).toFixed(2);
// 
      // const actualIgst = parseFloat(item.igst);
      // const actualCgst = parseFloat(item.cgst);
      // const actualSgst = parseFloat(item.sgst);
// 
      // const updates = {};
// 
      // if (actualIgst !== 0) {
        // const diff = Math.abs(expectedIgst - actualIgst);
        // if (diff > tolerance) {
          // issues.push(`Line ${line}: IGST mismatch by ₹${(expectedIgst - actualIgst).toFixed(2)}`);
          // updates.igst = expectedIgst.toFixed(2);
        // }
      // } else {
        // const diffCgst = Math.abs(expectedHalfTax - actualCgst);
        // const diffSgst = Math.abs(expectedHalfTax - actualSgst);
        // if (diffCgst > tolerance) {
          // issues.push(`Line ${line}: CGST mismatch by ₹${(expectedHalfTax - actualCgst).toFixed(2)}`);
          // updates.cgst = expectedHalfTax.toFixed(2);
        // }
        // if (diffSgst > tolerance) {
          // issues.push(`Line ${line}: SGST mismatch by ₹${(expectedHalfTax - actualSgst).toFixed(2)}`);
          // updates.sgst = expectedHalfTax.toFixed(2);
        // }
      // }
// 
      // return { ...item, ...updates };
    // });
// 
    // if (issues.length > 0) {
      // // Show modal and ask for confirmation
      // showModal(TaxCorrectionModal.name); // You must create a modal named 'TaxCorrectionModal'
      // storeValue('taxValidationIssues', issues);
      // storeValue('correctedInvoiceItems', correctedItems);
    // } else {
      // showAlert('All tax values are valid', 'success');
    // }
  // }
	
	
};
