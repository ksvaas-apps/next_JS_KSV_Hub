export default {
closeattachment(){
	resetWidget("att_type",true);
	resetWidget("att_desc",true);
	resetWidget("documents",true);
  attachments.setData([]);
  attach_ct.setVisibility(false);
	showAlert("Attachment Data is Clear.","warning");
if(TaskId.text>0)
{
u_add_attach.setVisibility(true)}
},
	
closeUpdate(){
resetWidget("u_sub",true);
resetWidget("time_spnt",true);
resetWidget("u_desc",true);	
upt_ct.setVisibility(false);
	u_add_attach.setVisibility(true)
showAlert("Task Update Container Data is Clear.","warning");	
},	
	
	modelConfirm(mode){
		if(mode==='U'){
			Text20.setText("Do You Want Close Task Update Container?");
			Text21.setText("Warning :Task Update Container Data is Clear and Close when you click on Yes ?");
			Text22.setText('U')
		}
		else{
			Text20.setText("Do You Want Close Attachment Container?");
			Text21.setText("Warning :Attachment Container Data is Clear and Close when you click on Yes ?");
			Text22.setText('');
		}
		showModal(confirm_box.name);
	},
	
	checkBox(){
		if(Text22.text === 'U'){
			this.closeUpdate();
		}
		else{
			this.closeattachment();
		}
			Text22.setText('');
		 closeModal(confirm_box.name);
	}
	
}