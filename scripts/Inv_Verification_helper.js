export default {
	async downloadjson(){
		await download_json.run();
	if(download_json.data){
			const jsonString = JSON.stringify(download_json.data, null, 2);
			download(jsonString, `${Bill_Type.selectedOptionLabel}_Invoice_${Month.selectedOptionValue}_${GSTN.selectedOptionLabel}`, "application/json");}
		try {await get_invoices.run();
				}catch(error){
					if(get_invoices.data == "No invoices found" || !get_invoices.isLoading){
						showAlert("No invoices found.",'error');
						return;
					}
				}

		const data = get_invoices.data;
		const lines = data.split('\n');
		const invoices = lines.map(l => l.trim()).filter(l => l);
		invoices.map((inv, i) => ({ "S.No": i + 1, "Invoice Number": inv }));
		console.log(invoices);
		const tableData = invoices.map((item, index) => ({
			"S.No": index + 1,
			"Invoice Number": item
		}));
		Container6.setVisibility(true)
		Table2.setData(tableData);

		return tableData;
	},
	processList() {
		const baseOptions = [
			{ name: 'Not Processed', code: 'NP' },
		];

		const extendedOptions = [
			{ name: 'Verfication', code: 'V' },
			{ name: 'Processed', code: 'P' }
		];

		const privilegedRoles = ['Developer', 'Audit Manager', 'Audit Executive'];

		return privilegedRoles.includes(appsmith.store.role)
			? [...baseOptions, ...extendedOptions]
		: baseOptions;
	},

isValidGSTIN(gstin) {
    const gstRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9][A-Z][A-Z0-9]$/;
    if (!gstRegex.test(gstin)) return false;
    const stateCode = gstin.substring(0, 2);
    const isValidState = utilise.poscode.some(item => item.c === stateCode);

    return isValidState;
},
	
