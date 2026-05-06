export default {
	async LoadTask() {
		try {
			if (appsmith.URL.queryParams.TaskId > 0) {
				task_mgt.resetAllWidgets()
				await task_info.run({ task_id: appsmith.URL.queryParams.TaskId});

				let TaskData = task_info.data.data.task_task_t[0];

				if (TaskData) {
					// Set values for Select Widgets
					await lov.run();
					await ClientList.run({group:TaskData.client_t.group_id});
					await EmpList.run();
					Group.setSelectedOption(TaskData.client_t.group_id);
					//console.log(ClientList.data)
					client.setSelectedOption(TaskData.client_id);
					service.setSelectedOption(TaskData.service_id);
					Assigned_to.setSelectedOption(TaskData.assigned_to_id);
					status.setSelectedOption(TaskData.status_id);
					FinYr.setSelectedOption(TaskData.fin_year);
					Month.setSelectedOption(TaskData.period);
					Reviewer.setSelectedOption(TaskData.reviewer_id);
					// Set values for other widgets
					tar_dt.setValue(TaskData.target_date);
					sub_val.setText(TaskData.subject);
					gst_reg_id.setText(String(TaskData.gst_reg_id))
					bill_type.setText(TaskData.bill_type)
					desc_value.setText(TaskData.description);
					TaskId.setValue(appsmith.URL.queryParams.TaskId);

					// Handle sub_task and parent_task
					if (TaskData.parent_task_id) {
						await task_lst.run();
						sub_task.setValue(true); // Check sub_task

						// Wait for task list to load before setting parent task
						
						parent_task.setSelectedOption(TaskData.parent_task_id);
					} else {
						sub_task.setValue(false); // Uncheck if no parent_task_id
						parent_task.setSelectedOption(""); // Clear parent_task
					}
					this.formatTaskData();
				}
			}
		} catch (error) {
			showAlert(`Error loading task: ${error.message}`, "error");
		}
	},
	async formatTaskData() {
		try {
			// Fetch data asynchronously
			await task_upt_lst.run({ TaskId: appsmith.URL.queryParams.TaskId });
			console.log('fn Called');

			// Process `added_by` names asynchronously if needed
			const taskUpdates = task_upt_lst.data?.data?.task_task_update_t || [];

			// Use Promise.all to ensure all async operations complete
			const formattedData = await Promise.all(taskUpdates.map(async task => {
				// Extract and format file information
				const updatedFileInfo = await Promise.all(task.fk_17_tu_docs_v_ri.map(async file => ({
					...file,
					attach_file: file.attach_path.split("/").pop(),
					attachment_type: await lov_names.getlovvalue(file.attachment_type_id) // Resolve attachment type dynamically
				})));

				return {
					u_id: task.task_update_id,
					u_by: await lov_names.getupdate(task.created_by), // Ensure async resolution
					u_at: moment(task.creation_date).tz("Asia/Kolkata").format("DD-MM-YYYY hh:mm A"), // Format date
					u_sub: task.u_sub,
					u_desc: task.u_desc,
					u_time_spent: task.time_spent || 0, // Ensure time_spent is always a number
					file_info: updatedFileInfo, // Use the newly created array
					files: updatedFileInfo.map(doc => doc.attach_file), // Extract file names
					buckets: updatedFileInfo.map(doc => doc.attach_bkt), // Array of bucket names
					paths: updatedFileInfo.map(doc => doc.attach_path.replace(/"/g, '')), // Array of full paths
					...(TaskId > 0 ? { view_ct: true } : {}) // Conditionally add view_ct
				};
			}));

			// Calculate total time spent
			const totalTimeSpent = formattedData.reduce((sum, task) => sum + (task.u_time_spent || 0), 0);

			// Add total time spent to the result
			const finalData = {
				total_time_spent: totalTimeSpent,
				task_updates: formattedData
			};

			console.log(finalData);
			return finalData;

		} catch (error) {
			console.error("Error fetching task data:", error);
			return { total_time_spent: 0, task_updates: [] }; // Return default structure on error
		}
	},

	async loadTaskData() {
		try {
			// Call the formatTaskData function and wait for the formatted data
			const formattedData = await this.formatTaskData(5);

			// Do something with the formatted data, such as storing it in Appsmith store
			storeValue("formattedTaskData", formattedData);

			console.log("Task Data Loaded:", formattedData);
			return formattedData;
		} catch (error) {
			console.error("Error loading task data:", error);
			showAlert("Error loading task data!", "error");
			return [];
		}
	}
};
