export default {
	user: session_validation.data.data.action.returning[0].response.user_id,

	async review(butt) {
		const task_id = TaskId.text;
		const missing_flds = [];

		// 0. Validation: Ensure task_id exists
		if (!task_id || task_id === 0) {
			showAlert("Please create the task to submit for approval", "error");
			return;
		}

		// 1. Status mapping
		const statusMap = {
			S: "Review Submitted",
			R: "Review Return",
			C: "Review Completed",
		};

		// 2. Description mapping
		const descMap = {
			S: note_to_reviewer.text,
			R: review_correction.text,
			C: complete_review.text,
		};

		// 3. Time spent mapping
		const time_spent = {
			S: 0,
			R: reject_time_spent.text,
			C: approve_time_spent.text,
		};

		const mail_sub = {
			S: 'Task Submittrd for your Review '+subject.text,
			R: 'Task Returned to you for Correction/ Clarification '+subject.text,
			C: 'Task Review Completted '+subject.text,
		};

		// 4. Validate button action (butt)
		if (!statusMap[butt]) {
			showAlert("Something went wrong in setting the Status. Please contact admin", "error");
			return;
		}

		// 5. Validation based on butt
		if (butt === "S") {
			if (!reviewer_id.selectedOptionValue) {
				missing_flds.push("Please select the reviewer");
			}
			if (!note_to_reviewer.text || note_to_reviewer.text.trim() === "") {
				missing_flds.push("Please add notes to Reviewer");
			}
		}

		if (butt === "R") {
			if (!review_correction.text || review_correction.text.trim() === "") {
				missing_flds.push("Please add Review Correction notes");
			}
			if (!reject_time_spent.text || isNaN(reject_time_spent.text)) {
				missing_flds.push("Please enter valid Reject Time Spent");
			}
		}

		if (butt === "C") {
			if (!complete_review.text || complete_review.text.trim() === "") {
				missing_flds.push("Please add Complete Review notes");
			}
			if (!approve_time_spent.text || isNaN(approve_time_spent.text)) {
				missing_flds.push("Please enter valid Approve Time Spent");
			}
		}

		// Stop if any missing fields
		if (missing_flds.length > 0) {
			showAlert(missing_flds.join("\n"), "error");
			return;
		}

		// 6. Get status_id from dropdown mapping
		const status_name = statusMap[butt];
		const match = status.options.find((item) => item.label === status_name);
		const status_id = match ? match.value : null;

		if (!status_id) {
			showAlert("Error: Unable to resolve status. Please check status mapping.", "error");
			return;
		}

		// 7. Build main update payload
		let task_set = {
			status_id: status_id,
			last_updated_by: this.user,
			last_updated_date: new Date().toISOString(),
		};

		// Add reviewer only if butt === "S"
		if (butt === "S") {
			task_set.reviewer_id = reviewer_id.selectedOptionValue;
		}

		// 8. Run Task Update (Main Update)
		let task_upt_resp = await task_upt.run({
			task_id: task_id,
			set: task_set,
		});

		if (!task_upt_resp || task_upt_resp.errors) {
			showAlert("Error in Task Update!", "error");
			return;
		}

		// 9. Run Task Update Log
		let taskUpdateResponse = await task_upt_up.run({
			objects: {
				task_id: task_id,
				u_sub: statusMap[butt],
				u_desc: descMap[butt] || "",
				time_spent: time_spent[butt] || 0,
				created_by: this.user,
			},
		});

		let taskUpdateId =
				taskUpdateResponse.data?.insert_task_task_update_t?.returning?.[0]?.task_update_id;

		if (!taskUpdateId) {
			showAlert("Error in Task Update Creation!", "error");
			return;
		}

		const to_emp = (butt === 'S')
		? reviewer_id.selectedOptionValue
		: Assigned_to.selectedOptionValue;

		await to_mail_js.get_eMail(null,to_emp);
		const to_mail = to_mail_js.get_eMail.data;
		mail.run({
			tomail:to_mail,
			sub:mail_sub[butt],
			body:descMap[butt]
		})
		// 10. Success: Show confirmation + Navigate
		showAlert(`Task ${statusMap[butt]} successfully!`, "success");
		navigateTo("Task Search", "SAME WINDOW");
	},
};