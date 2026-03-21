# Multi-Mail Operations - Implementation Approach

## Overview
Enable users to select multiple mails from the table and perform bulk operations: create a single task, update to one task, or post a single internal update to all selected mails.

---

## Architecture Design

### 1. **State Management Changes**
Add these states to track multi-select mode:
```typescript
// Multi-select management
const [multiSelectMode, setMultiSelectMode] = useState(false);
const [selectedMailIds, setSelectedMailIds] = useState<Set<number>>(new Set());
const [selectedMailDetails, setSelectedMailDetails] = useState<any[]>([]);
```

### 2. **UI Components Structure**

#### A. Table Modifications
**Add checkbox column** at the beginning of the table:
- Header checkbox: "Select All" / "Deselect All" (only visible when `multiSelectMode` is ON)
- Row checkboxes: Toggle individual mail selection with indeterminate state support
- Visual feedback: Highlight selected rows with a distinct background color (e.g., `bg-indigo-100`)

**Add toolbar above table** (visible when mails are selected):
- Shows count: "X mails selected"
- Three action buttons:
  1. ✓ **Create Task** - Creates one task for all selected mails
  2. ✓ **Update Task** - Associates all mails with one existing task
  3. ✓ **Add Internal Update** - Posts same update to all selected mails
- Cancel button to deselect all

**Toggles in table header**:
- "Multi-Select Mode" toggle button to enable/disable checkbox visibility
- When OFF: table works as-is (click row opens detail view)
- When ON: row click is disabled, only checkboxes work; clicking a row does nothing

---

### 3. **Three Bulk Operation Flows**

#### **Flow 1: Create Single Task from Multiple Mails**
1. User selects X mails → clicks "Create Task" button
2. Opens "Create Task" modal (similar to existing single-mail version)
3. Form fields: Group, Client, Service, Assigned To, Target Date, Financial Year, Period, Status, Subject, Description
4. On submit:
   - Create ONE task with submitted data
   - Link all selected mails to this task (insert records in linking table)
   - Update status of all selected mails to "Task Created"
   - Show confirmation: "Task created and linked to X mails"
   - Refresh mail list

**Data modification**:
- Insert into `tasks_t` table with all mail info included in task description/subject
- Insert into linking table (likely `comms_emails_tasks_t` or similar) with task_id and each mail_id
- Update `comms_emails_t` set `status_id = (Task Created status)` for all selected mail IDs

---

#### **Flow 2: Update Existing Task with Multiple Mails**
1. User selects X mails → clicks "Update Task" button
2. Modal appears with:
   - Dropdown: Select an existing open task (fetches from `task_t` with status NOT IN [Completed, Closed, etc.])
   - Optional fields: Subject and Description (to append/update)
3. On submit:
   - Link all selected mails to the chosen task
   - Optionally update task subject/description if provided
   - Update status of all mails to "Task Updated"
   - Show confirmation: "X mails linked to Task: [Task ID - Task Name]"
   - Refresh mail list

**Data modification**:
- Insert into linking table for each mail_id with selected task_id
- Optionally update `task_t` record if description/subject provided
- Update `comms_emails_t` set `status_id = (Task Updated status)` for all selected mail IDs

---

#### **Flow 3: Post Internal Update to Multiple Mails**
1. User selects X mails → clicks "Add Internal Update" button
2. Modal appears with:
   - Text editor: Enter the internal update message (same as current single-mail version)
3. On submit:
   - Create ONE update record with the same text
   - Insert into `comms_email_repy_upts_t` with mail_id for EACH selected mail
   - Show confirmation: "Internal update posted to X mails"
   - Refresh mail list

**Data modification**:
- For each selected mail_id, insert 1 record into `comms_email_repy_upts_t`:
  - `mail_id` = current mail_id
  - `body_html` = same update text (for all records)
  - `creation_date` = current timestamp
  - Other required fields from the current single-mail flow

---

### 4. **Implementation Steps (Sequence)**

**Phase 1: UI Layer**
1. Add checkbox column header and row checkboxes with indeterminate state
2. Add multi-select mode toggle button
3. Add toolbar showing selected count and action buttons
4. Implement row highlighting for selected items
5. Handle "Select All" / "Deselect All" logic
6. Disable row click when multi-select mode is ON

**Phase 2: State & Logic**
1. Add state for `multiSelectMode`, `selectedMailIds`, `selectedMailDetails`
2. Implement checkbox change handlers
3. Implement toggle multi-select mode function
4. Implement helper functions to fetch details of selected mails

