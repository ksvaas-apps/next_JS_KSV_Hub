export default {
  async validation() {
    try {
      const response = await session_validation.run();
			session_validation.data.data.action.returning[0].response.session_key
      
      if (response.data.action.returning[0].response.session_key === appsmith.store.jwt) {
        await storeValue("role", response.data.action.returning[0].response.role);
        await storeValue("user_id", response.data.action.returning[0].response.user_id);
				bill_upload.populateData();
      } else {
        showAlert("Session Expired, Please Login", "error");
        navigateTo("Login", "SAME_WINDOW");
      }
    } catch (error) {
      showAlert("Session validation failed", "error");
      console.error("Validation Error:", error);
    }
  }
};
