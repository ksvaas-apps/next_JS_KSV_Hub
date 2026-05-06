export default {
	submitForm: async () => {
		try {
			//console.log("🔹 Submit Form Triggered");

			// Fetch widget values
			let clientId = client.selectedOptionValue;
			let subTaskChecked = sub_task.isChecked;
			let parentTaskId = parent_task.selectedOptionValue;
			let serviceId = service.selectedOptionValue;
			let serviceLbl = service.selectedOptionLabel;
			let assignedToId = Assigned_to.selectedOptionValue;
			let statusId = status.selectedOptionValue;
			let targetDate = new Date(tar_dt.selectedDate).toLocaleDateString("sv-SE");
			let subjectText = subject.text;
			let descriptionText = Description.text;
			let finYr = FinYr.selectedOptionValue;
			let period = Month.selectedOptionValue;
			let taskId = TaskId.text;
			let session_val = session_validation.data.data.action.returning[0].response
			let createdBy = session_val.user_id;
			let lastUpdatedBy = session_val.user_id;

			// Validate mandatory fields
			let missingFields = [];
			if (!clientId) missingFields.push("Client");
			if (!serviceId) missingFields.push("Service");
			if (!assignedToId) missingFields.push("Assigned To");
			if (!statusId) missingFields.push("Status");
			if (!targetDate) missingFields.push("Target Date");
			if (!taskId) missingFields.push("Task ID");

			// Subject & Description required when TaskId = 0
			if (taskId === "0") {
				if (!subjectText) missingFields.push("Subject");
				if (!descriptionText) missingFields.push("Description");
			}

			if (serviceLbl.text === "GST Filing") {
				if (!FinYr.selectedOptionValue) {
					missingFields.push("Financial Year is required for GST Filing.");
				}
				if (!Month.selectedOptionValue) {
					missingFields.push("Month is required for GST Filing.");
				}
			} else if (
				["IT Filing", "Tax Audit", "Book Keeping"].includes(serviceLbl.text)
			) {
				if (!FinYr.selectedOptionValue) {
					missingFields.push("Financial Year is required for " + serviceLbl.text + ".");
				}
			}

			// Parent Task required when Sub Task is checked
			if (subTaskChecked && !parentTaskId) {
				missingFields.push("Parent Task Required when Sub Task is checked");
			}

			if (missingFields.length > 0) {
				showAlert("Please fill in the following mandatory fields:\n" + missingFields.join(", "), "error");
				return;
			}

			// **Insert Task (if TaskId = 0)**
			if (taskId === "0") {
				//console.log("🟢 Inserting New Task...");

				let insertResponse = await task_ins.run({
					objects: {
						client_id: clientId,
						service_id: serviceId,
						target_date: targetDate,
						parent_task_id: parentTaskId || null,
						assigned_to_id: assignedToId,
						fin_year:finYr || null,
						period:period||null,
						status_id: statusId,
						subject: subjectText,
						description: descriptionText,
						created_by: createdBy,
						last_updated_by: lastUpdatedBy
					}
				});

				let newTaskId = insertResponse.data?.insert_task_task_t?.returning?.[0]?.task_id;
				if (!newTaskId) {
					showAlert("Error in Task Creation!", "error");
					return;
				}

				TaskId.setValue(newTaskId)

				//console.log("✅ New Task ID:", newTaskId);

				// Log Task Update
				let taskUpdateResponse = await task_upt_up.run({
					objects: {
						task_id: newTaskId,
						u_sub: "New Task Created",
						u_desc: "New Task Created",
						created_by: createdBy
					}
				});
				let taskUpdateId = taskUpdateResponse.data?.insert_task_task_update_t?.returning?.[0]?.task_update_id;
				if (!taskUpdateId) {
					showAlert("Error in Task Update Creation!", "error");
					return;
				}

				//console.log("✅ Task Update ID:", taskUpdateId);

				// Upload Attachments
				await file_upload.up_file(taskUpdateId, "task_update_t");

				//await Load_task.formatTaskData(newTaskId);
				 view_ct.setVisibility(false)
				// ✅ open modal directly
				modal_text.setText("Do You Want to Update the Task?");
        showModal(Modal1.name);

				
				if(assignedToId!==session_val.emp_id)
					{ 
						const mail_sub = subjectText+" Task Details Updated"
						const mail_body = `Hi <b>${Assigned_to.selectedOptionLabel}</b>,<br><br>The Created task details are "<i>${descriptionText}</i>", and it is created by <b>${session_val.name}</b>.<br><br>Thanks and Regards`;
						await to_mail_js.get_eMail(null,assignedToId);
						const to_mail = to_mail_js.get_eMail.data;
						mail.run({
							tomail:to_mail,
							sub:mail_sub,
							body:mail_body
						})
					}

				showAlert("Task inserted successfully!", "success");

				// this.resetAllWidgets();
				attachments.setData([]);

			} else {
				// **Update Task**
				showAlert("🟡 Updating Existing Task...");
				//console.log("🟡 Updating Existing Task...");

				let taskInfoResponse = await task_info.run({ task_id: taskId });
				let existingTask = taskInfoResponse?.data?.task_task_t?.[0];

				if (!existingTask) {
					showAlert("Task not found!", "error");
					return;
				}

				//console.log("📌 Existing Task Data:", JSON.stringify(existingTask));

				let updatePayload = {};
				let updateDesc = { u_desc: "" };

				if (existingTask.client_id !== clientId) {
					updatePayload.client_id = clientId;
					updateDesc.u_desc += `Client updated from ${lov_names.getClientName(existingTask.client_id)} to ${client.selectedOptionLabel}. `;
				}
				if (existingTask.service_id !== serviceId) {
					updatePayload.service_id = serviceId;
					updateDesc.u_desc += `Service changed from ${lov_names.getlovvalue(existingTask.service_id)} to ${service.selectedOptionLabel}. `;
				}
				if (existingTask.target_date !== targetDate) {
					updatePayload.target_date = targetDate;
					updateDesc.u_desc += `Target Date changed from ${existingTask.target_date} to ${tar_dt.formattedDate}. `;
				}
				if (subTaskChecked && existingTask.parent_task_id !== parentTaskId) {
					updatePayload.parent_task_id = parentTaskId || null;
					updateDesc.u_desc += `Parent Task changed from ${lov_names.getparenttask(existingTask.parent_task_id)} to ${parent_task.selectedOptionLabel || "None"}. `;
				}
				if (existingTask.assigned_to_id !== assignedToId) {
					updatePayload.assigned_to_id = assignedToId;
					updateDesc.u_desc += `Assigned To changed from ${lov_names.getassignedto(existingTask.assigned_to_id)} to ${Assigned_to.selectedOptionLabel}. `;
				}
				if (existingTask.status_id !== statusId) {
					updatePayload.status_id = statusId;
					updateDesc.u_desc += `Status changed from ${lov_names.getlovvalue(existingTask.status_id)} to ${status.selectedOptionLabel}. `;
				}
				if (existingTask.fin_year !== FinYr.selectedOptionValue) {
					updatePayload.fin_year = FinYr.selectedOptionValue;
					updateDesc.u_desc += `Financial Year changed from ${existingTask.finyr} to ${FinYr.selectedOptionLabel}. `;
				}

				if (existingTask.period !== Month.selectedOptionValue) {
					updatePayload.period = Month.selectedOptionValue;
					updateDesc.u_desc += `Period changed from ${existingTask.period} to ${Month.selectedOptionLabel}. `;
				}

				// Skip update if no changes detected
				if (Object.keys(updatePayload).length === 0) {
					showAlert("No changes in header detected!", "info");
				}
				if (Object.keys(updatePayload).length > 0)
				{ 
					updatePayload.last_updated_by = lastUpdatedBy;
					updatePayload.last_updated_date = moment().format("YYYY-MM-DD HH:mm:ss Z");

					console.log("🔹 Updating Task with:", JSON.stringify(updatePayload));

					await task_upt.run({ task_id: taskId, set: updatePayload });
				}
				
const descText = u_desc.text?.trim();

// Build update description
updateDesc.u_sub = u_sub.text?.trim() || "Task Details Updated";
updateDesc.u_desc = [updateDesc.u_desc, descText].filter(Boolean).join(" ");

if (!updateDesc.u_desc && attachments.tableData.length === 0) {
    showAlert("No update found.", "warning");
    return;
}
console.log("📌 Task Update Log:", JSON.stringify(updateDesc));


let taskUpdateResponse = await task_upt_up.run({
    objects: {
        task_id: taskId,
        u_sub: updateDesc.u_sub,
        u_desc: updateDesc.u_desc,
        time_spent: time_spnt.text,
        created_by: createdBy
    }
});

	
let taskUpdateId =
    taskUpdateResponse.data?.insert_task_task_update_t?.returning?.[0]?.task_update_id;

if (!taskUpdateId) {
    showAlert("Error in Task Update Creation!", "error");
    return;
}
						// let role = appsmith.store.role
					// if(role = 'Data Entry' && status.selectedOptionValue == 90 && service.selectedOptionValue == 56){
				// let requestBody1 = {
							// object: {
								// user_id: appsmith.store.userid,
								// obj_name: "task.complete_first_level_validation",
								// request: {
									// task_id: TaskId.text
								// }
							// }
						// };
// 
						// await call_fn.run(requestBody1);
// 
						// if (call_fn.data?.errors) {
							// showAlert("Task completion failed", "error");
							// return;
						// }
			// 
		// }
showAlert("Task updated successfully!", "success");

if (attachments.tableData.length > 0) {
    await file_upload.up_file(taskUpdateId, "task_update_t");
}

// Send mail if assigned to someone else
if (assignedToId !== session_val.emp_id) {
    const mail_sub = updateDesc.u_sub;
    const actionText = upt_ct.isVisible ? "created by" : "updated by";

    const mail_body = `
        Hi <b>${Assigned_to.selectedOptionLabel}</b>,<br><br>
        The assigned task details are "<i>${updateDesc.u_desc}</i>",
        and it is ${actionText} <b>${session_val.name}</b>.<br><br>
        Thanks and Regards
    `;

    await to_mail_js.get_eMail(null, assignedToId);
    mail.run({
        tomail: to_mail_js.get_eMail.data,
        sub: mail_sub,
        body: mail_body
    });
}
				
    upt_ct.setVisibility(false);
    attach_ct.setVisibility(false);
		modal_mode.setText("C");	
		modal_text.setText("Do You Want to Create the New Task?");		
		showModal(Modal1.name);		
    // navigateTo("Task Search", "SAME_WINDOW");

			}
		} catch (error) {
			console.error("❌ Error:", error);
			showAlert("An error occurred: " + String(error.message), "error");
		}
	},

	async  resetAllWidgets() {
		const widgetNames = [
			"client", "sub_task", "parent_task", "service", "Assigned_to","Group",
			"status", "tar_dt", "FinYr","Month","subject", "Description", "TaskId",
			"sub_lbl", "sub_val", "desc_lbl", "desc_value", "upt_lst",
			"u_sub", "time_spnt", "u_desc", "att_desc", "att_type",
			"documents", "attachments", "DocViw", "img_wid"
		];

		widgetNames.forEach(widget => resetWidget(widget,true));
		upt_ct.setVisibility(false);
		gst_reg_id.setText('')
		bill_type.setText('')
		attach_ct.setVisibility(false);
		doc_viewer_ct.setVisibility(false);
		img_viewer_ct.setVisibility(false);
		sub_task_ct.setVisibility(false);
		resetWidget('u_sub',true);
		resetWidget('time_spent',true);
		resetWidget('u_desc',true);
		resetWidget('att_desc',true);
		resetWidget('att_type',true);
		resetWidget('attachments',true);
	},
		
	async on_page_open (){
		await jwt_valid.validation();
		if (appsmith.URL.queryParams.TaskId > 0) {
			showAlert('Selected Task is Loading!!!','success');
			Load_task.LoadTask();
		}
		else {
			this.resetAllWidgets();
			lov.run();
			EmpList.run();
			showAlert('Ready for New Entry!!!','success')
		}
	},

modalNo() {
  if (modal_mode.text === "C") {
    navigateTo("Task Search", "SAME_WINDOW");
		modal_mode.setText("");
  } else {
    task_mgt.resetAllWidgets();
    closeModal(Modal1.name);
  }
	
},

modalYes() {
  if (modal_mode.text === "C") {
    task_mgt.resetAllWidgets();
    closeModal(Modal1.name);
		modal_mode.setText("");
  } else {
    navigateTo(
      "Task Management",
      { TaskId: TaskId.text },
      "SAME_WINDOW"
    ).then(() => {
      Load_task.LoadTask();
      closeModal(Modal1.name);
    });
  }
	
},


};