buildWhere(code, period, gst_bill) {

  const baseWhere = {
    active_flag: { _eq: true },

    // GST registration only
    lov_t: {
      value: { _eq: "GST" },
      active_flag: { _eq: true }
    },

    // validity window
    start_date: { _lte: "now()" },
    _or: [
      { end_date: { _gte: "now()" } },
      { end_date: { _is_null: true } }
    ],

    // client constraints
    client_t: {
      active_flag: { _eq: true },
      is_register: { _eq: true },

      sub_services_ts: {
        _and: [
          { active_flag: { _eq: true } },
          { start_date: { _lte: "now()" } },
          {
            _or: [
              { end_date: { _gte: "now()" } },
              { end_date: { _is_null: true } }
            ]
          },
          {
            lov_t: {
              value: { _eq: "GST Filing" },
              active_flag: { _eq: true }
            }
          }
        ]
      }
    }
  };

  const statusFilter = this.getFilter(code, period, gst_bill);

  return {
    _and: [
      baseWhere,
      statusFilter
    ]
  };
},
	getFilter(code, period, gst_bill) {
		const base = {
			period: { _eq: period },
			gst_bill : { _eq: gst_bill }
		};

		switch (code) {

				//  NP → incomplete
			case 'NP':
				return {
					inv_up_doc_ts: {
						...base,
						invoice_ts: {
							is_first_processed: { _eq: false }
						}
					}
				};

				//  V → in progress
			case 'V':
				return {
					_and: [

						//  ensure invoices exist
						{
							inv_up_doc_ts: {
								...base,
								invoice_ts_aggregate: {
									count: { predicate: { _gt: 0 } }
								}
							}
						},

						//  ALL first processed
						{
							_not: {
								inv_up_doc_ts: {
									...base,
									invoice_ts: {
										is_first_processed: { _neq: true }
									}
								}
							}
						},

						//  SOME not processed
						{
							inv_up_doc_ts: {
								...base,
								invoice_ts: {
									is_processed: { _eq: false }
								}
							}
						}
					]
				};

				// P → fully done
			case 'P':
				return {
					_and: [

						// ensure invoices exist
						{
							inv_up_doc_ts: {
								...base,
								invoice_ts_aggregate: {
									count: { predicate: { _gt: 0 } }
								}
							}
						},

						// ALL processed
						{
							_not: {
								inv_up_doc_ts: {
									...base,
									invoice_ts: {
										is_processed: { _neq: true }
									}
								}
							}
						}
					]
				};

			default:
				return {};
		}
	},

	async fullApprove() {
		if (inv_details.selectedRowIndices.length === 0) {
			showAlert("Please select the rows", "error");
			return;
		}
		let _set = {
			is_processed: true,
			updated_by: String(appsmith.store.user_id)
		};
		let invoicesIds = inv_details.selectedRows.map(item => item.invoice_id);
		let where = {
			invoice_id: { _in: invoicesIds }
		};
		await updt_inv.run({ where: where, _set: _set });
		if (updt_inv.data?.errors) {
			showAlert("Error updating invoices", "error");
			return;
		}
		if(log.text == 'Log'){
			let object = {
				ref_table : "invoice_t",
				collide_id : String(client.selectedOptionValue),
				collide_with : null,
				description: confirm_text.text,
				created_by : appsmith.store.user_id
			};
			await warning_log.run({object:object})
			if(warning_log.data?.errors){
				showAlert("Log Insertion Failed","error")
			}	
			log.setText("");
			confirm_text.setText("");
		}
		inv_approval_mgt.fetch_inv_records();
		closeModal(confirm_box1.name)
		if(inv_details.tableData.length<=0){
			resetWidget("Group",true)
			multiple_approve.setValue(false)
		}
		// inv_details.setData([])
		showAlert("Invoices approved successfully", "success");
	},
	confirmBox(){
		confirm_text.setText(`Validate All the ${Month.selectedOptionValue} Sale Invoices of ${client.selectedOptionLabel}.`)
		showModal(confirm_box.name)
	},
	async populate() {
		await this.processList() 
		while (!processed.options || processed.options.length === 0) {
			await new Promise(res => setTimeout(res, 100));
		}
		let para = appsmith.URL.queryParams;
		if (!para.gst_reg_id) {
			v_details.setVisibility(false)
			Form2.setVisibility(true)
			return;
		}

		await Month.setSelectedOption(para.period);
		await Bill_Type.setSelectedOption(para.bill_type);

		let type= ''
		if(para.status=='First Validation' || para.status == 'Reopen First Level Validation'){ 
			await	processed.setSelectedOption('NP') 
			type = 'NP'
		}else{
			await processed.setSelectedOption('V') 
			type = 'V'}

		await lov_setup.lov_lst();

		let filtered = get_gst_list.data.data.party_reg_typ_t.find(item =>
        item.reg_typ_id === Number(para.gst_reg_id)
);

		if (!filtered) {
			showAlert("GST ID MisMatch Contact IT Team","error");
			return;
		}

		await Group.setSelectedOption(filtered.client_t.group_id);
		await setTimeout(async ()=>{
			// await client.setSelectedOption(filtered.client_id);
		},1000)	
		// await setTimeout(async ()=>{
		await client.setSelectedOption(filtered.client_t.client_id);
		// },500)	

		// await setTimeout(async ()=>{
		await GSTN.setSelectedOption(Number(para.gst_reg_id));
		// },500)	

		await processed.setSelectedOption(type);
		setTimeout(async ()=>{
			await inv_approval_mgt.fetch_inv_records();
			await v_client.setText(`Client : ${client.selectedOptionLabel}`)
			await v_gst.setText(`GST No. : ${GSTN.selectedOptionLabel}`)

		},2000)	

		// await client.setSelectedOption(filtered.client_id)
		// await GSTN.setSelectedOption(Number(para.gst_reg_id))
		v_bill_type.setText(`Bill Type : ${Bill_Type.selectedOptionLabel}`)
		v_period.setText(`Period : ${Month.selectedOptionValue}`)
		v_process.setText(`Process Type : ${processed.selectedOptionLabel}`)
		v_details.setVisibility(true)
		Form2.setVisibility(false)
	},
	async tasksync() {

		const desc = (task_desc.text || "").trim();
		const sub = (task_sub.text || "").trim();
		const time = (time_spent.text || "");
		const taskId = (task_id.text || "").trim();
		if (!desc && !sub) {
			showAlert("Enter Task Description or Task Subject", "warning");
			return;
		}
		if (!time) {
			showAlert("Time Spent is mandatory", "warning");
			return;
		}
		if (!taskId) {
			showAlert("Task ID is missing", "error");
			return;
		}

		const requestBody1 = {
			object: {
				user_id: appsmith.store.user_id,
				obj_name: "task.complete_first_level_validation",
				request: {
					client_id: client.selectedOptionValue,
					period: Month.selectedOptionValue,
					processtype: processed.selectedOptionValue,
					bill_type: Bill_Type.selectedOptionValue,
					gst_reg_id: GSTN.selectedOptionValue,
					task_id: Number(taskId),
					u_sub: sub || null,
					u_desc: desc || null,
					time_spent: Number(time)
				}
			}
		};

		await call_fn.run(requestBody1);

		let api_res = call_fn.data.data.action.returning[0].response
	if (api_res.status === "error") {
		showAlert(api_res?.message || "Task completion failed", "error");
		return;
	}
		showAlert("Task Closed successfully", "success");
		this.popup('Do You Want Load the Next Client Invoices For Verfication ?','NT');
	},
	async popup(text,modeid){
		await resetWidget(TextModal.name)
		text_box.setText(text);
		mode_id.setText(modeid);
		showModal(TextModal.name)
	},
	async popupYes() {

		function getLovIds(type) {
			if (type === 'NP') {
				return lov.data.data.common_lov_t
					.filter(item => 
									item.value === 'First Validation' || 
									item.value === 'Reopen First Level Validation'
								 )
					.map(item => item.lov_id);
			}

			if (type === 'V') {
				return lov.data.data.common_lov_t
					.filter(item => 
									item.value === 'Second Validation' || 
									item.value === 'Reopen Second Level Validation'
								 )
					.map(item => item.lov_id);
			}

			return [];
		}

		let where = {
			_and: {
				period: { _eq: Month.selectedOptionValue },
				// bill_type: { _eq: Bill_Type.selectedOptionValue },
				service_id: { _eq: 56 },
			}
		};

		if (mode_id.text === 'T') {
			where._and.client_id = { _eq: client.selectedOptionValue };
			where._and.gst_reg_id = { _eq: GSTN.selectedOptionValue };
		}

		if (mode_id.text === 'NT') {
			where._and.assigned_to_id = {
				_eq: session_validation.data.data.action.returning[0].response.emp_id
			};
		}

		let lov_id = getLovIds(processed.selectedOptionValue);
		if (lov_id.length) {
			where._and.status_id = { _in: lov_id };
		}

		await fetch_task.run({ where });

		if (fetch_task.data.errors) {
			showAlert("Fail to Fetch the Task. Contact IT Team", "error");
			return;
		}

		let tasks = fetch_task.data.data.task_task_t;

		if (!tasks.length || (mode_id.text === 'T' && tasks.length !== 1 && processed.selectedOptionValue == 'NP')) {
			showAlert("No Task Found", "warning");
			navigateTo('Task Search', {}, 'SAME_WINDOW');
			return;
		}

		let info = tasks[0];

		if (mode_id.text === 'T') {
			await resetWidget('TaskModal',true)
			task_id.setText(String(info.task_id));
			closeModal(TextModal.name)
			showModal(TaskModal.name);
			return;
		}

		let statusObj = lov.data.data.common_lov_t.find(
			item => item.lov_id === info.status_id
		);

		let status = statusObj ? statusObj.value : null;
		console.log(statusObj)
		await closeModal(TextModal.name)
		// navigateTo('GST Inv Verification', {
			// period: Month.selectedOptionValue,
			// status: status,
			// gst_reg_id: info.gst_reg_id,
			// bill_type: info.bill_type
		// }, 'SAME_WINDOW');
		appsmith.URL.queryParams = {
			period: Month.selectedOptionValue,
			status: status,
			gst_reg_id: info.gst_reg_id,
			bill_type: info.bill_type
		}
			this.populate()			
	},
	popupClose(){
		closeModal(TextModal.name)
		closeModal(TaskModal.name)
		navigateTo('Task Search', {}, 'SAME_WINDOW');
	},
	  
  async hsnCheckFlag() {

    if (!hsn_flag.isSwitchedOn) {
      return true; 
    }

    // STEP 2: Call API
    await fetch_hsn_flag.run({
      where: {
        _and: {
          bill_type: {
            _eq: Bill_Type.selectedOptionValue
          },
          gstn_reg_id: {
            _eq: GSTN.selectedOptionValue
          },
          period: {
            _eq: Month.selectedOptionValue
          }
        }
      }
    });
    if (fetch_hsn_flag.data?.errors) {
      showAlert("HSN Checking Failed. Contact IT Team", "error");
      return false;
    }

    let hsn =
      fetch_hsn_flag.data?.data?.inv_processing_inv_group_t?.[0]?.hsn_flag ?? false;
		  hsn_flag.setValue(hsn);
    if (hsn) {
      showAlert(
        `HSN Code Mandatory. To approve without HSN, contact ${assign_person.text} to disable HSN flag.`,
        "error"
      );
      return false;
    }
  

    return true;
  },
	verifyGST(gst){
		verify_gst.run({gstnumber : gst})
		if(verify_gst.data.errors){
			showAlert("Verify GST Number API Failed Contact IT Team","error");
			return
		}
		let data = verify_gst.data.data
	showAlert(`Verified Trader ${data.tradeNam} and GST Status ${data.sts}`,"success")
		}

}