export default {
  async get_eMail(userId, assignedToId) {
    let where = {};

    if (userId) {
      where = { user_id: { _eq: userId } };
    } else if (assignedToId) {
      where = { employee_id: { _eq: assignedToId } };
    } else {
      showAlert("Both user_id and employee_id are missing", "error");
      return null;
    }

    // Run GraphQL query with the dynamic where
    const response = await emp_email.run({ where });

    // response itself is the data, no need to access emp_email.data
    if (response && response.data && response.data.sysadmin_user_t.length > 0) {
      const to_email = response.data.sysadmin_user_t[0].user_name; // or emp_email if that's the field
      //storeValue("to_email", to_email);
      return to_email;
    } else {
      showAlert("No matching user found", "warning");
      return null;
    }
  },

  async test() {
  const x = await this.get_eMail(null, 1);
  console.log("Result:", x);
  return x;
}

};
