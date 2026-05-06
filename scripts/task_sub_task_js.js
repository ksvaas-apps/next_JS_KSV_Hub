export default {
  handleSubTask() {
    // Check if sub_task is checked
    if (sub_task.isChecked) {
			if(!client.selectedOptionValue){
				showAlert('Please Select the Client Before Selecting the Parent Task', 'error');
				sub_task.setValue(false)
				return
      }
			else {
      task_lst.run()
        .then(() => {
          // Make parent_task visible after task_list runs successfully
          sub_task_ct.setVisibility(true);
        })
        .catch(error => {
          showAlert(`Error: ${error.message}`, "error");
        });}
    } else {
      // Hide parent_task if sub_task is not checked
      sub_task_ct.setVisibility(false);
    }
  }
};