**Phase 3: Create Task Modal**
1. Modify existing "Create Task" modal to work for bulk
2. Remove mail-specific fields (sender, recipients, etc.)
3. On submit, handle batch insert to linking table
4. Update all selected mail statuses

**Phase 4: Update Task Modal**
1. Create new modal for "Update Task" operation
2. Add task dropdown with query to fetch open tasks
3. Optional subject/description fields
4. On submit, handle batch link and optional task update

**Phase 5: Internal Update Modal**
1. Modify existing "Internal Update" modal to work for bulk
2. On submit, insert same update for each selected mail

---

### 5. **GraphQL Query/Mutation Changes**

#### New Mutations Needed
```graphql
# Batch create task and link to mails
mutation CreateTaskAndLinkToMails($taskInput: ..., $mailIds: [Int!]!) {
  insert_tasks_t(objects: {taskInput}) { ... }
  # Then insert into linking table for each mail
}

# Batch link mails to existing task
mutation LinkMailsToTask($taskId: Int!, $mailIds: [Int!]!) {
  insert_linking_table(...) { ... }
  # Update mail statuses
}

# Batch insert internal updates
mutation BatchInsertInternalUpdates($mailIds: [Int!]!, $updateBody: String!) {
  insert_comms_email_repy_upts_t(objects: [...]) { ... }
}
```

#### New Queries Needed
```graphql
# Get open tasks for dropdown
query GetOpenTasks($groupId?: Int) {
  tasks_t(where: {
    status_id: {_nin: [Completed, Closed, ...]},
    group_id: {_eq: $groupId}
  }) {
    task_id
    task_name
    task_subject
    assigned_to
  }
}

# Get multiple mail details (optional, for confirmation)
query GetMailsDetails($mailIds: [Int!]!) {
  comms_emails_t(where: {id: {_in: $mailIds}}) {
    id
    sender
    subject
    assigned_to
  }
}
```

---

### 6. **Data Linking Assumptions**
- Mails table: `comms_emails_t` (PK: `id`)
- Tasks table: `task_t` (PK: likely `task_id`)
- Linking table: Likely `comms_emails_tasks_t` or similar (FK: `mail_id`, `task_id`)
- Mail updates table: `comms_email_repy_upts_t` (FK: `mail_id`)

*Action: Confirm exact table names and foreign key relationships with database schema*

---

### 7. **User Experience Enhancements**

**Visual Feedback**:
- Show badge with count next to "Multi-Select Mode" button
- Highlight selected rows with distinct color
- Disable action buttons if no mails selected
- Show loading state during bulk operations
- Toast notifications for success/error messages

**Safety Features**:
- Confirmation dialog before executing bulk operations
- Disable buttons during operation
- Show summary of affected mails before submission (e.g., "This will create a task linking 5 mails")
- Undo functionality (optional for future)

**Performance**:
- Batch database inserts (single query with multiple value sets)
- Optimize WHERE clauses to avoid N+1 queries
- Consider pagination if list is very large

---

### 8. **Testing Considerations**
- Test with 1, 5, 10, 100 mails selected
- Verify all mails get updated with correct status
- Verify linking table gets correct records
- Test edge cases: all mails selected, deselect then select again
- Test with different user permissions/roles
- Test internal update appears on all mails correctly
- Verify task creation captures all required fields

---

## Summary of Changes

| Area | Changes |
|------|---------|
| **State** | Add multiSelectMode, selectedMailIds, selectedMailDetails |
| **Table UI** | Add checkbox column, row highlighting, toolbar with actions |
| **Modals** | Adapt existing modals + create new "Update Task" modal |
| **API** | Add batch mutations and queries for bulk operations |
| **Database** | Link mails to tasks (verify schema, may need migration) |
| **UX** | Add confirmations, loading states, success messages |

---

## Questions Before Implementation

1. **Linking Table**: Does `comms_emails_tasks_t` exist? If not, should we create it?
2. **Task Status**: What status ID should be set for "Task Created" and "Task Updated"?
3. **Confirmation**: Should we show a summary modal before executing bulk operations?
4. **Batch Size**: Is there a limit on how many mails can be selected at once?
5. **Database Permissions**: Can the current user/role perform batch updates?
6. **Email Grouping**: When creating a task from multiple mails, how should they be grouped in the task description?

---

**Ready to implement?** This approach is modular, so we can implement features in stages and test each independently.
