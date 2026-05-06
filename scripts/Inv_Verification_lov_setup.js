export default {
async lov_lst() {
  const period = Month.selectedOptionValue;
  const status = processed.selectedOptionValue;
	const gst_bill = Bill_Type.selectedOptionValue;
  if (!period || !status || !gst_bill) {
    showAlert("Period, GST Bill and Processed Type is required","warning");
    return;
  }

 const where = helper.buildWhere(
  processed.selectedOptionValue,
  Month.selectedOptionValue,
	Bill_Type.selectedOptionValue
);

   
  // 🔥 Run query
	const res =  await get_gst_list.run({where})


  const clients = res?.data?.party_reg_typ_t || [];

  // 🔥 Deduplicate groups
  const groupMap = new Map();

  clients.forEach(item => {
    if (!groupMap.has(item.client_t.group_id)) {
      groupMap.set(item.client_t.group_id, {
        group_id: item.client_t.group_id,
        group_name: item.client_t?.lov_t?.value || "Unknown"
      });
    }
  });
 hsn_flag.setValue(true)
  return Array.from(groupMap.values());
},
	
	page_load()
	{
		verify_ct.setVisibility(false);
		Form1.setVisibility(false)
		
	}
	
}
