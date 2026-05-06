export default {
	
  getClientName(clientId) {
    const client = ClientList.data.data.party_client_t.find(client => client.client_id === clientId);
    return client ? client.trade_name : "Unknown Client"; 
  },

  getlovvalue(lovid) {
    const service = lov.data.data.common_lov_t.find(service => service.lov_id === lovid); 
    return service ? service.value : "Unknown Value";
  },  

  getassignedto(emp_id) {
    const name = EmpList.data.data.hr_employee_t.find(name => name.employee_id === emp_id);
    return name ? name.first_name : "Unknown Associate";
  },

  getparenttask(taskId) {
    const task = task_lst.data.data.task_task_t.find(task => task.task_id === taskId);
    return task ? task.task_id : "Unknown Task";
  },
	
async getupdate(emp_id){

  const employees = EmpList.data.data.hr_employee_t;

  const employee = employees.find(
    e => e.user_ts?.[0]?.user_id === emp_id
  );

  return employee?.first_name ?? null;
}
	
}