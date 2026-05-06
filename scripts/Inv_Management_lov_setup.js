export default{
	async lov_lst(){
		 await gst_clnt_lst.run();
		const rawlist = gst_clnt_lst.data.data.party_client_t.map(item =>({
  group_id :item.group_id,
	group_name :item.lov_t.value
}));
		// Use Map to keep only distinct group_id entries
const uniqueGroupLOV =[
...new Map(rawlist.map(obj => [obj.group_id, obj])).values()
];
		return uniqueGroupLOV;
	}
}